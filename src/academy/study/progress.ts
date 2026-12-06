// «¿Voy bien?»: dominio por tema, tendencia de dos semanas y ajustes del plan. Sin IA: solo números de tus datos
// (tarjetas, repasos, ejercicios y notas de simulacros). Lógica pura, se prueba en progress.test.ts.
import { estimatedRetention, trueRetention, type CardStat, type ReviewLog } from './stats';

export type Light = 'verde' | 'amarillo' | 'rojo' | 'sin-datos';

export interface TopicInput {
  id: string;
  title: string;
  /** Tarjetas ya empezadas del tema. */
  started: readonly CardStat[];
  /** Tarjetas sin empezar. */
  newCount: number;
  /** Ejercicios marcados (vuelta actual, o la última cerrada si no hay marcas). */
  exercises: { ok: number; fail: number };
  /** Notas (0–10) de los simulacros que cubren el tema, del más antiguo al más nuevo. */
  grades: readonly number[];
}

export interface TopicProgress {
  id: string;
  title: string;
  /** 0–100, o null si no hay ningún dato. */
  score: number | null;
  light: Light;
  memory: number | null;
  coverage: number;
  exercises: number | null;
  sim: number | null;
  /** Por qué está así, en una frase corta cada una. */
  reasons: string[];
}

export const lightOf = (score: number | null): Light => (score === null ? 'sin-datos' : score >= 70 ? 'verde' : score >= 50 ? 'amarillo' : 'rojo');

/** Pesos: lo que recuerdas (50 %), ejercicios (25 %), última nota de simulacro (25 %). Si falta una parte, se reparte entre las demás. */
const W = { memory: 0.5, exercises: 0.25, sim: 0.25 };
/** Ejercicios marcados mínimos para que cuenten. */
const MIN_EXERCISES = 5;

export function topicProgress(t: TopicInput, now = new Date()): TopicProgress {
  const total = t.started.length + t.newCount;
  const coverage = total ? t.started.length / total : 0;
  const est = estimatedRetention(t.started, now).pct;
  const memory = total === 0 ? null : est === null ? 0 : Math.round(est * coverage);
  const marked = t.exercises.ok + t.exercises.fail;
  const exercises = marked >= MIN_EXERCISES ? Math.round((t.exercises.ok / marked) * 100) : null;
  const last = t.grades.length ? t.grades[t.grades.length - 1] : null;
  const sim = last === null ? null : Math.round(last * 10);
  const parts: [number, number][] = [];
  if (memory !== null) parts.push([memory, W.memory]);
  if (exercises !== null) parts.push([exercises, W.exercises]);
  if (sim !== null) parts.push([sim, W.sim]);
  const wsum = parts.reduce((a, [, w]) => a + w, 0);
  const score = wsum ? Math.round(parts.reduce((a, [v, w]) => a + v * w, 0) / wsum) : null;
  const reasons: string[] = [];
  if (total > 0 && t.started.length === 0) reasons.push('Aún no has empezado sus tarjetas');
  else if (total > 0 && coverage < 0.6) reasons.push(`Has empezado ${Math.round(coverage * 100)} % de sus tarjetas`);
  if (est !== null && est < 80) reasons.push(`Recuerdas ~${est} % de lo estudiado`);
  if (exercises !== null && exercises < 60) reasons.push(`Aciertas ${exercises} % de los ejercicios`);
  if (sim !== null && sim < 65) reasons.push(`Última nota de simulacro: ${(sim / 10).toString().replace('.', ',')}`);
  if (t.grades.length >= 2 && t.grades[t.grades.length - 1] - t.grades[t.grades.length - 2] <= -1) reasons.push('La nota del simulacro ha bajado');
  return { id: t.id, title: t.title, score, light: lightOf(score), memory, coverage, exercises, sim, reasons };
}

