import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  createDoc, createExercise, createPage, deleteMaterial, getMaterial as fetchMaterial, listExercises, listMaterials, listPages, materialBlob, materialUrl, updateMaterial, uploadMaterial,
} from '../study/api';
import { byPosition, nextPosition, swapWithNeighbour } from '../study/logic';
import { tidyText } from '../study/format';
import { turndown } from '../study/paste';
import type { Material } from '../study/types';
import { sfx } from '../sfx';
import { askConfirm, askText } from './Dialog';
import { Icon, type IconName } from './Icon';
import { DropZone, Menu, Modal } from './Kit';
import { ZoomLayer } from './Zoom';
import { flushDoc } from '../study/docsave';
import { generateCards, generateMarkdown, toPlainText, type AiMode } from '../study/ai';
import { addDrafts } from '../study/drafts';

/** Lee un documento después de guardar lo pendiente: al reabrir, copiar o descargar sale siempre lo último escrito. */
async function getMaterial(id: string): Promise<Material> {
  await flushDoc(id);
  return fetchMaterial(id);
}

const DocEditor = lazy(() => import('./DocEditor'));

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.heic,.docx,.doc,.pptx,.ppt,.txt,.md,application/pdf,image/*';

const kindOf = (m: Pick<Material, 'kind' | 'mime' | 'title'>): 'doc' | 'pdf' | 'image' | 'office' | 'text' | 'other' => {
  if (m.kind === 'doc') return 'doc';
  const t = (m.mime ?? '') + ' ' + m.title.toLowerCase();
  if (/pdf/.test(t)) return 'pdf';
  if (/image\//.test(t) || /\.(png|jpe?g|webp|gif|heic)$/.test(m.title.toLowerCase())) return 'image';
  if (/word|presentation|powerpoint|msword|\.docx?|\.pptx?/.test(t)) return 'office';
  if (/text\//.test(t) || /\.(txt|md)$/.test(m.title.toLowerCase())) return 'text';
  return 'other';
};
const ICON: Record<ReturnType<typeof kindOf>, IconName> = { doc: 'edit', pdf: 'book', image: 'eye', office: 'page', text: 'page', other: 'page' };
const LABEL: Record<ReturnType<typeof kindOf>, string> = { doc: 'Documento', pdf: 'PDF', image: 'Imagen', office: 'Word / PowerPoint', text: 'Texto', other: 'Archivo' };
const sizeLabel = (n: number | null) => (n == null ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`);
const safeFile = (s: string) => s.normalize('NFC').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 100) || 'documento';

/** Un documento escrito en la app, pasado a Markdown (para la descarga y para «Copiar a Hojas»). */
export function docToMarkdown(title: string, html: string): string {
  const body = tidyText(turndown().turndown(html || ''));
  return `# ${title}\n\n${body}\n`;
}

/**
 * Pestaña «Material» de un tema: los archivos del profesor (PDF, fotos, Word…) y tus apuntes
 * escritos en un editor tipo Docs. «Descargar todo» los junta en un .zip para pasármelos.
 */
