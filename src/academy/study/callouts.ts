// Recuadros con tipo (callouts) y otras marcas pequeñas que la hoja dibuja mejor sin dejar de ser Markdown.
// Son «plugins» de remark: reciben el árbol de la hoja ya leído y lo retocan antes de dibujarlo.
// Lógica pura: se prueba en callouts.test.ts y se explica en docs/apuntes-bloque-1.md.
import type { Blockquote, Heading, Nodes, Parent, PhrasingContent, Root, Text } from 'mdast';

export type CalloutKind = 'imagina' | 'examen' | 'modelo' | 'ojo' | 'correccion' | 'curriculo';

/** Las seis marcas: `> [!EXAMEN]` al principio de un recuadro. */
export const CALLOUTS: Record<CalloutKind, { mark: string; title: string; hint: string }> = {
  imagina: { mark: 'IMAGINA', title: 'Imagínalo así', hint: 'Una imagen o comparación para entenderlo' },
  examen: { mark: 'EXAMEN', title: 'Esto cae en el examen', hint: 'Lo más probable de examen' },
  modelo: { mark: 'MODELO', title: 'Respuesta modelo', hint: 'Cómo se contestaría en el examen' },
  ojo: { mark: 'OJO', title: 'Ojo, error típico', hint: 'El fallo que más se repite' },
  correccion: { mark: 'CORRECCION', title: 'Corrección de tus apuntes', hint: 'Algo de tus apuntes que estaba mal' },
  curriculo: { mark: 'CURRICULO', title: 'Currículo (puede entrar, confírmalo con tu profe)', hint: 'Sale en el currículo oficial' },
};

const KIND_BY_MARK = new Map(Object.entries(CALLOUTS).map(([k, v]) => [v.mark, k as CalloutKind]));
const MARK = /^\s*\[!([A-ZÁÉÍÓÚa-záéíóú]+)\][ \t]*\n?/;

/** De «[!Examen]» o «[!CORRECCIÓN]» al tipo; null si no es una marca conocida. */
export function calloutKind(mark: string): CalloutKind | null {
  const clean = mark.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  return KIND_BY_MARK.get(clean) ?? null;
}

/** Recorre todos los nodos del árbol (sin librerías: el árbol es pequeño). */
function walk(node: Nodes, fn: (n: Nodes, parent: Parent | null) => void, parent: Parent | null = null) {
  fn(node, parent);
  if ('children' in node) for (const c of [...(node as Parent).children]) walk(c as Nodes, fn, node as Parent);
}

/**
 * Plugin de recuadros: si el primer párrafo de un `>` empieza por `[!TIPO]`, quita la marca
 * y le pone la clase `callout callout-tipo`. Un `>` sin marca queda igual (sigue con su bombilla).
 */
export function remarkCallouts() {
  return (tree: Root) => {
    walk(tree, (n) => {
      if (n.type !== 'blockquote') return;
      const bq = n as Blockquote;
      const first = bq.children[0];
      if (!first || first.type !== 'paragraph') return;
      const head = first.children[0];
      if (!head || head.type !== 'text') return;
      const m = head.value.match(MARK);
      if (!m) return;
      const kind = calloutKind(m[1]);
      if (!kind) return;
      head.value = head.value.slice(m[0].length);
      // Si tras la marca la línea quedó vacía, fuera también el salto que la seguía.
      if (!head.value) first.children.shift();
      const next = first.children[0];
      if (next && next.type === 'break') first.children.shift();
      if (!first.children.length) bq.children.shift();
      bq.data = { ...bq.data, hProperties: { className: ['callout', `callout-${kind}`], dataCallout: kind } };
    });
  };
}

/**
 * Plugin del subrayador: `==texto==` se pinta como <mark>. Funciona aunque dentro haya **negrita**
 * (busca la pareja de `==` entre los trozos de un mismo párrafo). El código no se toca: allí el texto
 * no es un nodo «text», así que nunca llega aquí.
 */
export function remarkHighlight() {
  return (tree: Root) => {
    walk(tree, (n) => {
      if (!('children' in n)) return;
      const p = n as Parent;
      if (!p.children.some((c) => c.type === 'text' && c.value.includes('=='))) return;
      p.children = highlightChildren(p.children as PhrasingContent[]) as typeof p.children;
    });
  };
}