export type Direction = 'sube' | 'estable' | 'baja' | 'sin-datos';
export interface Trend {
  /** Respuestas de esta semana (7 días) y de la anterior. */
  now: number;
  before: number;
  /** Retención real de cada semana (%), si hay al menos 10 respuestas en repaso. */
  retNow: number | null;
  retBefore: number | null;
  direction: Direction;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Tu estudio de las dos últimas semanas: ¿crece o baja? Mira cuánto estudias y cuánto recuerdas. */
export function trend(reviews: readonly ReviewLog[], today = new Date()): Trend {
  const edge = (n: number) => addDays(startOfDay(today), -n).getTime(); // días de calendario: un día de 23 o 25 h (cambio de hora) no corre la ventana
  const wk = (from: number, to: number) => reviews.filter((r) => { const t = new Date(r.reviewed_at).getTime(); return t >= edge(from) && t < edge(to); });
  const a = wk(6, -1); // hoy y los 6 días anteriores
  const b = wk(13, 6);
  const ra = trueRetention(a);
  const rb = trueRetention(b);
  const retNow = ra.n >= 10 ? ra.pct : null;
  const retBefore = rb.n >= 10 ? rb.pct : null;
  if (a.length + b.length < 20) return { now: a.length, before: b.length, retNow, retBefore, direction: 'sin-datos' };
  const vol = b.length ? (a.length - b.length) / b.length : a.length ? 1 : 0;
  const dRet = retNow !== null && retBefore !== null ? retNow - retBefore : 0;
  const direction: Direction = vol <= -0.25 || dRet <= -5 ? 'baja' : vol >= 0.2 || dRet >= 5 ? 'sube' : 'estable';
  return { now: a.length, before: b.length, retNow, retBefore, direction };
}

/** Qué dominio medio deberías llevar según los días que faltan: 40 % a 4 semanas, 85 % el día del examen. */
export function expectedScore(daysLeft: number): number {
  return Math.round(85 - (Math.min(Math.max(daysLeft, 0), 28) / 28) * 45);
}

export interface Verdict {
  light: Light;
  score: number | null;
  expected: number;
  /** Frase corta: «Vas bien», «Vas justo»… */
  title: string;
}

export function verdict(topics: readonly TopicProgress[], daysLeft: number): Verdict {
  const scored = topics.filter((t) => t.score !== null);
  const expected = expectedScore(daysLeft);
  if (!scored.length) return { light: 'sin-datos', score: null, expected, title: 'Aún no hay datos' };
  const score = Math.round(scored.reduce((a, t) => a + (t.score as number), 0) / scored.length);
  const gap = score - expected;
  const light: Light = gap >= -5 ? 'verde' : gap >= -20 ? 'amarillo' : 'rojo';
  return { light, score, expected, title: light === 'verde' ? 'Vas bien' : light === 'amarillo' ? 'Vas justo' : 'Vas atrasado' };
}

export interface Adjustment { text: string; why: string }
export interface Adaptation {
  /** Multiplica las tarjetas nuevas al día (1 = sin cambio). */
  newFactor: number;
  /** Temas flojos: salen primero en los días de tema y en las nuevas. */
  weak: Set<string>;
  notes: Adjustment[];
}

/**
 * Cómo se adapta el plan a ti. Cada cambio lleva su porqué, para que lo veas y puedas discutirlo.
 * `target` = retención que pide tu nivel (0–1).
 */
export function adapt(topics: readonly TopicProgress[], tr: Trend, o: { target: number; newLeft: number; daysLeft: number; lastGrade: number | null }): Adaptation {
  const notes: Adjustment[] = [];
  let newFactor = 1;
  const weak = new Set(topics.filter((t) => t.score !== null && t.score < 50).map((t) => t.id));
  if (weak.size) {
    const names = topics.filter((t) => weak.has(t.id)).map((t) => `${t.title} (${t.score} %)`);
    notes.push({ text: `Primero: ${names.join(', ')}`, why: 'Su dominio está por debajo del 50 %: toca antes en los días de tema y en las nuevas.' });
  }
  if (tr.retNow !== null && tr.retNow < Math.round(o.target * 100) - 5) {
    newFactor = 0.75;
    notes.push({ text: 'Menos tarjetas nuevas al día (−25 %)', why: `Esta semana recuerdas ${tr.retNow} % y tu nivel pide ${Math.round(o.target * 100)} %. Primero se afianza lo aprendido${o.newLeft && o.daysLeft <= 7 ? ' (si no da tiempo, manda el reparto hasta el examen)' : ''}.` });
  }
  if (tr.direction === 'baja') {
    notes.push({ text: 'Tu estudio baja', why: `Respuestas: ${tr.now} esta semana frente a ${tr.before} la anterior${tr.retNow !== null && tr.retBefore !== null ? `; retención ${tr.retNow} % frente a ${tr.retBefore} %` : ''}. Un bloque corto cada día vale más que uno largo.` });
  } else if (tr.direction === 'sube') {
    notes.push({ text: 'Tu estudio sube', why: `Respuestas: ${tr.now} esta semana frente a ${tr.before}. El plan no cambia: sigue así.` });
  }
  if (o.lastGrade !== null && o.lastGrade < 6.5) {
    notes.push({ text: 'Dos días de fallos tras el simulacro', why: `Tu última nota fue ${String(o.lastGrade).replace('.', ',')}, por debajo de 6,5.` });
  }
  return { newFactor, weak, notes };
}
