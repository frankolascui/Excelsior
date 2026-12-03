// Ejercicios de un tema: una hoja .md con preguntas numeradas. Como un simulacro, pero sin reloj
// ni panel de respuestas: de cada pregunta solo se apunta si la acertaste o la fallaste.
// Lógica pura (texto entra, trozos salen): se prueba en exercises.test.ts.
import { blank, codeMask, findSolutions, HEADING, ITEM, joinTrim, readList } from './checks';

export interface ExerciseItem {
  /** Clave estable dentro de la hoja: el número («3», «1.2»), con «#2» si el número se repite. */
  key: string;
  n: string;
  question: string;
  answer?: string;
}
export type ExerciseSegment = { kind: 'md'; text: string } | { kind: 'q'; item: ExerciseItem };

export type Mark = 'ok' | 'fail';
export type Marks = Record<string, Mark>;
/** Una vuelta terminada: cuándo y cómo quedó. */
export interface Attempt { at: string; ok: number; fail: number; total: number }

// «## Ejercicio 3», «### Problema 2.1:», «### 4. Título», «## Pregunta 5 (2 puntos)».
const Q_HEADING = /^(?:\*\*)?\s*(?:ejercicio|problema|pregunta|actividad|cuesti[oó]n)\s*(\d{1,3}(?:\.\d{1,3})*)\b|^(\d{1,3}(?:\.\d{1,3})*)[.)]\s/i;

function headingNumber(title: string): string | null {
  const m = title.replace(/^[\s*_★]+/, '').match(Q_HEADING);
  return m ? m[1] ?? m[2] : null;
}

/**
 * Parte la hoja en texto normal y preguntas, y une cada pregunta con su solución (si la hoja trae «## Soluciones»).
 * - Si hay títulos «## Ejercicio N» (o «### N. …»), cada uno es una pregunta con todo lo que lleva debajo.
 * - Si no, cada elemento de una lista numerada «N. …» es una pregunta.
 * - La sección de soluciones se quita solo si todas las preguntas encuentran la suya; si no, se deja tal cual.
 */
