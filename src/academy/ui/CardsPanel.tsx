import { useEffect, useRef, useState } from 'react';
import { createCards, deleteCard, deleteTopicCards, listCards, updateCard, type NewCard } from '../study/api';

type NewRow = NewCard & { note_key?: string | null };
import { routeToHash } from '../study/logic';
import { dueLabel, isLeech } from '../study/srs';
import { clozeCards, isCloze } from '../study/cloze';
import { plainPreview } from '../study/format';
import type { CardRow } from '../study/types';
import { sfx } from '../sfx';
import { askConfirm } from './Dialog';
import { Icon } from './Icon';
import { ImportCards } from './ImportCards';
import { CopyCards } from './Groups';
import type { Subject, Topic } from '../study/types';
import { Menu } from './Kit';
import { addSharedCards, canEdit, deleteSharedCard, listSharedCards, saveSharedCard, type Access, type SharedCard } from '../study/groups';

/** Una tarjeta compartida llega sin progreso de repaso: se rellena como nueva solo para pintarla. */
const asRow = (c: SharedCard): CardRow => ({
  ...c, due: c.created_at, stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 0, learning_steps: 0,
  reps: 0, lapses: 0, state: 0, last_review: null, suspended: false,
});
import { addDrafts, draftFlags, DRAFTS_CHANGED, FLAG_HINT, FLAG_LABEL, loadDrafts, saveDrafts, type Draft } from '../study/drafts';

