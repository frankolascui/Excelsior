import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import DOMPurify from 'dompurify';
import { updateMaterial } from '../study/api';
import { sfx } from '../sfx';
import { Icon } from './Icon';

/** Lo que se guarda: solo etiquetas de texto con formato. Nada de scripts, estilos ni enlaces raros. */
export function cleanDocHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'hr', 'a'],
    ALLOWED_ATTR: ['href'],
    ALLOWED_URI_REGEXP: /^https?:/i,
  });
}

/**
 * Editor tipo Docs para tus apuntes: escribes con formato (títulos, negrita, listas, subrayado) sin ver Markdown.
 * Se guarda solo, un momento después de dejar de escribir. Pegar desde Word o Google Docs conserva el formato.
 */
export default function DocEditor({ id, title, content, onTitle, onSaved }: {
  id: string; title: string; content: string; onTitle: (t: string) => void; onSaved?: () => void;
}) {
  const [state, setState] = useState<'guardado' | 'cambios' | 'guardando' | 'error'>('guardado');
  const [err, setErr] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);

  async function flush() {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const html = pending.current;
    if (html === null) return;
    pending.current = null;
    setState('guardando');
    try { await updateMaterial(id, { content: cleanDocHtml(html) }); setState('guardado'); setErr(null); onSaved?.(); }
    catch (e) { setState('error'); setErr((e as Error).message); pending.current = html; }
  }

  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true } }), Highlight],
    content: cleanDocHtml(content),
    editorProps: { attributes: { class: 'doc-body', 'aria-label': 'Texto del documento', spellcheck: 'true' } },
    onUpdate: ({ editor: ed }) => {
      pending.current = ed.getHTML();
      setState('cambios');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 900);
    },
  });
  // Al salir, se guarda lo que quede.
  useEffect(() => () => { void flush(); }, []);

  const active = useEditorState({
    editor,
    selector: ({ editor: ed }) => ed ? {
      h1: ed.isActive('heading', { level: 1 }), h2: ed.isActive('heading', { level: 2 }), h3: ed.isActive('heading', { level: 3 }),
      b: ed.isActive('bold'), i: ed.isActive('italic'), u: ed.isActive('underline'), mark: ed.isActive('highlight'),
      ul: ed.isActive('bulletList'), ol: ed.isActive('orderedList'), quote: ed.isActive('blockquote'),
      undo: ed.can().undo(), redo: ed.can().redo(),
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
        <span className="doc-sep" />
        <B label="Lista" on={active?.ul} run={() => c().toggleBulletList().run()}>• —</B>
        <B label="Lista numerada" on={active?.ol} run={() => c().toggleOrderedList().run()}>1.</B>
        <B label="Cita" on={active?.quote} run={() => c().toggleBlockquote().run()}>“ ”</B>
        <span className="doc-sep" />
        <B label="Deshacer" title="Deshacer (Ctrl+Z)" run={() => c().undo().run()}><Icon name="undo" size={15} /></B>
        <B label="Rehacer" title="Rehacer (Ctrl+Y)" run={() => c().redo().run()}><Icon name="redo" size={15} /></B>
        <span className={`doc-state ${state}`} aria-live="polite">
          {state === 'guardado' ? 'Guardado' : state === 'guardando' ? 'Guardando…' : state === 'cambios' ? 'Sin guardar' : 'No se pudo guardar'}
        </span>
        {state === 'error' && <button type="button" className="ghost small" onClick={() => { sfx.tick(); void flush(); }}>Reintentar</button>}
      </div>
      <EditorContent editor={editor} className="doc-page" />
      {err && <p className="error">{err}</p>}
    </div>
  );
}