interface Mark { type: 'mark'; children: PhrasingContent[]; data: { hName: 'mark' } }
const mark = (children: PhrasingContent[]): Mark => ({ type: 'mark', children, data: { hName: 'mark' } });

function highlightChildren(kids: PhrasingContent[]): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  let open = null as PhrasingContent[] | null; // dentro de un == … == todavía sin cerrar
  for (const k of kids) {
    if (k.type !== 'text' || !k.value.includes('==')) { (open ?? out).push(k); continue; }
    const parts = k.value.split('==');
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (i > 0) {
        if (open) {
          // Cierra: «====» o «== ==» sin nada dentro no es subrayado.
          const a = open[0], z = open[open.length - 1];
          const padded = (a?.type === 'text' && /^\s/.test(a.value)) || (z?.type === 'text' && /\s$/.test(z.value)); // «a == b == c» no es subrayado
          if (!padded && open.some((x) => x.type !== 'text' || x.value.trim())) out.push(mark(open) as unknown as PhrasingContent);
          else out.push({ type: 'text', value: `==${open.map((x) => (x as Text).value).join('')}==` });
          open = null;
        } else open = [];
      }
      if (part) (open ?? out).push({ type: 'text', value: part });
    }
  }
  // Un == sin pareja se queda como estaba.
  if (open) {
    out.push({ type: 'text', value: '==' });
    out.push(...open);
  }
  return mergeText(out);
}

function mergeText(kids: PhrasingContent[]): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  for (const k of kids) {
    const last = out[out.length - 1];
    if (k.type === 'text' && last?.type === 'text') last.value += k.value;
    else out.push(k);
  }
  return out;
}

/**
 * Plugin de apartados de examen: un `##` o `###` con ★ quita la estrella del texto y lleva
 * al final una insignia dorada «Examen» (la pinta el CSS, así no cambia el enlace del índice).
 */
export function remarkStarHeadings() {
  return (tree: Root) => {
    walk(tree, (n) => {
      if (n.type !== 'heading') return;
      const h = n as Heading;
      if (h.depth !== 2 && h.depth !== 3) return;
      let star = false;
      walk(h, (x) => {
        if (x.type === 'text' && x.value.includes('★')) { star = true; x.value = x.value.replace(/★/g, ''); }
      });
      if (!star) return;
      h.data = { ...h.data, hProperties: { className: ['star-heading'] } };
      h.children.push({ type: 'emphasis', children: [], data: { hName: 'span', hProperties: { className: ['exam-badge'], title: 'Lo más probable de examen' } } } as PhrasingContent);
    });
  };
}

/**
 * Botón «Recuadro ▾» del editor: mete `> [!TIPO]` en el cursor.
 * - Sin nada elegido: si la línea está vacía, el recuadro va en ella; si no, en una línea nueva debajo.
 * - Con texto elegido: esas líneas pasan a estar dentro del recuadro.
 * Deja líneas en blanco alrededor para que el recuadro no se pegue al texto de al lado.
 * Devuelve el texto nuevo y dónde queda el cursor.
 */
export function insertCallout(text: string, from: number, to: number, kind: CalloutKind): { text: string; cursor: number } {
  const mark = `> [!${CALLOUTS[kind].mark}]`;
  const lineStart = (i: number) => text.lastIndexOf('\n', i - 1) + 1;
  const lineEnd = (i: number) => { const e = text.indexOf('\n', i); return e < 0 ? text.length : e; };
  let start: number;
  let end: number;
  let body: string;
  if (from === to) {
    const s = lineStart(from);
    const e = lineEnd(from);
    const empty = text.slice(s, e).trim() === '';
    start = empty ? s : e;
    end = e;
    body = '> ';
  } else {
    start = lineStart(from);
    end = lineEnd(Math.max(from, to - 1));
    body = text.slice(start, end).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
  }
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead = !before.trim() ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const block = `${lead}${mark}\n${body}`;
  const trail = !after.trim() ? '' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  return { text: before + block + trail + after, cursor: (before + block).length };
}
