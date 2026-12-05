// «Compruébalo» interactivo: une cada pregunta con su solución, que en las hojas está al final.
// Lógica pura (texto entra, trozos salen): se prueba en checks.test.ts y se explica en docs/apuntes-bloque-1.md.

/** n es texto: «17» o «1.1» (Dibujo Técnico numera así). */
export interface CheckItem { n: string; question: string; answer?: string }
export type Segment =
  | { kind: 'md'; text: string }
  | { kind: 'checks'; items: CheckItem[] };

// «**Compruébalo**», «**Comprueba sin mirar:**» o «### Compruébalo» (sin distinguir mayúsculas ni la tilde),
// con un paréntesis opcional detrás: «**Compruébalo** (2 min)».
const MARKER = /^\s{0,3}(?:#{2,3}\s+)?(?:\*\*|__)?\s*compru[eé]ba(?:lo)?(?:\s+sin\s+mirar)?\s*:?\s*(?:\*\*|__)?\s*:?\s*(?:\([^)]*\))?\s*$/i;
// «17. texto», «17) texto» o «1.1. texto» / «1.1 texto».
export const ITEM = /^\s{0,3}(\d{1,3}(?:\.\d{1,3})+\.?|\d{1,3}[.)])\s+(.*)$/;
export const itemNumber = (raw: string) => raw.replace(/[.)]$/, '');
export const HEADING = /^\s{0,3}(#{1,6})\s+(.*)$/;
const FENCE = /^\s{0,3}(```|~~~)/;
const SOLUTIONS = /^soluciones\b/i;

/** Para cada línea, si está dentro de un bloque ``` (o es su valla). Ahí no se busca nada. */
export function codeMask(lines: string[]): boolean[] {
  let open: string | null = null;
  return lines.map((l) => {
    const f = l.match(FENCE);
    if (open) { if (f && f[1] === open) open = null; return true; }
    if (f) { open = f[1]; return true; }
    return false;
  });
}

export const blank = (l: string) => l.trim() === '';
const indented = (l: string) => /^(\s{2,}|\t)\S/.test(l);

/** Quita las líneas en blanco del final de un trozo y une sus líneas. */
export function joinTrim(lines: string[]): string {
  const out = [...lines];
  while (out.length && blank(out[out.length - 1])) out.pop();
  return out.map((l) => l.replace(/^\s{2,4}/, '')).join('\n').trim();
}

/**
 * Lee una lista numerada desde `start`: cada «N. texto» abre un elemento y las líneas con sangría
 * (o separadas por una línea en blanco y con sangría) lo continúan. Devuelve los elementos y la línea
 * donde termina la lista.
 */
export function readList(lines: string[], start: number, stop: (i: number) => boolean): { items: { n: string; lines: string[] }[]; end: number } {
  const items: { n: string; lines: string[] }[] = [];
  let i = start;
  while (i < lines.length && !stop(i)) {
    const m = lines[i].match(ITEM);
    if (m) { items.push({ n: itemNumber(m[1]), lines: [m[2]] }); i++; continue; }
    if (!items.length) break;
    if (indented(lines[i])) { items[items.length - 1].lines.push(lines[i]); i++; continue; }
    if (blank(lines[i])) {
      // Una línea en blanco sigue la lista solo si después viene otro número o una línea con sangría.
      let j = i;
      while (j < lines.length && blank(lines[j])) j++;
      if (j < lines.length && !stop(j) && (ITEM.test(lines[j]) || indented(lines[j]))) {
        for (; i < j; i++) items[items.length - 1].lines.push('');
        continue;
      }
    }
    break;
  }
  return { items, end: i };
}

/** Busca la sección «## Soluciones…» o «### Soluciones…»: [inicio, fin) en líneas, o null. */
export function findSolutions(lines: string[], code: boolean[]): { from: number; to: number } | null {
  for (let i = 0; i < lines.length; i++) {
    if (code[i]) continue;
    const h = lines[i].match(HEADING);
    if (!h || (h[1].length !== 2 && h[1].length !== 3)) continue;
    if (!SOLUTIONS.test(h[2].replace(/^[\s*_★]+/, ''))) continue;
    const level = h[1].length;
    let to = i + 1;
    for (; to < lines.length; to++) {
      if (code[to]) continue;
      const h2 = lines[to].match(HEADING);
      if (h2 && h2[1].length <= level) break;
    }
    return { from: i, to };
  }
  return null;
}

/**
 * Parte la hoja en trozos de Markdown normal y bloques «Compruébalo» con su solución unida.
 * - Bloque de preguntas: la línea «**Compruébalo**» seguida de una lista numerada.
 * - Soluciones: la sección «## Soluciones…»; cada «N. texto» es la solución de la pregunta N.
 * - Si todas las preguntas encuentran solución, la sección de soluciones se quita (solutionsUsed = true).
 *   Si falta alguna, se deja tal cual, para no perder nada.
 * - Lo que está dentro de bloques ``` no se toca.
 */
export function splitChecks(markdown: string): { segments: Segment[]; solutionsUsed: boolean } {
  const lines = markdown.split('\n');
  const code = codeMask(lines);
  const sol = findSolutions(lines, code);
  const inSol = (i: number) => sol !== null && i >= sol.from && i < sol.to;

  // 1. Las soluciones, en el orden en que aparecen. Si un número se repite (cada bloque empieza en 1),
  //    se reparten en orden: la primera pregunta 1 se lleva la primera solución 1.
  const answers = new Map<string, string[]>();
  if (sol) {
    let i = sol.from + 1;
    while (i < sol.to) {
      if (code[i] || !ITEM.test(lines[i])) { i++; continue; }
      const { items, end } = readList(lines, i, (k) => k >= sol.to || code[k] || HEADING.test(lines[k]));
      for (const it of items) {
        const list = answers.get(it.n) ?? [];
        list.push(joinTrim(it.lines));
        answers.set(it.n, list);
      }
      i = Math.max(end, i + 1);
    }
  }

  // 2. Los bloques de preguntas: [desde, hasta) en líneas, con sus preguntas.
  const blocks: { from: number; to: number; items: CheckItem[] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (code[i] || inSol(i) || !MARKER.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && blank(lines[j])) j++;
    if (j >= lines.length || code[j] || !ITEM.test(lines[j])) continue;
    const { items, end } = readList(lines, j, (k) => code[k] || inSol(k));
    if (!items.length) continue;
    blocks.push({ from: i, to: end, items: items.map((it) => ({ n: it.n, question: joinTrim(it.lines) })) });
    i = end - 1;
  }
  // Sin «Compruébalo» que unir, la hoja queda exactamente igual.
  if (!blocks.length) return { segments: [{ kind: 'md', text: markdown }], solutionsUsed: false };

  // 3. Cada pregunta se lleva su solución.
  let total = 0;
  let found = 0;
  for (const b of blocks) {
    for (const it of b.items) {
      total++;
      const a = answers.get(it.n);
      if (a && a.length) { it.answer = a.shift(); found++; }
    }
  }
  const solutionsUsed = sol !== null && found === total;

  // 4. Si están todas, se quita la sección de soluciones y la raya «---» que suele ir justo antes.
  const drop = new Set<number>();
  if (solutionsUsed && sol) {
    for (let k = sol.from; k < sol.to; k++) drop.add(k);
    let k = sol.from - 1;
    while (k >= 0 && blank(lines[k])) k--;
    if (k >= 0 && !code[k] && /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[k])) drop.add(k);
  }

  // 5. Se monta la lista de trozos.
  const segments: Segment[] = [];
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join('\n');
    if (text.trim()) segments.push({ kind: 'md', text });
    buf = [];
  };
  let b = 0;
  for (let i = 0; i < lines.length; i++) {
    if (b < blocks.length && i === blocks[b].from) {
      flush();
      segments.push({ kind: 'checks', items: blocks[b].items });
      i = blocks[b].to - 1;
      b++;
      continue;
    }
    if (!drop.has(i)) buf.push(lines[i]);
  }
  flush();
  return { segments, solutionsUsed };
}

/** Marca que deja un bloque de preguntas dentro del Markdown, para dibujarlo en su sitio. */
export const CHECKS_LANG = 'compruebalo';

/**
 * Vuelve a juntar los trozos en un solo Markdown: cada bloque de preguntas queda como un
 * bloque «```compruebalo N» que la pantalla cambia por las preguntas interactivas.
 * Así la hoja se dibuja de una vez (el índice y los saltos a cada apartado siguen funcionando).
 */
export function withCheckSlots(segments: Segment[]): { markdown: string; blocks: CheckItem[][] } {
  const blocks: CheckItem[][] = [];
  const parts = segments.map((s) => {
    if (s.kind === 'md') return s.text;
    blocks.push(s.items);
    return `\n\`\`\`${CHECKS_LANG}\n${blocks.length - 1}\n\`\`\`\n`;
  });
  return { markdown: parts.join('\n'), blocks };
}