/** Las flashcards de un tema: crear, editar, borrar, importar y lanzar el repaso. */
export function CardsPanel({ subjectId, topicId, onTopicsChanged, access = 'owner', source }: { subjectId: string; topicId: string; onTopicsChanged?: () => void; access?: Access; source?: { subject: Subject | null; topic: Topic } }) {
  const [copying, setCopying] = useState(false);
  // En una asignatura compartida, la memoria de las tarjetas es del dueño: aquí no se repasa ni se aparta.
  const own = access === 'owner';
  const editable = canEdit(access);
  const [cards, setCards] = useState<CardRow[] | null>(null);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'todas' | 'tocan' | 'nuevas' | 'apartadas' | 'dificiles'>('todas');
  const [drafts, setDrafts] = useState<Draft[]>(() => loadDrafts(topicId));
  useEffect(() => {
    const read = () => setDrafts(loadDrafts(topicId));
    read();
    addEventListener(DRAFTS_CHANGED, read);
    return () => removeEventListener(DRAFTS_CHANGED, read);
  }, [topicId]);
  const keepDrafts = (next: Draft[]) => { saveDrafts(topicId, next); setDrafts(next); };
  const approving = useRef(false);
  async function approve(list: Draft[]) {
    if (!list.length) return;
    const ids = new Set(list.map((d) => d.id));
    if (approving.current) return;
    approving.current = true;
    try {
      const ok = await act(() => createCards(list.map((d) => ({ topic_id: topicId, front: d.front.trim(), back: d.back.trim() }))), sfx.reward);
      if (!ok) return; // si falló, los borradores se quedan para reintentar
    } finally { approving.current = false; }
    keepDrafts(loadDrafts(topicId).filter((d) => !ids.has(d.id)));
  }
  const [error, setError] = useState<string | null>(null);
  const frontRef = useRef<HTMLTextAreaElement>(null);

  // Lo de otro (asignatura compartida) va por las funciones del grupo: solo pregunta y respuesta.
  const api = own
    ? { list: listCards, add: (rows: NewRow[]) => createCards(rows), save: (id: string, f: string, b: string) => updateCard(id, { front: f, back: b }), remove: deleteCard }
    : { list: (t: string) => listSharedCards(t).then((cs) => cs.map(asRow)), add: (rows: NewRow[]) => addSharedCards(topicId, rows), save: saveSharedCard, remove: deleteSharedCard };
  const reload = () => api.list(topicId).then(setCards).catch((e) => setError(friendly(e.message)));
  useEffect(() => { reload(); }, [topicId]);

  async function act(fn: () => Promise<unknown>, sound: () => void = sfx.drop): Promise<boolean> {
    try { setError(null); await fn(); sound(); await reload(); return true; } catch (err) { setError(friendly((err as Error).message)); sfx.error(); return false; }
  }

  function add(e?: React.FormEvent) {
    e?.preventDefault();
    if (!front.trim()) return;
    // Con huecos {{c1::…}} se crea una tarjeta por hueco, todas hermanas (misma note_key).
    const key = `cloze:${crypto.randomUUID()}`;
    const rows = isCloze(front)
      ? clozeCards(front.trim(), back).map((c) => ({ topic_id: topicId, ...c, note_key: key }))
      : [{ topic_id: topicId, front: front.trim(), back: back.trim() }];
    setFront(''); setBack('');
    frontRef.current?.focus(); // así puedes escribir la siguiente sin tocar el ratón
    act(() => api.add(rows), sfx.place);
  }

  // Ctrl+Enter (o Cmd+Enter) añade la tarjeta desde cualquiera de los dos cuadros.
  const ctrlEnter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); };

  if (!cards) return <p className="muted">{error ?? 'Cargando tarjetas…'}</p>;
  const now = new Date();
  const active = cards.filter((c) => !c.suspended);
  const dueNow = active.filter((c) => c.state !== 0 && new Date(c.due) <= now).length;
  const fresh = active.filter((c) => c.state === 0).length;
  const apartadas = cards.length - active.length;
  const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const needle = fold(q.trim());
  const shown = cards.filter((c) => {
    if (needle && !fold(`${c.front} ${c.back}`).includes(needle)) return false;
    if (filter === 'tocan') return !c.suspended && c.state !== 0 && new Date(c.due) <= now;
    if (filter === 'nuevas') return !c.suspended && c.state === 0;
    if (filter === 'apartadas') return c.suspended;
    if (filter === 'dificiles') return isLeech(c);
    return true;
  });
  const clozeCount = isCloze(front) ? clozeCards(front).length : 0;

  return (
    <div className="stack">
      <div className="review-cta">
        <div>
          <strong>{cards.length}</strong> tarjetas{own && <> · <span className="pill due">{dueNow} tocan</span> <span className="pill new">{fresh} nuevas</span></>}
          {own && apartadas > 0 && <> <span className="pill off">{apartadas} apartadas</span></>}
        </div>
        {!own && cards.length > 0 && (
          <button className="primary" onClick={() => { setCopying(true); sfx.open(); }} data-testid="copy-cards"><Icon name="copy" /> Copiar todas a mis tarjetas</button>
        )}
        {own && <div className="row">
          <button className="ghost" onClick={() => { setImporting(true); sfx.open(); }}><Icon name="download" /> Importar</button>
          <a
            className={dueNow + fresh ? 'primary' : 'secondary'}
            href={routeToHash({ view: 'repasar', subjectId, topicIds: [topicId] })}
            onClick={() => sfx.open()}
          >
            <Icon name="play" /> Repasar
          </a>
          {cards.length > 0 && <Menu label="Más opciones de las tarjetas" items={[
            { icon: 'trash', label: 'Borrar todas las tarjetas', danger: true, onSelect: async () => {
              if (await askConfirm({ title: `¿Borrar las ${cards.length} tarjetas de este tema?`, message: 'Se borran todas, con su historial de repasos. No se puede deshacer.', confirmLabel: 'Borrar todas', danger: true })) act(() => deleteTopicCards(topicId), sfx.remove);
            } },
          ]} />}
        </div>}
      </div>
      {copying && <CopyCards cards={cards} subjectName={source?.subject?.name ?? 'Compartida'} subjectColor={source?.subject?.color} topicTitle={source?.topic.title ?? 'Tema'} onClose={() => setCopying(false)} />}
      {importing && (
        <ImportCards subjectId={subjectId} topicId={topicId} existing={cards}
          onClose={() => setImporting(false)}
          onDone={(changed) => { setImporting(false); reload(); if (changed) onTopicsChanged?.(); }}
          onDrafts={(list, source) => { setDrafts(addDrafts(topicId, list, source)); setImporting(false); }} />
      )}
      {own && drafts.length > 0 && (
        <DraftTray drafts={drafts} existing={cards} onChange={keepDrafts} onApprove={approve} />
      )}

      {editable && <form className="card-form composer" onSubmit={add}>
        <textarea ref={frontRef} placeholder="Escribe la pregunta… o una frase con huecos: La capital de Francia es {{c1::París}}" value={front} onChange={(e) => setFront(e.target.value)} onKeyDown={ctrlEnter} rows={2} maxLength={4000} />
        <textarea placeholder={clozeCount ? '…nota extra para el reverso (opcional)' : '…y la respuesta'} value={back} onChange={(e) => setBack(e.target.value)} onKeyDown={ctrlEnter} rows={2} maxLength={8000} />
        <div className="row card-form-foot">
          <span className="muted small">{clozeCount ? `Huecos: se crearán ${clozeCount} ${clozeCount === 1 ? 'tarjeta' : 'tarjetas hermanas'} (sale una al día)` : 'Ctrl+Enter para añadir · {{c1::…}} para huecos · Markdown y fórmulas'}</span>
          <button className="primary" disabled={!front.trim()}><Icon name="plus" /> {clozeCount > 1 ? `Añadir ${clozeCount}` : 'Añadir'}</button>
        </div>
      </form>}

      {cards.length > 5 && (
        <div className="card-search">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en las tarjetas…" aria-label="Buscar en las tarjetas" />
          {own && (
            <div className="segmented" role="radiogroup" aria-label="Filtrar tarjetas">
              {([['todas', 'Todas'], ['tocan', 'Tocan'], ['nuevas', 'Nuevas'], ['dificiles', 'Difíciles'], ['apartadas', 'Apartadas']] as const).map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={filter === k} onClick={() => setFilter(k)}>{l}</button>
              ))}
            </div>
          )}
          {(needle || filter !== 'todas') && <span className="muted small">{shown.length} de {cards.length}</span>}
        </div>
      )}
      <ul className="cards">
        {cards.length > 0 && shown.length === 0 && <li className="empty-state">Ninguna tarjeta coincide.</li>}
        {cards.length === 0 && <li className="empty-state">{editable ? 'Sin tarjetas todavía. Escribe una arriba o pulsa Importar.' : 'Sin tarjetas todavía.'}</li>}
        {shown.map((c) =>
          editing === c.id ? (
            <CardEditor key={c.id} card={c} onCancel={() => setEditing(null)} onSave={(f, b) => {
              setEditing(null);
              act(() => api.save(c.id, f, b), sfx.saved);
            }} onDelete={async () => {
              if (await askConfirm({ title: '¿Borrar esta tarjeta?', message: own ? 'Se borra también su historial de repasos.' : 'Se borra para todo el grupo y para su dueño.', confirmLabel: 'Borrar tarjeta', danger: true })) { setEditing(null); act(() => api.remove(c.id), sfx.remove); }
            }} />
          ) : (
            <li key={c.id} className={own && c.suspended ? 'card-row off' : 'card-row'} onClick={editable ? () => { sfx.tick(); setEditing(c.id); } : undefined} title={editable ? 'Pulsa para editar' : undefined}>
              <div className="card-text">
                <span className="card-front">{plainPreview(c.front)}</span>
                <span className="card-back">{plainPreview(c.back)}</span>
              </div>
              {own && isLeech(c) && <span className="pill leech" title={`Fallada ${c.lapses} veces: reescríbela más simple`}>{c.lapses} fallos</span>}
              {own && <span className={c.suspended ? 'pill off' : `pill s${c.state}`}>{c.suspended ? 'apartada' : dueLabel(c, now)}</span>}
              {editable && <Menu items={[
                { icon: 'edit', label: 'Editar', onSelect: () => setEditing(c.id) },
                ...(!own ? [] : [c.suspended
                  ? { icon: 'play' as const, label: 'Volver a repasar', onSelect: () => act(() => updateCard(c.id, { suspended: false }), sfx.check) }
                  : { icon: 'eye' as const, label: 'Apartar (no repasar)', onSelect: () => act(() => updateCard(c.id, { suspended: true }), sfx.uncheck) }]),
                { icon: 'trash', label: 'Borrar', danger: true, onSelect: async () => { if (await askConfirm({ title: '¿Borrar esta tarjeta?', message: own ? 'Se borra también su historial de repasos.' : 'Se borra para todo el grupo y para su dueño.', confirmLabel: 'Borrar tarjeta', danger: true })) act(() => api.remove(c.id), sfx.remove); } },
              ]} />}
            </li>
          ),
        )}
      </ul>

      {error && <p className="error">{error}</p>}
    </div>
  );
}

