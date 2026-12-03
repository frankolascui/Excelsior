import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { getPage, getSubject, listTopics, replacePageContent, updatePage, uploadImage } from '../study/api';
import { getUserId } from '../../cloud';
import { safeName } from '../study/svg';
import { CoverLabelsCtx, PageImagesCtx } from './Figures';
import { isImageFile, pastedName, shrinkImage } from './images';
import { canEdit, subjectAccess, type Access } from '../study/groups';
import { headingsOf, sectionsOf, smartFormat, starOnly, stripLeadingTitle } from '../study/format';
import { splitChecks, withCheckSlots, type CheckItem } from '../study/checks';
import { CALLOUTS, insertCallout, type CalloutKind } from '../study/callouts';
import { defaultSheetTitle, routeToHash } from '../study/logic';
import { pastedMarkdown } from '../study/paste';
import type { Page, Subject } from '../study/types';
import { sfx } from '../sfx';
import { Icon } from './Icon';
import { askConfirm } from './Dialog';
import { Menu } from './Kit';
import { WriteBoard } from './WriteBoard';
import { hasFigures, splitPanes } from '../study/panes';

// Las fórmulas (KaTeX) pesan mucho: se cargan solo al abrir una hoja.
const md = () => import('./Markdown');
const Markdown = lazy(() => md().then((m) => ({ default: m.Markdown })));
const Toc = lazy(() => md().then((m) => ({ default: m.Toc })));

/**
 * Lo que se dibuja de una hoja: las preguntas de «Compruébalo» con su solución unida
 * y, al leer, sin el # Título repetido. En el editor el texto se ve tal cual.
 */
function useSheet(content: string, title: string | null) {
  return useMemo(() => {
    const text = title === null ? content : stripLeadingTitle(content, title);
    return withCheckSlots(splitChecks(text).segments);
  }, [content, title]);
}

interface Props { subjectId: string; topicId: string; pageId: string; edit: boolean }

