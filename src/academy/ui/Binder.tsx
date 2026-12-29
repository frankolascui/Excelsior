import { pickUpdateTargets } from '../study/insert';
import { useEffect, useRef, useState } from 'react';
import {
  createPage, createTopic, getPage, replacePageContent, uploadImage, updateSubject, deletePage, deleteTopic, getSubject, listPages, listTopics,
  savePositions, updateTopic, type PageSummary,
} from '../study/api';
import { byPosition, defaultSheetTitle, nextPosition, routeToHash, swapWithNeighbour, titleFromMarkdown } from '../study/logic';
import type { Subject, Topic } from '../study/types';
import { tidyText, titleKey } from '../study/format';
import { localImages, safeName } from '../study/svg';
import { isImageFile, shrinkImage } from './images';
import { sfx } from '../sfx';
import { askConfirm, askText } from './Dialog';
import { CardsPanel } from './CardsPanel';
import { ExamsPanel } from './Exams';
import { ExercisesPanel } from './Exercises';
import { MaterialPanel } from './Material';
import { ExamDatesPanel } from './ExamDates';
import { Icon } from './Icon';
import { DropZone, Menu, Modal } from './Kit';
import { LEVELS } from '../study/srs';
import type { Level } from '../study/types';
import { canEdit, subjectAccess, type Access } from '../study/groups';
import { copyToShelf } from './Groups';
import { useMentorContext } from '../study/mentor';
import { overviewText, topicText } from '../study/mentorText';
import { useOverview, type TopicState } from '../study/overview';
import { STEPS, stepsOf, type StepId } from '../study/path';
import { stepHref } from './Home';
import { Mastery } from './Shelf';

