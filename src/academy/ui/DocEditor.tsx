import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { TextStyle, Color } from '@tiptap/extension-text-style';
import { getMaterial, saveDocContent } from '../study/api';
import { DocSaver, flushAllDocs, registerDoc, type SaveState } from '../study/docsave';
import { cleanDocHtml } from '../study/docclean';
import { shrinkImage } from './images';
import { askText } from './Dialog';
import { sfx } from '../sfx';
import { Icon } from './Icon';

export { cleanDocHtml };

const TEXT_COLORS = ['#111827', '#dc2626', '#ea580c', '#16a34a', '#2563eb', '#7c3aed'];
const MARK_COLORS = ['#fde047', '#fdba74', '#86efac', '#93c5fd', '#d8b4fe', '#fda4af'];
export const MAX_IMG = 300_000; // bytes por imagen (base64 pesa 4/3): el documento entero cabe en 500 000 caracteres.
export const MAX_DOC_CHARS = 500_000; // mismo límite que el check de supabase/11-material.sql

const readDataUrl = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b);
});

/**
 * Editor tipo Docs para tus apuntes: escribes con formato (títulos, negrita, listas, subrayado) sin ver Markdown.
 * Se guarda solo, un momento después de dejar de escribir. Pegar desde Word o Google Docs conserva el formato.
 */