/** Una hoja: se lee como unos apuntes cuidados y se edita en Markdown con vista previa al lado. */
export function PageView({ subjectId, topicId, pageId, edit: wantEdit }: Props) {
  const [access, setAccess] = useState<Access | undefined>(undefined);
  const editable = canEdit(access ?? null);
  const edit = wantEdit && editable;
  const [page, setPage] = useState<Page | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [topicName, setTopicName] = useState('…');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [beforeFormat, setBeforeFormat] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [board, setBoard] = useState(false);
  const wide = useWide();
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const reading = useSheet(page?.content ?? '', page?.title ?? '');
  const preview = useSheet(content, null);

  useEffect(() => {
    getPage(pageId).then((p) => { setPage(p); setTitle(p.title); setContent(p.content); }).catch((e) => setError(e.message));
    Promise.all([getSubject(subjectId), listTopics(subjectId)]).then(async ([sub, ts]) => {
      setSubject(sub);
      setAccess(sub ? await subjectAccess(subjectId, sub.user_id) : null);
      setTopicName(ts.find((t) => t.id === topicId)?.title ?? '…');
    }).catch(() => setAccess(null));
  }, [pageId, subjectId, topicId]);

  const dirty = page !== null && (title !== page.title || content !== page.content);

  // Avisa antes de cerrar la pestaña si hay cambios sin guardar.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    if (!page || !dirty) return;
    setSaving(true);
    try {
      const clean = title.trim() || (topicName !== '…' ? defaultSheetTitle(topicName, (page.position ?? 0) + 1) : page.title);
      await updatePage(page.id, { title: clean, content });
      setPage({ ...page, title: clean, content });
      setTitle(clean);
      setError(null);
      sfx.saved();
    } catch (err) { setError((err as Error).message); sfx.error(); }
    setSaving(false);
  }

  /** Al pegar, el texto entra ya ordenado (y con su formato si viene de Word o Docs). */
  /** Pegar o arrastrar una imagen: se reduce, se sube a la carpeta de la hoja y se escribe ![](nombre) en el cursor. */
  async function addImages(files: File[], el: HTMLTextAreaElement) {
    if (!page || !files.length) return;
    const at = el.selectionStart;
    setUploading(true);
    try {
      const names: string[] = [];
      for (const f of files) {
        const blob = await shrinkImage(f);
        const generic = !f.name || /^image\.(png|jpe?g|gif|webp)$/i.test(f.name);
        const name = generic ? pastedName(blob.type) : safeName(f.name);
        await uploadImage(page.id, name, blob);
        names.push(name);
      }
      const text = names.map((n) => `![](${n})`).join('\n');
      const before = content.slice(0, at);
      const pad = before && !before.endsWith('\n') ? '\n' : '';
      setContent(before + pad + text + '\n' + content.slice(at));
      setError(null);
      sfx.saved();
    } catch (err) { setError((err as Error).message); sfx.error(); }
    setUploading(false);
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const imgs = [...e.clipboardData.files].filter(isImageFile);
    if (imgs.length) { e.preventDefault(); addImages(imgs, e.currentTarget); return; }
    const text = pastedMarkdown(e.clipboardData);
    if (!text.trim()) return;
    e.preventDefault();
    const el = e.currentTarget;
    const { selectionStart: a, selectionEnd: b } = el;
    const next = content.slice(0, a) + text + content.slice(b);
    setContent(next);
    requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = a + text.length; });
  }

  function formatAll() {
    const next = smartFormat(content);
    if (next === content) return;
    setBeforeFormat(content);
    setContent(next);
    sfx.check();
  }

  /** Botón «Recuadro ▾»: mete la marca en el cursor del editor. */
  function addCallout(kind: CalloutKind) {
    const el = area.current;
    const a = el?.selectionStart ?? content.length;
    const b = el?.selectionEnd ?? a;
    const r = insertCallout(content, a, b, kind);
    setContent(r.text);
    setBeforeFormat(null);
    requestAnimationFrame(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = r.cursor; } });
  }

  /** Deshace la última importación: el contenido de antes vuelve y el de ahora queda guardado por si acaso. */
  async function restorePrevious() {
    if (!page || page.prev_content == null) return;
    try {
      const now = page.content;
      await replacePageContent(page.id, { content: page.prev_content }, now);
      setPage({ ...page, content: page.prev_content, prev_content: now });
      setContent(page.prev_content);
      sfx.undo();
    } catch (err) { setError((err as Error).message); sfx.error(); }
  }

  const go = async (editMode: boolean) => {
    if (!editMode && dirty && !(await askConfirm({ title: 'Tienes cambios sin guardar', message: 'Si sales ahora, se perderán.', confirmLabel: 'Salir sin guardar', danger: true }))) return;
    if (!editMode && dirty && page) { setTitle(page.title); setContent(page.content); }
    sfx.page();
    location.hash = routeToHash({ view: 'hoja', subjectId, topicId, pageId, edit: editMode });
  };

  if (!page || access === undefined) return <p className="muted">{error ?? 'Abriendo hoja…'}</p>;

  const spine = { '--spine': subject?.color ?? 'var(--c2)' } as React.CSSProperties;

  const images = { ownerId: page.user_id ?? getUserId() ?? '', pageId: page.id };

  return (
    <PageImagesCtx.Provider value={images}>
    <section className="stack" style={spine}>
      <nav className="crumbs">
        <a className="back-btn" href={routeToHash({ view: 'asignatura', subjectId, topicId })} onClick={() => sfx.page()}><Icon name="left" size={16} /> Volver al tema</a>
        <a href="#academy/">Estantería</a> <span>›</span>
        <a href={routeToHash({ view: 'asignatura', subjectId })}>{subject?.name ?? '…'}</a> <span>›</span>
        <a href={routeToHash({ view: 'asignatura', subjectId, topicId })}>{topicName}</a>
      </nav>

      {edit ? (
        <div
          className="stack"
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); }
          }}
        >
          <div className="row">
            <input className="title-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-label="Título de la hoja" />
            <button className="primary" onClick={save} disabled={saving || !dirty}><Icon name="check" /> {saving ? 'Guardando…' : dirty ? 'Guardar' : 'Guardado'}</button>
            <button className="ghost" onClick={() => go(false)}><Icon name="eye" /> Ver</button>
          </div>
          <div className="row toolbar">
            <button className="secondary" onClick={formatAll} title="Viñetas, títulos y conceptos en negrita"><Icon name="sparkles" /> Ordenar formato</button>
            <CalloutPicker onPick={addCallout} />
            {beforeFormat !== null && (
              <button className="ghost small" onClick={() => { setContent(beforeFormat); setBeforeFormat(null); sfx.undo(); }}><Icon name="undo" size={16} /> Deshacer</button>
            )}
            <span className="muted small">{uploading ? 'Subiendo imagen…' : 'Pega desde Word o Docs sin miedo: se conserva el formato. Imágenes: pégalas o arrástralas. Ctrl+S guarda.'}</span>
          </div>
          <details className="cheats">
            <summary className="muted small">Chuleta de formato</summary>
            <p className="small mono">## Apartado · ### Subapartado · ## Apartado ★ (de examen) · **negrita** · ==subrayado== · - lista · 1. lista · | tabla | · $x^2$ · $$fórmula$$</p>
            <p className="small mono">&gt; recuadro · {(Object.keys(CALLOUTS) as CalloutKind[]).map((k) => `> [!${CALLOUTS[k].mark}] ${CALLOUTS[k].title.replace(/ \(.*/, '')}`).join(' · ')}</p>
            <p className="small mono">```(sin lenguaje) esquema con flechas ``` · ```mermaid diagrama ``` · **Compruébalo** + 1. pregunta … y al final ## Soluciones con 1. respuesta</p>
            <p className="small mono">```geometria  A = punto(0,0) · s = segmento(A,B) · c = circulo(A,B) · m = mediatriz(A,B) · funcion("x^2") · ejes · cuadricula · --- = paso ```</p>
            <p className="small mono">```pizarra  a = caja(x,y,ancho,alto,"Texto") · circulo(x,y,r,"T") · elipse · rombo · flecha(a,b,"T") · texto(x,y,"T") · relleno · color=rojo · --- = paso ```</p>
            <p className="small mono">```svg dibujo ``` (class="claro" = fondo blanco · class="etiqueta" = nombre que se tapa · &lt;g class="paso"&gt; = paso a paso) · ![pie de foto](foto.png): pega o arrastra la imagen aquí</p>
          </details>
          <div className="editor">
            <textarea
              ref={area}
              value={content}
              onChange={(e) => { setContent(e.target.value); setBeforeFormat(null); }}
              onPaste={onPaste}
              onDragOver={(e) => { if ([...e.dataTransfer.items].some((i) => i.kind === 'file')) e.preventDefault(); }}
              onDrop={(e) => {
                const imgs = [...e.dataTransfer.files].filter(isImageFile);
                if (!imgs.length) return;
                e.preventDefault();
                addImages(imgs, e.currentTarget);
              }}
              spellCheck
              placeholder="Escribe o pega aquí tus apuntes…"
            />
            <div className="preview panel"><Suspense fallback={null}><Markdown text={preview.markdown} checks={preview.blocks} /></Suspense></div>
          </div>
        </div>
      ) : (
        <div className="reader">
          <article className="paper">
            <header className="paper-head">
              <p className="eyebrow">{topicName}</p>
              <h1 className="page-title">{page.title}</h1>
              <div className="paper-actions">
                <button className={`ghost small${board ? ' on' : ''}`} aria-pressed={board} onClick={() => { setBoard((v) => !v); sfx.open(); }}><Icon name="pen" size={16} /> Pizarra</button>
                {editable && <button className="ghost small" onClick={() => go(true)}><Icon name="edit" size={16} /> Editar</button>}
                {editable && page.prev_content != null && <Menu label="Más opciones de la hoja" items={[
                  { icon: 'undo', label: 'Volver a la versión anterior', onSelect: restorePrevious },
                ]} />}
              </div>
            </header>
            {page.content.trim()
              ? <StudyModes pageId={page.id} markdown={reading.markdown} checks={reading.blocks} twoPane={wide && !board} />
              : <p className="muted">{editable ? 'Hoja en blanco. Pulsa Editar para escribir o pegar tus apuntes.' : 'Hoja en blanco.'}</p>}
          </article>
          {board && <WriteBoard storageKey={`excelsior:pizarra:hoja:${page.id}`} title={page.title} onClose={() => setBoard(false)} />}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </section>
    </PageImagesCtx.Provider>
  );
}