/**
 * Bandeja de revisión: borradores que aún no están en el repaso. Puedes editarlos, aprobarlos o descartarlos.
 * Los avisos (duplicada, parecida, larga, sin respuesta) son ayudas: decides tú.
 */
function DraftTray({ drafts, existing, onChange, onApprove }: {
  drafts: Draft[]; existing: { front: string }[];
  onChange: (next: Draft[]) => void; onApprove: (list: Draft[]) => void;
}) {
  const flags = draftFlags(drafts, existing);
  const clean = drafts.filter((d) => !(flags.get(d.id) ?? []).some((f) => f === 'duplicada' || f === 'sin-respuesta'));
  const flagged = drafts.length - clean.length;
  const edit = (id: string, patch: Partial<Draft>) => onChange(drafts.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  return (
    <section className="draft-tray" aria-labelledby="draft-tray-h" data-testid="draft-tray">
      <header className="draft-tray-head">
        <div>
          <h4 id="draft-tray-h"><Icon name="sparkles" /> Bandeja de revisión · {drafts.length} {drafts.length === 1 ? 'borrador' : 'borradores'}</h4>
          <p className="muted small">No entran al repaso hasta que los apruebes. Se guardan en este dispositivo.</p>
        </div>
        <div className="row">
          <button type="button" className="ghost small danger" onClick={async () => {
            if (await askConfirm({ title: '¿Descartar todos los borradores?', message: `Se borran ${drafts.length} borradores de la bandeja.`, confirmLabel: 'Descartar todos', danger: true })) { onChange([]); sfx.remove(); }
          }}>Descartar todos</button>
          <button type="button" className="primary small" disabled={!clean.length} onClick={() => onApprove(clean)}>
            <Icon name="check" /> Aprobar {clean.length}{flagged ? ` (sin las ${flagged} con aviso)` : ''}
          </button>
        </div>
      </header>
      <ul className="draft-list">
        {drafts.map((d) => {
          const fl = flags.get(d.id) ?? [];
          return (
            <li key={d.id} className={fl.length ? 'draft flagged' : 'draft'}>
              <div className="draft-fields">
                <textarea aria-label="Pregunta" value={d.front} rows={1} onChange={(e) => edit(d.id, { front: e.target.value })} />
                <textarea aria-label="Respuesta" value={d.back} rows={2} onChange={(e) => edit(d.id, { back: e.target.value })} />
              </div>
              <div className="draft-side">
                {fl.map((f) => <span key={f} className={`pill draft-flag ${f}`} title={FLAG_HINT[f]}>{FLAG_LABEL[f]}</span>)}
                <span className="muted small">{d.source}</span>
                <div className="row">
                  <button type="button" className="icon-btn" aria-label="Descartar borrador" title="Descartar" onClick={async () => { if (await askConfirm({ title: '¿Descartar este borrador?', message: plainPreview(d.front).slice(0, 120), confirmLabel: 'Descartar', danger: true })) { onChange(drafts.filter((x) => x.id !== d.id)); sfx.remove(); } }}><Icon name="trash" /></button>
                  <button type="button" className="secondary small" disabled={!d.front.trim()} onClick={() => onApprove([d])}><Icon name="check" /> Aprobar</button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CardEditor({ card, onSave, onCancel, onDelete }: { card: CardRow; onSave: (front: string, back: string) => void; onCancel: () => void; onDelete: () => void }) {
  const [f, setF] = useState(card.front);
  const [b, setB] = useState(card.back);
  return (
    <li className="card-row editing">
      <form className="card-form" onSubmit={(e) => { e.preventDefault(); if (f.trim()) onSave(f.trim(), b.trim()); }}>
        <textarea value={f} onChange={(e) => setF(e.target.value)} rows={2} autoFocus />
        <textarea value={b} onChange={(e) => setB(e.target.value)} rows={2} />
        <div className="row">
          <button className="primary" disabled={!f.trim()}><Icon name="check" /> Guardar</button>
          <button type="button" className="ghost" onClick={onCancel}>Cancelar</button>
          <button type="button" className="ghost danger card-delete" onClick={onDelete}><Icon name="trash" /> Borrar tarjeta</button>
        </div>
      </form>
    </li>
  );
}

/** Si aún no se ha ejecutado 02-flashcards.sql, la base de datos no conoce la tabla. */
export function friendly(msg: string): string {
  return /suspended|note_key/.test(msg) && /(does not exist|schema cache|not find)/i.test(msg)
    ? 'Falta ejecutar supabase/06-repaso.sql en el SQL Editor de Supabase.'
    : /study_cards|study_reviews/.test(msg) && /(does not exist|schema cache|not find)/i.test(msg)
    ? 'Falta crear las tablas de tarjetas: ejecuta supabase/02-flashcards.sql en el SQL Editor de Supabase.'
    : msg;
}