export function splitExercises(markdown: string): { segments: ExerciseSegment[]; items: ExerciseItem[]; solutionsUsed: boolean } {
  const lines = markdown.split('\n');
  const code = codeMask(lines);
  const sol = findSolutions(lines, code);
  const inSol = (i: number) => sol !== null && i >= sol.from && i < sol.to;
  const qHeading = (i: number) => {
    if (code[i]) return null;
    const h = lines[i].match(HEADING);
    if (!h || h[1].length < 2) return null;
    const n = headingNumber(h[2]);
    return n ? { level: h[1].length, n, title: h[2] } : null;
  };

  // 1. Las soluciones: por títulos con número o por lista numerada.
  const answers = new Map<string, string[]>();
  const addAnswer = (n: string, text: string) => { const l = answers.get(n) ?? []; l.push(text); answers.set(n, l); };
  if (sol) {
    let i = sol.from + 1;
    while (i < sol.to) {
      const qh = qHeading(i);
      if (qh) {
        let j = i + 1;
        while (j < sol.to && !(HEADING.test(lines[j]) && !code[j] && lines[j].match(HEADING)![1].length <= qh.level)) j++;
        addAnswer(qh.n, joinTrim(lines.slice(i + 1, j)));
        i = j;
        continue;
      }
      if (code[i] || !ITEM.test(lines[i])) { i++; continue; }
      const { items, end } = readList(lines, i, (k) => k >= sol.to || code[k] || HEADING.test(lines[k]));
      for (const it of items) addAnswer(it.n, joinTrim(it.lines));
      i = Math.max(end, i + 1);
    }
  }

  // 2. Las preguntas: [desde, hasta) en líneas.
  const blocks: { from: number; to: number; n: string; question: string }[] = [];
  const byHeading = lines.some((_, i) => !inSol(i) && qHeading(i));
  for (let i = 0; i < lines.length; i++) {
    if (inSol(i) || code[i]) continue;
    if (byHeading) {
      const qh = qHeading(i);
      if (!qh) continue;
      let j = i + 1;
      while (j < lines.length && !inSol(j) && !(qHeading(j)) && !(!code[j] && HEADING.test(lines[j]) && lines[j].match(HEADING)![1].length <= qh.level)) j++;
      const title = qh.title.replace(/^[\s*_★]+/, '').replace(/\*\*$/, '').trim();
      const body = joinTrim(lines.slice(i + 1, j));
      blocks.push({ from: i, to: j, n: qh.n, question: `**${title}**${body ? `\n\n${body}` : ''}` });
      i = j - 1;
    } else if (ITEM.test(lines[i])) {
      const { items, end } = readList(lines, i, (k) => code[k] || inSol(k));
      // Todas las preguntas de la lista empiezan en la misma línea; la primera lleva hasta dónde llega la lista.
      for (const it of items) blocks.push({ from: i, to: i, n: it.n, question: joinTrim(it.lines) });
      blocks[blocks.length - items.length].to = end;
      i = end - 1;
    }
  }

  // 3. Claves y soluciones.
  const seen = new Map<string, number>();
  const items: ExerciseItem[] = blocks.map((b) => {
    const c = (seen.get(b.n) ?? 0) + 1;
    seen.set(b.n, c);
    const a = answers.get(b.n);
    return { key: c > 1 ? `${b.n}#${c}` : b.n, n: b.n, question: b.question, answer: a && a.length ? a.shift() : undefined };
  });
  const solutionsUsed = sol !== null && items.length > 0 && items.every((it) => it.answer !== undefined);

  // 4. Trozos: el texto que no es pregunta se queda donde estaba.
  const drop = new Set<number>();
  if (solutionsUsed && sol) {
    for (let k = sol.from; k < sol.to; k++) drop.add(k);
    let k = sol.from - 1;
    while (k >= 0 && blank(lines[k])) k--;
    if (k >= 0 && !code[k] && /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[k])) drop.add(k);
  }
  const segments: ExerciseSegment[] = [];
  let buf: string[] = [];
  const flush = () => { const t = buf.join('\n'); if (t.trim()) segments.push({ kind: 'md', text: t }); buf = []; };
  let b = 0;
  for (let i = 0; i < lines.length; i++) {
    if (b < blocks.length && i === blocks[b].from) {
      flush();
      const to = blocks[b].to;
      while (b < blocks.length && blocks[b].from === i) { segments.push({ kind: 'q', item: items[b] }); b++; }
      i = to - 1;
      continue;
    }
    if (!drop.has(i)) buf.push(lines[i]);
  }
  flush();
  return { segments, items, solutionsUsed };
}

/** Cuántas acertadas, falladas y sin marcar. */
export function tally(items: Pick<ExerciseItem, 'key'>[], marks: Marks): { ok: number; fail: number; todo: number; total: number } {
  let ok = 0;
  let fail = 0;
  for (const it of items) {
    if (marks[it.key] === 'ok') ok++;
    else if (marks[it.key] === 'fail') fail++;
  }
  return { ok, fail, todo: items.length - ok - fail, total: items.length };
}

/** Marca o desmarca: tocar otra vez la misma marca la quita. */
export function toggleMark(marks: Marks, key: string, mark: Mark): Marks {
  const next = { ...marks };
  if (next[key] === mark) delete next[key];
  else next[key] = mark;
  return next;
}

/** Cierra una vuelta: la guarda en el historial (máx. 30) y deja las marcas en blanco. Sin marcas no guarda nada. */
export function finishRound(items: Pick<ExerciseItem, 'key'>[], marks: Marks, attempts: Attempt[], now = new Date()): Attempt[] {
  const t = tally(items, marks);
  if (!t.ok && !t.fail) return attempts;
  return [...attempts, { at: now.toISOString(), ok: t.ok, fail: t.fail, total: t.total }].slice(-30);
}