/** «Recuadro ▾»: la lista de los seis tipos; al elegir uno se mete en el cursor. */
function CalloutPicker({ onPick }: { onPick: (k: CalloutKind) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  return (
    <details className="callout-picker" ref={ref}>
      <summary className="secondary">Recuadro ▾</summary>
      <ul className="menu-list" role="menu">
        {(Object.keys(CALLOUTS) as CalloutKind[]).map((k) => (
          <li key={k}>
            <button type="button" role="menuitem" title={CALLOUTS[k].hint}
              onMouseDown={(e) => e.preventDefault() /* el editor no pierde lo que tenías elegido */}
              onClick={() => { ref.current?.removeAttribute('open'); onPick(k); }}>
              <span className={`callout-dot callout-${k}`} /> {CALLOUTS[k].title}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

type Mode = 'leer' | 'frio' | 'estrella';
const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'leer', label: 'Leer', hint: 'La hoja entera' },
  { id: 'frio', label: 'Esquema en frío', hint: 'Solo los títulos: recuerda y luego abre' },
  { id: 'estrella', label: 'Solo ★', hint: 'Lo marcado para el examen' },
];
const modeKey = (id: string) => `excelsior:hoja-modo:${id}`;
const recallKey = (id: string) => `excelsior:hoja-recuerdo:${id}`;
function readLocal<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function writeLocal(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
}

/**
 * Tres formas de usar la hoja (se recuerda la elegida en cada hoja, en este navegador):
 * Leer (entera), Esquema en frío (solo títulos; recuerdas y abres) y Solo ★ (lo de examen).
 */
/** Pantalla ancha (≥ 1280 px): entonces los dibujos de cada apartado van en un panel a la derecha. */
function useWide(min = 1280) {
  const q = `(min-width: ${min}px)`;
  const [wide, setWide] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return wide;
}

/** Dos paneles: el texto de cada apartado a la izquierda y sus dibujos a la derecha, fijos mientras lo lees. */
function TwoPanes({ markdown, checks }: { markdown: string; checks: CheckItem[][] }) {
  const panes = useMemo(() => splitPanes(markdown), [markdown]);
  return (
    <div className="panes">
      {panes.map((p, i) => (
        <section key={i} className={`pane-row${p.figures ? '' : ' no-figs'}`}>
          <div className="pane-text">{p.text && <Markdown text={p.text} checks={checks} />}</div>
          {p.figures && <aside className="pane-figs" aria-label="Dibujos del apartado"><Markdown text={p.figures} /></aside>}
        </section>
      ))}
    </div>
  );
}

function StudyModes({ pageId, markdown, checks, twoPane }: { pageId: string; markdown: string; checks: CheckItem[][]; twoPane?: boolean }) {
  const starred = useMemo(() => starOnly(markdown), [markdown]);
  const split = useMemo(() => twoPane && hasFigures(splitPanes(markdown)), [twoPane, markdown]);
  const [mode, setMode] = useState<Mode>(() => readLocal<Mode>(modeKey(pageId), 'leer'));
  const shown: Mode = mode === 'estrella' && !starred ? 'leer' : mode;
  const pick = (m: Mode) => { setMode(m); writeLocal(modeKey(pageId), m); sfx.tick(); };
  return (
    <>
      <div className="study-modes">
        <div className="segmented" role="radiogroup" aria-label="Cómo usar la hoja">
          {MODES.map((m) => {
            const off = m.id === 'estrella' && !starred;
            return (
              <button key={m.id} type="button" role="radio" aria-checked={shown === m.id} disabled={off}
                title={off ? 'Esta hoja no marca nada con ★' : m.hint} onClick={() => pick(m.id)}>
                {m.label}
              </button>
            );
          })}
        </div>
        {!starred && <span className="muted small">Esta hoja no marca nada con ★</span>}
      </div>
      {shown === 'leer' && (
        <>
          <Suspense fallback={null}><Toc text={markdown} /></Suspense>
          <Suspense fallback={<p className="muted">Cargando…</p>}>{split ? <TwoPanes markdown={markdown} checks={checks} /> : <Markdown text={markdown} checks={checks} />}</Suspense>
        </>
      )}
      {shown === 'estrella' && (
        <>
          <p className="mode-note muted small"><Icon name="star" size={14} /> Solo los apartados con ★ y los recuadros «Esto cae en el examen». Para el repaso del día antes.</p>
          <Suspense fallback={<p className="muted">Cargando…</p>}><Markdown text={starred} checks={checks} /></Suspense>
        </>
      )}
      {shown === 'frio' && <CoverLabelsCtx.Provider value={true}><ColdOutline key={markdown} pageId={pageId} markdown={markdown} checks={checks} /></CoverLabelsCtx.Provider>}
    </>
  );
}

/** Esquema en frío: solo los títulos. Escribe de memoria lo que recuerdes y luego abre cada apartado. */
function ColdOutline({ pageId, markdown, checks }: { pageId: string; markdown: string; checks: CheckItem[][] }) {
  const sections = useMemo(() => sectionsOf(markdown).filter((s) => s.heading), [markdown]);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const [last, setLast] = useState(() => readLocal<{ n: number; total: number; on: string } | null>(recallKey(pageId), null));
  const [answered, setAnswered] = useState<number | null>(null);
  const all = sections.length > 0 && open.size === sections.length;
  const show = (i: number) => { setOpen((s) => new Set(s).add(i)); sfx.tick(); };

  if (!sections.length) return <p className="muted">Esta hoja no tiene apartados (##): no hay esquema que recordar.</p>;
  return (
    <div className="cold">
      <p className="mode-note">
        <Icon name="layers" size={16} /> Escribe de memoria lo que recuerdes de cada apartado y luego ábrelo.
        {last && <span className="muted small"> La última vez recordabas {last.n} de {last.total}.</span>}
      </p>
      <ol className="cold-list">
        {sections.map((s, i) => {
          const subs = headingsOf(s.body).filter((h) => h.level === 3);
          return (
            <li key={i} className={open.has(i) ? 'cold-item is-open' : 'cold-item'}>
              {open.has(i) ? (
                <Suspense fallback={<p className="muted">Cargando…</p>}><Markdown text={`${s.raw}\n\n${s.body}`} checks={checks} /></Suspense>
              ) : (
                <>
                  <div className="cold-head">
                    <h2 className="cold-title">{s.heading!.text.replace(/★/g, '').trim()}{s.star && <span className="exam-badge" />}</h2>
                    <button type="button" className="secondary small" onClick={() => show(i)}><Icon name="eye" size={14} /> Mostrar</button>
                  </div>
                  {subs.length > 0 && <ul className="cold-subs">{subs.map((h) => <li key={h.slug}>{h.text.replace(/★/g, '').trim()}</li>)}</ul>}
                </>
              )}
            </li>
          );
        })}
      </ol>
      {!all && open.size < sections.length && (
        <button type="button" className="link small" onClick={() => setOpen(new Set(sections.map((_, i) => i)))}>Abrir todos</button>
      )}
      {all && (
        <div className="recall">
          {answered === null ? (
            <>
              <p>¿Cuántos apartados recordabas?</p>
              <div className="recall-btns">
                {Array.from({ length: sections.length + 1 }, (_, n) => (
                  <button key={n} type="button" className="secondary small" onClick={() => {
                    const r = { n, total: sections.length, on: new Date().toISOString().slice(0, 10) };
                    writeLocal(recallKey(pageId), r);
                    setLast(r);
                    setAnswered(n);
                    sfx.saved();
                  }}>{n}</button>
                ))}
              </div>
            </>
          ) : (
            <p>Anotado: {answered} de {sections.length}. {answered === sections.length ? 'Lo tienes.' : 'Repasa los que no salían y vuelve a intentarlo mañana.'}</p>
          )}
        </div>
      )}
    </div>
  );
}