/** El archivador de una asignatura: separadores (temas) a la izquierda y hojas a la derecha. */
export function Binder({ subjectId, topicId, step, section }: { subjectId: string; topicId?: string; step?: StepId; section?: 'simulacros' }) {
  const ov = useOverview();
  const [subject, setSubject] = useState<Subject | null>(null);
  const [access, setAccess] = useState<Access | undefined>(undefined);
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [newTopic, setNewTopic] = useState('');
  const [error, setError] = useState<string | null>(null);

  const reloadTopics = () => listTopics(subjectId).then(setTopics).catch((e) => setError(e.message));
  useEffect(() => {
    getSubject(subjectId).then(async (s) => {
      setSubject(s);
      setAccess(s ? await subjectAccess(subjectId, s.user_id) : null);
    }).catch((e) => setError(e.message));
    reloadTopics();
  }, [subjectId]);

  const sorted = topics ? byPosition(topics) : [];
  // Si no has elegido tema, se abre el primero.
  const own = access === 'owner';
  useMentorContext(1, section && own && subject ? {
    label: `Exámenes de ${subject.name}`, thread: `asignatura:${subjectId}`, subjectId, text: () => overviewText(ov, subjectId),
    chips: ['¿Llego al examen?', '¿Qué tema estudio primero?', 'Hazme un plan para esta semana'],
  } : null);
  const current = section && own ? undefined : sorted.find((t) => t.id === topicId) ?? sorted[0];

  async function act(fn: () => Promise<unknown>, sound: () => void = sfx.drop) {
    try { await fn(); sound(); await reloadTopics(); } catch (err) { setError((err as Error).message); sfx.error(); }
  }

  async function addTopic(e: React.FormEvent) {
    e.preventDefault();
    if (!topics || !newTopic.trim()) return;
    const title = newTopic.trim();
    setNewTopic('');
    await act(async () => {
      const t = await createTopic({ subject_id: subjectId, title, position: nextPosition(topics), exam_date: null });
      location.hash = routeToHash({ view: 'asignatura', subjectId, topicId: t.id });
    }, sfx.place);
  }

  if (!topics || access === undefined) return <p className="muted">{error ?? 'Abriendo archivador…'}</p>;
  if (access === null) {
    return (
      <section className="stack">
        <nav className="crumbs"><a className="back-btn" href="#academy/asignaturas" onClick={() => sfx.page()}><Icon name="left" size={16} /> Asignaturas</a></nav>
        <p className="empty-state">No puedes ver esta asignatura: puede que la hayan quitado del grupo.</p>
      </section>
    );
  }

  return (
    <section className="stack" style={{ '--spine': subject?.color ?? '#a54dff' } as React.CSSProperties}>
      <nav className="crumbs">
        <a className="back-btn" href="#academy/asignaturas" onClick={() => sfx.page()}><Icon name="left" size={16} /> Asignaturas</a>
        <span className="sep">›</span> <span>{subject?.name ?? '…'}</span>
      </nav>
      <div className="binder-head">
        <h1 className="binder-title">{subject?.name ?? '…'}</h1>
        {subject && own && <LevelPicker subject={subject} onChange={(level) => setSubject({ ...subject, level })} onError={setError} />}
      </div>
      {subject && !own && (
        <div className="shared-note" data-testid="shared-note">
          <Icon name="users" />
          <span className="grow">{access === 'editor'
            ? 'Compartida contigo: apuntes y tarjetas. Puedes cambiarlos; para repasarla a tu ritmo, cópiala.'
            : 'Compartida contigo: apuntes y tarjetas para leer. Para repasarlas, cópiala a tus asignaturas.'}</span>
          <button className="secondary small" onClick={() => copyToShelf(subject, setError)}><Icon name="copy" size={16} /> Copiar a mis asignaturas</button>
        </div>
      )}

      <div className="binder-open">
        <aside className="tabs">
          <ol>
            {sorted.map((t, i) => {
              return (
                <li key={t.id} className={t.id === current?.id ? 'tab active' : 'tab'}>
                  <a href={routeToHash({ view: 'asignatura', subjectId, topicId: t.id })} onClick={() => t.id !== current?.id && sfx.page()}>
                    <span className="tab-num">{i + 1}</span>
                    <span className="tab-title">{t.title}{own && ov?.topics.get(t.id) && <Mastery score={ov.topics.get(t.id)!.progress.score} label={`Dominio de ${t.title}`} />}</span>
                  </a>
                  {own && sorted.length > 1 && (
                    <span className="tab-move">
                      <button type="button" disabled={i === 0} aria-label={`Subir «${t.title}»`} title="Subir tema"
                        onClick={() => act(() => savePositions('study_topics', swapWithNeighbour(topics, t.id, -1)))}><Icon name="up" size={14} /></button>
                      <button type="button" disabled={i === sorted.length - 1} aria-label={`Bajar «${t.title}»`} title="Bajar tema"
                        onClick={() => act(() => savePositions('study_topics', swapWithNeighbour(topics, t.id, 1)))}><Icon name="down" size={14} /></button>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          {own && <form onSubmit={addTopic} className="add-tab">
            <input placeholder="Nuevo tema" value={newTopic} onChange={(e) => setNewTopic(e.target.value)} maxLength={120} />
            <button className="primary icon-only" title="Añadir tema" aria-label="Añadir tema"><Icon name="plus" /></button>
          </form>}
          {own && sorted.length > 1 && <MixReview subjectId={subjectId} topics={sorted} />}
          {own && <a className={section ? 'exams-tab active' : 'exams-tab'} href={routeToHash({ view: 'simulacros', subjectId })} onClick={() => !section && sfx.page()}>
            <Icon name="exam" size={18} /> Exámenes y simulacros
          </a>}
        </aside>

        <div className="sheet-area">
          {section && own ? (
            <div className="stack exams-area">
              <ExamDatesPanel subjectId={subjectId} topics={sorted} level={subject?.level} />
              <ExamsPanel subjectId={subjectId} topics={sorted} />
            </div>
          ) : current ? (
            <TopicPanel
              key={current.id}
              subjectId={subjectId}
              topic={current}
              topics={sorted}
              step={step}
              state={own ? ov?.topics.get(current.id) : undefined}
              subject={subject}
              access={access}
              onMove={(dir) => act(() => savePositions('study_topics', swapWithNeighbour(topics, current.id, dir)))}
              onTopicsChanged={reloadTopics}
              onRename={async () => {
                const n = await askText({ title: 'Renombrar tema', label: 'Nombre del tema', initial: current.title });
                if (n) act(() => updateTopic(current.id, { title: n }), sfx.saved);
              }}
              onDelete={async () => {
                if (await askConfirm({ title: `¿Borrar «${current.title}»?`, message: 'Se borrarán también sus hojas y tarjetas. No se puede deshacer.', confirmLabel: 'Borrar tema', danger: true })) {
                  act(async () => {
                    await deleteTopic(current.id);
                    location.hash = routeToHash({ view: 'asignatura', subjectId });
                  }, sfx.remove);
                }
              }}
            />
          ) : (
            <p className="empty-state">{own ? 'Este archivador está vacío. Crea el primer tema: será un separador.' : 'Este archivador aún está vacío.'}</p>
          )}
        </div>
      </div>
      {error && <p className="error">{error}</p>}
    </section>
  );
}

interface PanelProps {
  subjectId: string;
  topic: Topic;
  topics: Topic[];
  /** Paso pedido en la dirección; si no, el último que usaste. */
  step?: StepId;
  state?: TopicState;
  subject: Subject | null;
  access: Access;
  onMove: (dir: -1 | 1) => void;
  onRename: () => void;
  onDelete: () => void;
  onTopicsChanged: () => void;
}

/** El paso que se abre si la dirección no dice ninguno: el último que usaste en esta pestaña del navegador. */
const lastStep = (): StepId => { try { const v = sessionStorage.getItem('modo'); return STEPS.find((s) => s.id === v)?.id ?? 'entender'; } catch { return 'entender'; } };
const KIND: Record<StepId, string> = { entender: 'Hojas', recordar: 'Tarjetas', practicar: 'Ejercicios', comprobar: 'Simulacros' };

/** Un tema es un camino de cuatro pasos: entender (hojas y material), recordar (tarjetas), practicar (ejercicios) y comprobar (simulacros). */
function TopicPanel({ subjectId, topic, topics, step, state, subject, access, onMove, onRename, onDelete, onTopicsChanged }: PanelProps) {
  const [pages, setPages] = useState<PageSummary[] | null>(null);
  const own = access === 'owner';
  // Ejercicios y simulacros son solo tuyos: en asignaturas compartidas por un grupo no salen.
  const allowed = (id: StepId) => own || id === 'entender' || id === 'recordar';
  const wanted = step ?? lastStep();
  const at: StepId = allowed(wanted) ? wanted : 'entender';
  useEffect(() => { try { sessionStorage.setItem('modo', at); } catch { /* sin almacenamiento */ } }, [at]);
  const pick = (id: StepId) => { sfx.page(); location.replace(routeToHash({ view: 'asignatura', subjectId, topicId: topic.id, step: id })); };
  const [showMaterial, setMaterial] = useState(false);
  const material = own && showMaterial;
  // Si ya estás en ese paso, el botón te lleva a lo que hay que pulsar.
  const work = useRef<HTMLDivElement>(null);
  const toWork = () => {
    const el = work.current?.querySelector<HTMLElement>('.primary:not(:disabled), .secondary:not(:disabled), button:not(:disabled):not([role]), a[href]') ?? work.current;
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.focus({ preventScroll: true });
  };
  const steps = state ? stepsOf(state.facts) : null;
  useMentorContext(1, {
    label: topic.title, thread: `tema:${topic.id}`, topicId: own ? topic.id : undefined, shared: !own, subjectId,
    text: () => topicText(topic.title, topic.id, subject?.name ?? '', state, own),
    chips: { entender: ['Explícame este tema', 'Pregúntame sobre el tema', 'Resume lo importante'], recordar: ['Crea tarjetas de mis apuntes', 'Pregúntame sobre el tema'],
      practicar: ['Dame una pista de lo que fallé', 'Ponme un ejercicio nuevo'], comprobar: ['¿Qué repaso antes del simulacro?', 'Ponme una pregunta de examen'] }[at],
  });
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const reload = () => listPages(topic.id).then(setPages).catch((e) => setError(e.message));
  useEffect(() => { reload(); }, [topic.id]);

  async function act(fn: () => Promise<unknown>, sound: () => void = sfx.drop) {
    try { await fn(); sound(); await reload(); } catch (err) { setError((err as Error).message); sfx.error(); }
  }

  const open = (pageId: string, edit = false) =>
    (location.hash = routeToHash({ view: 'hoja', subjectId, topicId: topic.id, pageId, edit }));

  async function newPage() {
    if (!pages) return;
    try {
      const p = await createPage({ topic_id: topic.id, title: defaultSheetTitle(topic.title, pages.length + 1, pages.map((x) => x.title)), content: '', position: nextPosition(pages) });
      sfx.place();
      open(p.id, true);
    } catch (err) { setError((err as Error).message); sfx.error(); }
  }

  /**
   * Cada archivo .md elegido se convierte en una hoja al final del tema.
   * Si ya hay una hoja con el mismo título, pregunta (una sola vez) si actualizarla en vez de duplicarla.
   */
  async function importFiles(all: File[]) {
    if (!pages) return;
    // Las imágenes que vengan junto a los .md se suben a la hoja que las nombra (![pie](estomago.png)).
    const pics = new Map(all.filter(isImageFile).map((f) => [safeName(f.name), f]));
    const files = all.filter((f) => !isImageFile(f));
    const read = await Promise.all(files.map(async (f) => {
      const content = tidyText(await f.text());
      return { title: titleFromMarkdown(f.name, content), content };
    }));
    const byKey = new Map(pages.map((p) => [titleKey(p.title), p]));
    const same = read.filter((r) => byKey.has(titleKey(r.title)));
    let update = false;
    if (same.length) {
      update = await askConfirm(same.length === 1
        ? { title: `Ya tienes una hoja «${same[0].title}»`, message: '¿La actualizo con este archivo? Si te arrepientes, en la hoja tienes ⋯ › Volver a la versión anterior.', confirmLabel: 'Actualizar', cancelLabel: 'Crear otra' }
        : { title: `Ya tienes ${same.length} de estas hojas`, message: `${same.map((r) => `«${r.title}»`).join(', ')}. ¿Las actualizo con estos archivos? Si te arrepientes, en cada hoja tienes ⋯ › Volver a la versión anterior.`, confirmLabel: 'Actualizar', cancelLabel: 'Crear otras' });
    }
    const targets = pickUpdateTargets(read.map((r) => r.title), byKey, titleKey);
    let undoMissing = false;
    const used = new Set<string>();
    const notes: string[] = [];
    await act(async () => {
      let pos = nextPosition(pages);
      for (const [i, r] of read.entries()) {
        const old = update ? targets[i] : undefined;
        let pageId: string;
        if (old) {
          pageId = old.id;
          const before = (await getPage(old.id)).content;
          if (before !== r.content && !(await replacePageContent(old.id, { content: r.content }, before))) undoMissing = true;
        } else {
          pageId = (await createPage({ topic_id: topic.id, title: r.title, content: r.content, position: pos++ })).id;
        }
        for (const name of localImages(r.content)) {
          const f = pics.get(name);
          if (!f) continue;
          used.add(name);
          try { await uploadImage(pageId, name, await shrinkImage(f)); } catch (err) { notes.push(`«${name}»: ${(err as Error).message}`); }
        }
      }
    }, sfx.confirm);
    const unused = [...pics.keys()].filter((n) => !used.has(n));
    if (unused.length) notes.push(`No se ${unused.length === 1 ? 'subió' : 'subieron'} ${unused.map((n) => `«${n}»`).join(', ')}: ningún .md ${unused.length === 1 ? 'la nombra' : 'las nombra'}.`);
    if (undoMissing) notes.push('Hoja actualizada. Para poder volver a la versión anterior, ejecuta supabase/08-hojas-version.sql en el SQL Editor de Supabase.');
    if (notes.length) setError(notes.join(' '));
  }

  return (
    <div className="stack">
      <header className="topic-head">
        <h2>{topic.title}</h2>
        {access === 'owner' && <Menu label="Opciones del tema" items={[
          { icon: 'edit', label: 'Renombrar tema', onSelect: onRename },
          { icon: 'up', label: 'Subir tema', onSelect: () => onMove(-1) },
          { icon: 'down', label: 'Bajar tema', onSelect: () => onMove(1) },
          { icon: 'trash', label: 'Borrar tema', danger: true, onSelect: onDelete },
        ]} />}
      </header>

      {state && (
        <a className={state.next.done ? 'next-step done' : 'next-step'} data-testid="next-step" href={stepHref(state)} onClick={(e) => { sfx.open(); if (state.next.go === 'pestaña' && at === state.next.step) { e.preventDefault(); toWork(); } }}>
          <Icon name={state.next.done ? 'check' : 'play'} size={18} />
          <span><span className="eyebrow">{state.next.done ? 'Al día' : 'Siguiente paso'}</span><strong>{state.next.text}</strong></span>
          <span className="muted small">{state.next.why}</span>
        </a>
      )}

      <div className="mode-tabs path" role="tablist" aria-label="Camino del tema">
        {STEPS.filter((s) => allowed(s.id)).map((s) => {
          const st = steps?.find((x) => x.id === s.id);
          return (
            <button key={s.id} role="tab" aria-selected={at === s.id} className={`is-${st?.state ?? 'vacio'}${state && !state.next.done && state.next.step === s.id ? ' is-next' : ''}`} onClick={() => at !== s.id && pick(s.id)}>
              <span className="path-dot">{st?.state === 'hecho' ? <Icon name="check" size={13} /> : STEPS.findIndex((x) => x.id === s.id) + 1}</span>
              <span className="path-text"><strong>{s.label}</strong><small><span className="path-kind">{KIND[s.id]}</span>{st && <span className="path-note">{st.note}</span>}</small></span>
            </button>
          );
        })}
      </div>

      {at === 'entender' && own && (
        <div className="segmented sub-tabs" role="radiogroup" aria-label="Qué ver">
          <button type="button" role="radio" aria-checked={!material} onClick={() => { setMaterial(false); sfx.tick(); }}>Hojas{pages ? ` (${pages.length})` : ''}</button>
          <button type="button" role="radio" aria-checked={material} onClick={() => { setMaterial(true); sfx.tick(); }}>Material</button>
        </div>
      )}

      <div className="stack step-work" ref={work} tabIndex={-1}>
      {at === 'comprobar' ? (
        <ExamsPanel subjectId={subjectId} topics={topics} topicId={topic.id} />
      ) : at === 'practicar' ? (
        <ExercisesPanel topicId={topic.id} />
      ) : at === 'recordar' ? (
        <CardsPanel subjectId={subjectId} topicId={topic.id} onTopicsChanged={onTopicsChanged} access={access} source={{ subject, topic }} />
      ) : material ? (
        <MaterialPanel topicId={topic.id} topicTitle={topic.title} />
      ) : !pages ? (
        <p className="muted">Cargando hojas…</p>
      ) : (
        <ul className="pages">
          {pages.length === 0 && <li className="empty-state">{canEdit(access) ? 'Sin hojas todavía. Crea una o importa tus resúmenes.' : 'Sin hojas todavía.'}</li>}
          {byPosition(pages).map((p) => (
            <li key={p.id} className="page-row">
              <a href={routeToHash({ view: 'hoja', subjectId, topicId: topic.id, pageId: p.id, edit: false })} onClick={() => sfx.page()}>
                <span className="page-name"><Icon name="page" size={16} /> {p.title}</span>
                <span className="page-meta">editada {new Date(p.updated_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
              </a>
              {canEdit(access) && <Menu items={[
                { icon: 'edit', label: 'Editar', onSelect: () => open(p.id, true) },
                { icon: 'up', label: 'Subir', onSelect: () => act(() => savePositions('study_pages', swapWithNeighbour(pages, p.id, -1))) },
                { icon: 'down', label: 'Bajar', onSelect: () => act(() => savePositions('study_pages', swapWithNeighbour(pages, p.id, 1))) },
                { icon: 'trash', label: 'Borrar', danger: true, onSelect: async () => {
                  if (await askConfirm({ title: `¿Borrar la hoja «${p.title}»?`, message: 'No se puede deshacer.', confirmLabel: 'Borrar hoja', danger: true })) act(() => deletePage(p.id), sfx.remove);
                } },
              ]} />}
            </li>
          ))}
        </ul>
      )}

      {at === 'entender' && !material && canEdit(access) && <div className="row">
        <button className="primary" onClick={newPage}><Icon name="plus" /> Hoja nueva</button>
        <button className="ghost" onClick={() => { setImporting(true); sfx.open(); }}><Icon name="download" /> Importar</button>
      </div>}
      </div>
      {importing && (
        <Modal title="Importar resúmenes" onClose={() => setImporting(false)}>
          <DropZone accept=".md,.markdown,.txt,text/markdown,.png,.jpg,.jpeg,.webp,.gif,.svg,image/*" multiple hint="uno o varios .md o .txt (cada archivo será una hoja) y, si quieres, las imágenes que nombran"
            onFiles={(files) => { setImporting(false); importFiles(files); }} />
        </Modal>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/**
 * Repasar varios temas mezclados (interleaving). Útil cuando un examen entra con varios temas:
 * marcas los que entran y las tarjetas salen turnándose entre ellos.
 */
function MixReview({ subjectId, topics }: { subjectId: string; topics: Topic[] }) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(topics.map((t) => t.id)));
  const toggle = (id: string) => {
    sfx.tick();
    setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };
  const ids = topics.filter((t) => picked.has(t.id)).map((t) => t.id);
  return (
    <details className="mix">
      <summary><Icon name="shuffle" size={16} /> Repasar mezclando temas</summary>
      <ul>
        {topics.map((t, i) => (
          <li key={t.id}>
            <label><input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} /> {i + 1}. {t.title}</label>
          </li>
        ))}
      </ul>
      <a
        className={ids.length ? 'primary' : 'secondary is-disabled'}
        aria-disabled={!ids.length}
        href={ids.length ? routeToHash({ view: 'repasar', subjectId, topicIds: ids }) : undefined}
        onClick={() => ids.length && sfx.open()}
      >
        <Icon name="play" /> Repasar {ids.length} {ids.length === 1 ? 'tema' : 'temas'}
      </a>
    </details>
  );
}

/** Nivel de exigencia de la asignatura: cambia la retención objetivo y las nuevas al día (ver LEVELS en srs.ts). */
function LevelPicker({ subject, onChange, onError }: { subject: Subject; onChange: (l: Level) => void; onError: (msg: string) => void }) {
  async function pick(level: Level) {
    if (level === subject.level) return;
    const before = subject.level;
    onChange(level); // se ve al instante; si falla, se deshace
    try {
      await updateSubject(subject.id, { level });
      sfx.check();
    } catch (e) {
      onChange(before);
      sfx.error();
      const msg = (e as Error).message;
      onError(/level/.test(msg) ? 'Para elegir nivel, ejecuta antes supabase/03-niveles.sql en el SQL Editor de Supabase.' : msg);
    }
  }
  const cur = LEVELS[subject.level] ?? LEVELS.equilibrado;
  return (
    <div className="level-picker">
      <div className="segmented" role="radiogroup" aria-label="Nivel de exigencia">
        {(Object.keys(LEVELS) as Level[]).map((l) => (
          <button key={l} type="button" role="radio" aria-checked={(subject.level ?? 'equilibrado') === l} title={LEVELS[l].hint} onClick={() => pick(l)}>
            {LEVELS[l].label}
          </button>
        ))}
      </div>
      <span className="level-meta">{cur.hint} · {Math.round(cur.retention * 100)} % · {cur.newPerDay} nuevas/día</span>
    </div>
  );
}