export default function DocEditor({ id, title, content, version, onTitle, onSaved }: {
  id: string; title: string; content: string; version: string; onTitle: (t: string) => void; onSaved?: () => void;
}) {
  const [state, setState] = useState<SaveState>('guardado');
  const [err, setErr] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  // Un solo guardado a la vez, con versión: no pisa lo de otro dispositivo (study/docsave.ts).
  const saver = useRef<DocSaver | null>(null);
  if (!saver.current) {
    saver.current = new DocSaver(version, async (html, base) => {
      const clean = cleanDocHtml(html);
      if (clean.length > MAX_DOC_CHARS) throw new Error('El documento es demasiado grande para guardarse (máx. 500 000 caracteres). Quita imágenes o divídelo en dos.');
      const v = await saveDocContent(id, clean, base);
      if (v) onSaved?.();
      return v;
    }, (s) => { setState(s.state); setSaveErr(s.error); });
  }
  useEffect(() => {
    const s = saver.current!;
    const off = registerDoc(id, s);
    // Al ocultar o cerrar la pestaña, se guarda ya lo pendiente.
    const hide = () => { if (document.visibilityState === 'hidden') void flushAllDocs(); };
    const leave = () => { void flushAllDocs(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    // Aviso del navegador si cierras con cambios sin guardar.
    const warn = (e: BeforeUnloadEvent) => { if (s.dirty) { void s.flush(); e.preventDefault(); } };
    window.addEventListener('beforeunload', warn);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('beforeunload', warn);
      // Al salir, se guarda lo que quede; se puede esperar desde fuera (flushDoc) hasta que termine.
      void s.flush().finally(off);
    };
  }, [id]);

  /** Conflicto: quedarse con la versión del otro dispositivo o guardar la de aquí encima. */
  async function resolve(mine: boolean) {
    try {
      const fresh = await getMaterial(id);
      if (mine) await saver.current!.keepMine(fresh.updated_at);
      else { saver.current!.takeTheirs(fresh.updated_at); editor?.commands.setContent(cleanDocHtml(fresh.content), { emitUpdate: false }); }
      sfx.tick();
    } catch (e) { setErr((e as Error).message); }
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true } }),
      Highlight.configure({ multicolor: true }),
      TextStyle, Color,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
      Image.configure({ allowBase64: true }),
      TaskList, TaskItem.configure({ nested: true }),
    ],
    content: cleanDocHtml(content),
    editorProps: {
      attributes: { class: 'doc-body', 'aria-label': 'Texto del documento', spellcheck: 'true' },
      handlePaste: (_v, ev) => {
        const f = Array.from(ev.clipboardData?.files ?? []).find((x) => /^image\//.test(x.type));
        if (!f) return false;
        void putImage(f); return true;
      },
      handleDrop: (_v, ev) => {
        const f = Array.from((ev as DragEvent).dataTransfer?.files ?? []).find((x) => /^image\//.test(x.type));
        if (!f) return false;
        void putImage(f); return true;
      },
    },
    onUpdate: ({ editor: ed }) => { saver.current!.set(ed.getHTML()); },
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<null | 'color' | 'mark' | 'toc'>(null);

  async function putImage(file: File) {
    try {
      const small = await shrinkImage(file);
      if (small.size > MAX_IMG) { setErr('La imagen pesa demasiado (máx. 300 KB tras comprimir). Usa una más pequeña.'); return; }
      const src = await readDataUrl(small);
      setErr(null);
      editor?.chain().focus().setImage({ src, alt: file.name.replace(/\.[^.]+$/, '') }).run();
    } catch (e) { setErr((e as Error).message); }
  }
  async function setLink() {
    if (!editor) return;
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = await askText({ title: 'Enlace', label: 'Dirección (https://…). Vacío = quitar', initial: prev ?? 'https://' });
    if (url === null) return;
    const t = url.trim();
    if (!t || t === 'https://') editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else if (/^https?:\/\//i.test(t)) editor.chain().focus().extendMarkRange('link').setLink({ href: t }).run();
    else setErr('El enlace debe empezar por http:// o https://');
  }


  const active = useEditorState({
    editor,
    selector: ({ editor: ed }) => ed ? {
      h1: ed.isActive('heading', { level: 1 }), h2: ed.isActive('heading', { level: 2 }), h3: ed.isActive('heading', { level: 3 }),
      b: ed.isActive('bold'), i: ed.isActive('italic'), u: ed.isActive('underline'), mark: ed.isActive('highlight'),
      ul: ed.isActive('bulletList'), ol: ed.isActive('orderedList'), quote: ed.isActive('blockquote'),
      undo: ed.can().undo(), redo: ed.can().redo(),
      link: ed.isActive('link'), task: ed.isActive('taskList'), table: ed.isActive('table'),
      left: ed.isActive({ textAlign: 'left' }), center: ed.isActive({ textAlign: 'center' }),
      right: ed.isActive({ textAlign: 'right' }), justify: ed.isActive({ textAlign: 'justify' }),
      words: ed.getText().trim().split(/\s+/).filter(Boolean).length,
      heads: (() => { const o: { lvl: number; text: string; pos: number }[] = []; ed.state.doc.descendants((n, pos) => { if (n.type.name === 'heading') o.push({ lvl: n.attrs.level as number, text: n.textContent, pos }); }); return o; })(),
    } : null,
  });

  if (!editor) return <p className="muted">Abriendo documento…</p>;
  const c = () => editor.chain().focus();
  const B = ({ on, label, title: t, run, children }: { on?: boolean; label: string; title?: string; run: () => void; children: React.ReactNode }) => (
    <button type="button" className="doc-btn" aria-pressed={on} aria-label={label} title={t ?? label} onMouseDown={(e) => e.preventDefault()} onClick={run}>{children}</button>
  );
  return (
    <div className="doc">
      <input className="doc-title" value={title} aria-label="Título del documento" placeholder="Sin título"
        onChange={(e) => onTitle(e.target.value)} />
      <div className="doc-tools" role="toolbar" aria-label="Formato">
        <B label="Título" on={active?.h1} run={() => c().toggleHeading({ level: 1 }).run()}>H1</B>
        <B label="Apartado" on={active?.h2} run={() => c().toggleHeading({ level: 2 }).run()}>H2</B>
        <B label="Subapartado" on={active?.h3} run={() => c().toggleHeading({ level: 3 }).run()}>H3</B>
        <span className="doc-sep" />
        <B label="Negrita" title="Negrita (Ctrl+B)" on={active?.b} run={() => c().toggleBold().run()}><b>N</b></B>
        <B label="Cursiva" title="Cursiva (Ctrl+I)" on={active?.i} run={() => c().toggleItalic().run()}><i>K</i></B>
        <B label="Subrayado" title="Subrayado (Ctrl+U)" on={active?.u} run={() => c().toggleUnderline().run()}><u>S</u></B>
        <B label="Resaltar" on={active?.mark} run={() => c().toggleHighlight().run()}><mark>A</mark></B>
        <B label="Color del texto" on={menu === 'color'} run={() => setMenu(menu === 'color' ? null : 'color')}><span className="doc-ink">A</span></B>
        <B label="Color de resaltado" on={menu === 'mark'} run={() => setMenu(menu === 'mark' ? null : 'mark')}><Icon name="edit" size={15} /></B>
        <B label="Enlace" on={active?.link} run={() => { void setLink(); }}><Icon name="link" size={15} /></B>
        <B label="Quitar formato" run={() => c().unsetAllMarks().clearNodes().run()}>T<sub>x</sub></B>
        <span className="doc-sep" />
        <B label="Alinear a la izquierda" on={active?.left} run={() => c().setTextAlign('left').run()}>⇤</B>
        <B label="Centrar" on={active?.center} run={() => c().setTextAlign('center').run()}>↔</B>
        <B label="Alinear a la derecha" on={active?.right} run={() => c().setTextAlign('right').run()}>⇥</B>
        <B label="Justificar" on={active?.justify} run={() => c().setTextAlign('justify').run()}>☰</B>
        <span className="doc-sep" />
        <B label="Lista" on={active?.ul} run={() => c().toggleBulletList().run()}>• —</B>
        <B label="Lista numerada" on={active?.ol} run={() => c().toggleOrderedList().run()}>1.</B>
        <B label="Lista de tareas" on={active?.task} run={() => c().toggleTaskList().run()}>☑</B>
        <B label="Cita" on={active?.quote} run={() => c().toggleBlockquote().run()}>“ ”</B>
        <B label="Línea" run={() => c().setHorizontalRule().run()}>―</B>
        <span className="doc-sep" />
        <B label="Insertar tabla" run={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Icon name="table" size={15} /></B>
        <B label="Insertar imagen" run={() => fileRef.current?.click()}><Icon name="image" size={15} /></B>
        <B label="Índice" on={menu === 'toc'} run={() => setMenu(menu === 'toc' ? null : 'toc')}>§</B>
        <span className="doc-sep" />
        <B label="Deshacer" title="Deshacer (Ctrl+Z)" run={() => c().undo().run()}><Icon name="undo" size={15} /></B>
        <B label="Rehacer" title="Rehacer (Ctrl+Y)" run={() => c().redo().run()}><Icon name="redo" size={15} /></B>
        <span className={`doc-state ${state}`} aria-live="polite">
          {state === 'guardado' ? 'Guardado' : state === 'guardando' ? 'Guardando…' : state === 'cambios' ? 'Sin guardar' : state === 'conflicto' ? 'Cambiado en otro dispositivo' : 'No se pudo guardar'}
        </span>
        {state === 'error' && <button type="button" className="ghost small" onClick={() => { sfx.tick(); void saver.current!.retry(); }}>Reintentar</button>}
      </div>
      {menu === 'color' && (
        <div className="doc-pop" role="group" aria-label="Color del texto">
          {TEXT_COLORS.map((col) => <button key={col} type="button" className="doc-swatch" style={{ background: col }} aria-label={`Texto ${col}`}
            onMouseDown={(e) => e.preventDefault()} onClick={() => { c().setColor(col).run(); setMenu(null); }} />)}
          <button type="button" className="ghost small" onMouseDown={(e) => e.preventDefault()} onClick={() => { c().unsetColor().run(); setMenu(null); }}>Quitar</button>
        </div>
      )}
      {menu === 'mark' && (
        <div className="doc-pop" role="group" aria-label="Color de resaltado">
          {MARK_COLORS.map((col) => <button key={col} type="button" className="doc-swatch" style={{ background: col }} aria-label={`Resaltar ${col}`}
            onMouseDown={(e) => e.preventDefault()} onClick={() => { c().setHighlight({ color: col }).run(); setMenu(null); }} />)}
          <button type="button" className="ghost small" onMouseDown={(e) => e.preventDefault()} onClick={() => { c().unsetHighlight().run(); setMenu(null); }}>Quitar</button>
        </div>
      )}
      {active?.table && (
        <div className="doc-pop" role="toolbar" aria-label="Tabla">
          <button type="button" className="ghost small" onClick={() => c().addRowAfter().run()}>+ Fila</button>
          <button type="button" className="ghost small" onClick={() => c().deleteRow().run()}>− Fila</button>
          <button type="button" className="ghost small" onClick={() => c().addColumnAfter().run()}>+ Columna</button>
          <button type="button" className="ghost small" onClick={() => c().deleteColumn().run()}>− Columna</button>
          <button type="button" className="ghost small" onClick={() => c().toggleHeaderRow().run()}>Cabecera</button>
          <button type="button" className="ghost small" onClick={() => c().mergeOrSplit().run()}>Unir / dividir</button>
          <button type="button" className="ghost small danger" onClick={() => c().deleteTable().run()}>Borrar tabla</button>
        </div>
      )}
      {menu === 'toc' && (
        <nav className="doc-pop doc-toc" aria-label="Índice">
          {active?.heads.length ? active.heads.map((h) => (
            <button key={h.pos} type="button" className="doc-toc-item" style={{ paddingLeft: 8 + (h.lvl - 1) * 14 }}
              onClick={() => { editor.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run(); }}>{h.text || 'Sin título'}</button>
          )) : <span className="muted">Añade títulos (H1–H3) y saldrán aquí.</span>}
        </nav>
      )}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void putImage(f); }} />
      <EditorContent editor={editor} className="doc-page" />
      <p className="doc-count muted">{active?.words ?? 0} palabras</p>
      {state === 'conflicto' && (
        <div className="doc-conflict" role="alert">
          <p>Este documento cambió en otro dispositivo mientras escribías. Elige qué versión se queda.</p>
          <span className="row-end">
            <button type="button" className="ghost small" onClick={() => void resolve(false)}>Usar la del otro dispositivo</button>
            <button type="button" className="small" onClick={() => void resolve(true)}>Guardar la mía encima</button>
          </span>
        </div>
      )}
      {state === 'error' && saveErr && <p className="error">{saveErr}</p>}
      {err && <p className="error">{err}</p>}
    </div>
  );
}
