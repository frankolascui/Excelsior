// Apartados con dibujos en dos columnas: el texto a la izquierda y sus gráficos al lado, a la derecha.
// Es un plugin rehype (trabaja sobre el árbol ya convertido a HTML, sin HTML crudo): cada apartado
// (de un título ## o ### al siguiente) que tenga dibujos se envuelve en
//   <div class="md-sec"> <h2/> <div class="md-sec-text">…</div> <div class="md-sec-figs">…</div> </div>
// Los apartados sin dibujos se quedan como estaban. El CSS decide si se ven al lado (pantallas anchas) o seguidos.
import type { Element, ElementContent, Root, RootContent } from 'hast';

const FIGURE_LANGS = new Set(['geometria', 'geometría', 'pizarra', 'mermaid', 'svg']);

const isEl = (n: RootContent | ElementContent, tag?: string): boolean => n.type === 'element' && (!tag || n.tagName === tag);
const blank = (n: RootContent | ElementContent) => n.type === 'text' && !n.value.trim();

/** ¿Es un dibujo? Un bloque ```geometria/pizarra/mermaid/svg o un párrafo que solo lleva imágenes. */
export function isFigure(n: RootContent): boolean {
  if (n.type !== 'element') return false;
  if (n.tagName === 'pre') {
    const code = n.children.find((c): c is Element => isEl(c, 'code'));
    const cls = (code?.properties?.className as string[] | undefined) ?? [];
    const lang = cls.find((c) => c.startsWith('language-'))?.slice(9);
    return !!lang && FIGURE_LANGS.has(lang);
  }
  if (n.tagName === 'p') {
    const kids = n.children.filter((c) => !blank(c) && !isEl(c, 'br'));
    return kids.length > 0 && kids.every((c) => isEl(c, 'img'));
  }
  return false;
}

const isSplit = (n: RootContent) => n.type === 'element' && /^(h[1-3]|hr)$/.test(n.tagName);

export function rehypeFigureColumns() {
  return (tree: Root) => {
    const out: RootContent[] = [];
    let chunk: RootContent[] = [];
    const flush = () => {
      const figs = chunk.filter(isFigure);
      const body = chunk.filter((n) => !isFigure(n));
      const hasText = body.some((n) => !blank(n) && !isSplit(n));
      if (figs.length && hasText) {
        const head = isSplit(chunk[0]) && !isEl(chunk[0], 'hr') ? [chunk[0]] : [];
        const text = body.filter((n) => !head.includes(n));
        out.push({
          type: 'element', tagName: 'div', properties: { className: ['md-sec'] },
          children: [
            ...(head as ElementContent[]),
            { type: 'element', tagName: 'div', properties: { className: ['md-sec-text'] }, children: text as ElementContent[] },
            { type: 'element', tagName: 'div', properties: { className: ['md-sec-figs'] }, children: figs as ElementContent[] },
          ],
        });
      } else out.push(...chunk);
      chunk = [];
    };
    for (const n of tree.children) {
      if (isSplit(n)) {
        flush();
        if (isEl(n, 'hr')) { out.push(n); continue; }
      }
      chunk.push(n);
    }
    flush();
    tree.children = out;
  };
}
