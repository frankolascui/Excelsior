// Dos paneles en pantallas anchas: el texto de cada apartado a la izquierda y, a la derecha,
// sus dibujos (gráficos, esquemas Mermaid, pizarras, imágenes). Lógica pura; se prueba en panes.test.ts.
import { codeMask } from './checks';

export interface Pane { text: string; figures: string }

/** Bloques ``` que son dibujos y van al panel derecho. */
const FIGURE_LANGS = new Set(['mermaid', 'svg', 'geometria', 'geometría', 'pizarra']);
const FENCE_OPEN = /^\s{0,3}(```|~~~)\s*([^\s`]*)/;
/** Una línea con solo imágenes: «![pie](a.png)» o varias seguidas. */
const IMAGE_LINE = /^\s{0,3}(?:!\[[^\]]*\]\([^)]+\)\s*)+$/;
const H2 = /^\s{0,3}##\s+\S/;

/**
 * Parte la hoja por apartados «## …» y, dentro de cada uno, separa los dibujos del texto.
 * Lo que va antes del primer «##» es un apartado más. El orden se respeta en los dos lados.
 */
export function splitPanes(markdown: string): Pane[] {
  const lines = markdown.split('\n');
  const code = codeMask(lines);
  const panes: { text: string[]; figures: string[] }[] = [{ text: [], figures: [] }];
  for (let i = 0; i < lines.length; i++) {
    const cur = panes[panes.length - 1];
    if (!code[i] && H2.test(lines[i]) && (cur.text.some((l) => l.trim()) || cur.figures.length)) {
      panes.push({ text: [lines[i]], figures: [] });
      continue;
    }
    const open = lines[i].match(FENCE_OPEN);
    if (open && code[i] && (i === 0 || !code[i - 1] || isClose(lines, code, i - 1))) {
      // Un bloque ``` entero: si es un dibujo, al panel derecho.
      let j = i + 1;
      while (j < lines.length && code[j] && !(lines[j].trim().startsWith(open[1]) && lines[j].trim().replace(/[`~]/g, '') === '')) j++;
      const block = lines.slice(i, Math.min(j + 1, lines.length));
      if (FIGURE_LANGS.has(open[2].toLowerCase())) cur.figures.push(block.join('\n'), '');
      else cur.text.push(...block);
      i = j;
      continue;
    }
    if (!code[i] && IMAGE_LINE.test(lines[i])) { cur.figures.push(lines[i]); continue; }
    if (!code[i] && !lines[i].trim() && cur.figures.length && cur.figures[cur.figures.length - 1].startsWith('![')) cur.figures.push('');
    cur.text.push(lines[i]);
  }
  return panes
    .map((p) => ({ text: p.text.join('\n').trim(), figures: p.figures.join('\n').trim() }))
    .filter((p) => p.text || p.figures);
}

/** ¿La línea k cierra un bloque ```? (para saber si la siguiente valla abre otro). */
function isClose(lines: string[], code: boolean[], k: number): boolean {
  let open = 0;
  for (let i = 0; i <= k; i++) if (code[i] && FENCE_OPEN.test(lines[i])) open++;
  return open % 2 === 0;
}

/** ¿Merece la pena el modo de dos paneles? Solo si algún apartado tiene dibujos. */
export const hasFigures = (panes: Pane[]) => panes.some((p) => p.figures);