export function MaterialPanel({ topicId, topicTitle }: { topicId: string; topicTitle: string }) {
  const [items, setItems] = useState<Material[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [openDoc, setOpenDoc] = useState<Material | null>(null);
  const [viewing, setViewing] = useState<{ m: Material; url: string } | null>(null);

  // Si cambias de tema mientras carga, la respuesta del tema anterior se descarta.
  const current = useRef(topicId);
  current.current = topicId;
  const reload = () => {
    const t = topicId;
    return listMaterials(t).then((l) => { if (current.current === t) { setItems(l); setError(null); } })
      .catch((e) => { if (current.current === t) { setItems([]); setError(e.message); } });
  };
  useEffect(() => { setOpenDoc(null); reload(); }, [topicId]);

  async function act(fn: () => Promise<unknown>, sound: () => void = sfx.drop) {
    try { await fn(); sound(); await reload(); } catch (err) { setError((err as Error).message); sfx.error(); }
  }

  async function upload(files: File[]) {
    if (!items) return;
    setUploading(false);
    let pos = nextPosition(items);
    const notes: string[] = [];
    setBusy(`Subiendo ${files.length === 1 ? files[0].name : `${files.length} archivos`}…`);
    for (const f of files) {
      try { await uploadMaterial(topicId, f, pos++); } catch (e) { notes.push(`«${f.name}»: ${(e as Error).message}`); }
    }
    setBusy(null);
    await reload();
    if (notes.length) { setError(notes.join(' ')); sfx.error(); } else sfx.confirm();
  }

  async function newDoc() {
    if (!items) return;
    try {
      const d = await createDoc(topicId, 'Mis apuntes', nextPosition(items));
      sfx.place();
      await reload();
      setOpenDoc(d);
    } catch (e) { setError((e as Error).message); sfx.error(); }
  }

  async function open(m: Material) {
    sfx.page();
    if (m.kind === 'doc') {
      try { setOpenDoc(await getMaterial(m.id)); } catch (e) { setError((e as Error).message); }
      return;
    }
    try { setViewing({ m, url: await materialUrl(m.path!) }); } catch (e) { setError((e as Error).message); }
  }

  async function download(m: Material) {
    try {
      if (m.kind === 'doc') {
        const full = await getMaterial(m.id);
        save(new Blob([docToMarkdown(full.title, full.content)], { type: 'text/markdown' }), `${safeFile(full.title)}.md`);
      } else {
        location.href = await materialUrl(m.path!, m.title);
      }
    } catch (e) { setError((e as Error).message); }
  }

  /** Todo el material del tema en un .zip: los archivos tal cual y los documentos en .md. */
  async function downloadAll() {
    if (!items?.length) return;
    setBusy('Preparando el .zip…');
    try {
      const { zipSync } = await import('fflate');
      const files: Record<string, Uint8Array> = {};
      const used = new Set<string>();
      const uniq = (name: string) => {
        let n = name;
        for (let i = 2; used.has(n); i++) n = name.replace(/(\.[^.]*)?$/, ` (${i})$1`);
        used.add(n);
        return n;
      };
      for (const m of byPosition(items)) {
        if (m.kind === 'doc') {
          const full = await getMaterial(m.id);
          files[uniq(`${safeFile(full.title)}.md`)] = new TextEncoder().encode(docToMarkdown(full.title, full.content));
        } else {
          files[uniq(safeFile(m.title))] = new Uint8Array(await (await materialBlob(m.path!)).arrayBuffer());
        }
      }
      save(new Blob([zipSync(files, { level: 6 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `${safeFile(topicTitle)} - material.zip`);
      sfx.confirm();
    } catch (e) { setError((e as Error).message); sfx.error(); }
    setBusy(null);
  }

  if (openDoc) {
    return <DocView doc={openDoc} topicId={topicId} onBack={() => { const id = openDoc.id; setOpenDoc(null); sfx.page(); void flushDoc(id).finally(reload); }} onError={setError} error={error} />;
  }

  return (
    <div className="stack">
      {!items ? <p className="muted">Cargando material…</p> : (
        <ul className="pages">
          {items.length === 0 && !error && <li className="empty-state">Aquí va lo tuyo y lo del profesor: sube sus PDF, fotos de la pizarra o Word, o escribe tus apuntes en un documento. Luego pulsa «Descargar todo» y dáselo a tu IA para que te haga las hojas.</li>}
          {byPosition(items).map((m) => {
            const k = kindOf(m);
            return (
              <li key={m.id} className="page-row mat-row" data-kind={k}>
                <a href="#" onClick={(e) => { e.preventDefault(); open(m); }}>
                  <span className="page-name"><Icon name={ICON[k]} size={16} /> {m.title}</span>
                  <span className="page-meta">{LABEL[k]}{m.size ? ` · ${sizeLabel(m.size)}` : ''} · {new Date(m.updated_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</span>
                </a>
                <Menu items={[
                  { icon: 'edit', label: 'Renombrar', onSelect: async () => {
                    const t = await askText({ title: 'Renombrar', label: 'Nombre', initial: m.title });
                    if (t?.trim()) act(() => updateMaterial(m.id, { title: t.trim().slice(0, 200) }), sfx.saved);
                  } },
                  { icon: 'download', label: m.kind === 'doc' ? 'Descargar (.md)' : 'Descargar', onSelect: () => download(m) },
                  { icon: 'up', label: 'Subir', onSelect: () => act(() => Promise.all(swapWithNeighbour(items, m.id, -1).map((x) => updateMaterial(x.id, { position: x.position })))) },
                  { icon: 'down', label: 'Bajar', onSelect: () => act(() => Promise.all(swapWithNeighbour(items, m.id, 1).map((x) => updateMaterial(x.id, { position: x.position })))) },
                  { icon: 'trash', label: 'Borrar', danger: true, onSelect: async () => {
                    if (await askConfirm({ title: `¿Borrar «${m.title}»?`, message: 'No se puede deshacer.', confirmLabel: 'Borrar', danger: true })) act(() => deleteMaterial(m), sfx.remove);
                  } },
                ]} />
              </li>
            );
          })}
        </ul>
      )}
      <div className="row">
        <button className="primary" onClick={newDoc}><Icon name="plus" /> Documento nuevo</button>
        <button className="ghost" onClick={() => { setUploading(true); sfx.open(); }}><Icon name="upload" /> Subir archivos</button>
        {!!items?.length && <button className="ghost" onClick={downloadAll} disabled={!!busy}><Icon name="download" /> Descargar todo (.zip)</button>}
      </div>
      {busy && <p className="muted small" aria-live="polite">{busy}</p>}
      {uploading && (
        <Modal title="Subir material" onClose={() => setUploading(false)}>
          <DropZone accept={ACCEPT} multiple hint="PDF, fotos, Word, PowerPoint o texto (hasta 25 MB cada uno)" onFiles={upload} />
        </Modal>
      )}
      {viewing && <Viewer m={viewing.m} url={viewing.url} onClose={() => setViewing(null)} onDownload={() => download(viewing.m)} />}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** Qué se creó hoy con IA en este navegador (solo para avisar; el límite real lo pone el servidor). */
const usedKey = (k: 'apunte' | 'mazo') => `excelsior-ai-${k}-${new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date())}`;
const usedToday = (k: 'apunte' | 'mazo') => { try { return localStorage.getItem(usedKey(k)) === '1'; } catch { return false; } };
const markUsed = (k: 'apunte' | 'mazo') => { try { localStorage.setItem(usedKey(k), '1'); } catch { /* sin almacenamiento */ } };

const AI_OPTIONS: { mode: AiMode; kind: 'apunte' | 'mazo'; icon: IconName; title: string; sub: string; ask: string }[] = [
  { mode: 'notes', kind: 'apunte', icon: 'page', title: 'Apunte', sub: 'Hoja con preguntas', ask: 'un apunte nuevo (queda como hoja del tema)' },
  { mode: 'cards', kind: 'mazo', icon: 'cards', title: 'Flashcards', sub: 'Mazo para repasar', ask: 'un mazo de flashcards (va a la bandeja de revisión de Tarjetas)' },
  { mode: 'exercises', kind: 'mazo', icon: 'pen', title: 'Ejercicios', sub: 'Hoja para practicar', ask: 'una hoja de ejercicios (queda en Ejercicios)' },
];

/**
 * «Crear con IA» (Gemini) en el cuaderno: un apunte, un mazo de flashcards o una hoja de ejercicios,
 * siempre a partir del Material del tema (documentos escritos en la app, no PDF).
 * Límite en el servidor: 1 apunte y 1 mazo por día.
 */
export function AiBar({ topicId, onCreated }: { topicId: string; onCreated?: (mode: AiMode) => void }) {
  const [docs, setDocs] = useState<Material[] | null>(null);
  const [pick, setPick] = useState<string[]>([]); // vacío = todo el Material
  const [busy, setBusy] = useState<AiMode | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    setDocs(null); setPick([]);
    listMaterials(topicId).then((l) => { if (live) setDocs(l.filter((m) => m.kind === 'doc')); }).catch(() => { if (live) setDocs([]); });
    return () => { live = false; };
  }, [topicId]);
  const list = docs ?? [];
  async function make(o: (typeof AI_OPTIONS)[number]) {
    const fresh = await listMaterials(topicId).then((l) => l.filter((m) => m.kind === 'doc')).catch(() => list);
    setDocs(fresh);
    const chosen = pick.length ? fresh.filter((d) => pick.includes(d.id)) : fresh;
    if (!chosen.length) { setMsg({ ok: false, text: 'Primero escribe un documento en la pestaña Material: la IA crea a partir de él.' }); return; }
    const limit = o.kind === 'apunte' ? 'Solo puedes crear 1 apunte con IA al día.' : 'Solo puedes crear 1 mazo (flashcards o ejercicios) con IA al día.';
    if (!(await askConfirm({
      title: `¿Crear ${o.ask}?`,
      message: `${limit} Se envía el texto de ${chosen.length === 1 ? `«${chosen[0].title}»` : 'tus documentos del Material'} a Google (Gemini). En el plan gratuito Google puede usarlo para mejorar sus productos: no incluyas datos personales.`,
      confirmLabel: 'Crear con IA',
    }))) return;
    setBusy(o.mode); setMsg(null);
    try {
      const parts: string[] = [];
      for (const d of chosen) parts.push(`# ${d.title}\n${toPlainText((await getMaterial(d.id)).content)}`);
      const text = parts.join('\n\n');
      const name = chosen.length === 1 ? chosen[0].title : 'tu Material';
      if (o.mode === 'cards') {
        addDrafts(topicId, await generateCards(text), 'IA (Gemini)');
        setMsg({ ok: true, text: 'Listo: revisa el mazo en la pestaña Tarjetas, en la bandeja.' });
      } else {
        const md = await generateMarkdown(o.mode as 'notes' | 'exercises', text);
        const head = md.match(/^#\s+(.+)$/m)?.[1]?.trim();
        const body = md.replace(/^#\s+.*\n+/, '');
        if (o.mode === 'notes') {
          const pages = await listPages(topicId);
          await createPage({ topic_id: topicId, title: (head ?? `Apuntes de ${name}`).slice(0, 200), content: body, position: nextPosition(pages) });
          setMsg({ ok: true, text: 'Listo: tu apunte con IA está en Hojas.' });
        } else {
          const sheets = await listExercises(topicId);
          await createExercise({ topic_id: topicId, title: (head ?? `Ejercicios de ${name}`).slice(0, 200), content: body, position: nextPosition(sheets) });
          setMsg({ ok: true, text: 'Listo: tu hoja con IA está en Ejercicios.' });
        }
      }
      markUsed(o.kind); bump((n) => n + 1);
      onCreated?.(o.mode);
      sfx.reward();
    } catch (e) {
      const m = (e as Error).message;
      if (/ya has creado/i.test(m)) { markUsed(o.kind); bump((n) => n + 1); }
      setMsg({ ok: false, text: m }); sfx.error();
    } finally { setBusy(null); }
  }
  const empty = docs !== null && !list.length;
  return (
    <section className="ai-bar" aria-label="Crear con IA a partir del Material">
      <div className="ai-bar-head">
        <span className="ai-bar-label"><Icon name="sparkles" size={18} /> Crear con IA</span>
        <span className="ai-bar-note">Sale de tu Material · 1 apunte y 1 mazo al día</span>
      </div>
      {list.length > 1 && (
        <div className="ai-sources" role="group" aria-label="Fuentes: documentos del Material">
          <span className="ai-sources-label">Fuentes</span>
          <button type="button" className="ai-chip" aria-pressed={!pick.length} onClick={() => { setPick([]); sfx.tick(); }}>Todo el Material</button>
          {list.map((d) => (
            <button key={d.id} type="button" className="ai-chip" aria-pressed={pick.includes(d.id)} title={d.title}
              onClick={() => { setPick((p) => (p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id])); sfx.tick(); }}>
              {d.title}
            </button>
          ))}
        </div>
      )}
      <div className="ai-grid">
        {AI_OPTIONS.map((o) => {
          const done = usedToday(o.kind);
          return (
            <button key={o.mode} type="button" className="ai-btn" disabled={!!busy || empty || done} onClick={() => make(o)}
              title={done ? 'Ya lo usaste hoy. Vuelve mañana.' : o.kind === 'apunte' ? '1 apunte al día' : '1 mazo al día (flashcards o ejercicios)'}>
              <Icon name={o.icon} size={20} />
              <span className="ai-btn-text"><strong>{busy === o.mode ? 'Creando…' : o.title}</strong><small>{done ? 'Hecho hoy' : o.sub}</small></span>
            </button>
          );
        })}
      </div>
      {empty && <p className="ai-msg muted small">Escribe un documento en la pestaña Material para poder usar la IA.</p>}
      {msg && <p className={`ai-msg ${msg.ok ? 'ok' : 'error'} small`} aria-live="polite">{msg.text}</p>}
    </section>
  );
}

function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Ver un archivo dentro de la app: PDF en su visor, imagen con zoom; lo demás se descarga. */
function Viewer({ m, url, onClose, onDownload }: { m: Material; url: string; onClose: () => void; onDownload: () => void }) {
  const k = kindOf(m);
  if (k === 'image') return <ZoomLayer label={m.title} onClose={onClose}><img src={url} alt={m.title} className="mat-img" /></ZoomLayer>;
  return (
    <Modal title={m.title} onClose={onClose} footer={<><button className="ghost" onClick={onDownload}><Icon name="download" /> Descargar</button><button className="primary" onClick={onClose}>Cerrar</button></>}>
      {k === 'pdf'
        ? <iframe className="mat-pdf" src={url} title={m.title} />
        : <p className="muted">Este tipo de archivo no se puede ver dentro de la app. Descárgalo para abrirlo{k === 'office' ? ' con Word o PowerPoint' : ''}.</p>}
    </Modal>
  );
}

/** Un documento abierto: editor tipo Docs, con «Copiar a Hojas» para leerlo como apunte. */
function DocView({ doc, topicId, onBack, onError, error }: { doc: Material; topicId: string; onBack: () => void; onError: (m: string) => void; error: string | null }) {
  const [title, setTitle] = useState(doc.title);
  const titleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(doc.content);
  const titleNow = useRef<string | null>(null);
  const saveTitle = () => {
    if (titleTimer.current) { clearTimeout(titleTimer.current); titleTimer.current = null; }
    const t = titleNow.current;
    if (t === null) return;
    titleNow.current = null;
    updateMaterial(doc.id, { title: t.trim().slice(0, 200) || 'Sin título' }).catch((e) => onError(e.message));
  };
  // Al salir, el título pendiente se guarda ya.
  useEffect(() => saveTitle, []); // eslint-disable-line react-hooks/exhaustive-deps
  function onTitle(t: string) {
    setTitle(t);
    titleNow.current = t;
    if (titleTimer.current) clearTimeout(titleTimer.current);
    titleTimer.current = setTimeout(saveTitle, 700);
  }
  async function toSheet() {
    try {
      const fresh = await getMaterial(doc.id);
      latest.current = fresh.content;
      const pages = await listPages(topicId);
      await createPage({ topic_id: topicId, title: title.trim() || 'Mis apuntes', content: docToMarkdown(title, fresh.content).replace(/^# .*\n\n/, ''), position: nextPosition(pages) });
      sfx.confirm();
      onError('Copiado a Hojas: ya lo tienes como hoja de este tema.');
    } catch (e) { onError((e as Error).message); sfx.error(); }
  }
  return (
    <div className="stack">
      <div className="ex-head">
        <button type="button" className="back-btn ghost small" onClick={onBack}><Icon name="left" size={16} /> Material</button>
        <span className="row-end">
          <button type="button" className="ghost small" onClick={toSheet}><Icon name="page" size={14} /> Copiar a Hojas</button>
        </span>
      </div>
      <Suspense fallback={<p className="muted">Abriendo documento…</p>}>
        <DocEditor id={doc.id} title={title} content={doc.content} version={doc.updated_at} onTitle={onTitle} />
      </Suspense>
      {error && <p className={/^Copiado/.test(error) ? 'muted small' : 'error'}>{error}</p>}
    </div>
  );
}
