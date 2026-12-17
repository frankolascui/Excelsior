// El plan hasta el examen: lógica pura (fechas y números), se prueba en plan.test.ts.
import { daysUntil } from './logic';
import { LEVELS, schedulerFor, toCard } from './srs';
import type { CardRow, ExamDate, Level } from './types';

/** Solo se tienen en cuenta los exámenes de las próximas 5 semanas. */
export const HORIZON_DAYS = 35;
/**
 * La última semana antes del examen se adelantan las tarjetas que olvidarías ese día, repartidas:
 * cada día una parte (las que más olvidarías primero), en vez de todas en los 3 últimos días.
 */
export const FINAL_DAYS = 7;
/** Tope de nuevas al día aunque el examen esté muy cerca (más es empollar, no aprender). */
export const MAX_NEW_PER_DAY = 80;

/** Exámenes de hoy en adelante, el más cercano primero. */
export function upcoming<T extends Pick<ExamDate, 'date'>>(exams: readonly T[], today = new Date()): (T & { daysLeft: number })[] {
  return exams
    .map((e) => ({ ...e, daysLeft: daysUntil(e.date, today) ?? -1 }))
    .filter((e) => e.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Temas de un examen: los marcados o, si no marcaste ninguno, todos los de la asignatura. */
export function examTopics(e: Pick<ExamDate, 'subject_id' | 'topic_ids'>, topicsOfSubject: (subjectId: string) => string[]): string[] {
  return e.topic_ids.length ? e.topic_ids : topicsOfSubject(e.subject_id);
}

/** Días que faltan para el examen más cercano de cada tema (solo los que están dentro del horizonte). */
export function topicPriority(exams: readonly ExamDate[], topicsOfSubject: (s: string) => string[], today = new Date()): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of upcoming(exams, today)) {
    if (e.daysLeft > HORIZON_DAYS) continue;
    for (const t of examTopics(e, topicsOfSubject)) if (!out.has(t)) out.set(t, e.daysLeft);
  }
  return out;
}

/**
 * Nuevas al día para haber visto todas las de los temas del examen el día ANTES del examen.
 * Ej.: 60 nuevas y faltan 6 días → 10 al día (hoy + 5 días; el día del examen no se aprende nada nuevo).
 */
export function pacedNewPerDay(newLeft: number, daysLeft: number): number {
  if (newLeft <= 0 || daysLeft <= 0) return 0;
  return Math.min(MAX_NEW_PER_DAY, Math.ceil(newLeft / daysLeft));
}

/** A partir de D-2 no se empieza nada nuevo (la víspera solo se repasa). */
export const LAST_NEW_DAY = 2;

/**
 * Tarjetas nuevas que toca empezar HOY en un examen: el límite de tu nivel (por `newFactor`) o, si no da tiempo,
 * las que hagan falta para verlas todas antes de D-2. El plan y la cola de repaso usan esta misma cuenta.
 */
export function newQuota(o: { levelPerDay: number; newFactor?: number; newLeft: number; daysLeft: number }): number {
  if (o.daysLeft <= LAST_NEW_DAY) return 0;
  return Math.max(Math.ceil(o.levelPerDay * (o.newFactor ?? 1)), pacedNewPerDay(o.newLeft, o.daysLeft - LAST_NEW_DAY));
}

/**
 * Lo que el plan de cada examen calculó hoy: temas dominados (sus nuevas esperan a después del examen) y zona
 * (cuántos simulacros). Se guarda para que la cola de repaso y las misiones de simulacro hagan lo mismo sin volver a
 * calcular el dominio. Solo vale para hoy; sin dato, el método de siempre.
 */
const PLAN_STATE_KEY = 'excelsior:acad-plan-state';
type PlanState = { day: string; byExam: Record<string, { dominated: string[]; zone: ExamZone }> };
const todayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
function readPlanState(now: Date): PlanState['byExam'] {
  try {
    const raw = JSON.parse(localStorage.getItem(PLAN_STATE_KEY) ?? 'null') as PlanState | null;
    return raw && raw.day === todayKey(now) ? raw.byExam : {};
  } catch { return {}; }
}
export function savePlanState(examId: string, st: { dominated: readonly string[]; zone: ExamZone }, now = new Date()) {
  try {
    const byExam = readPlanState(now);
    byExam[examId] = { dominated: [...st.dominated], zone: st.zone };
    localStorage.setItem(PLAN_STATE_KEY, JSON.stringify({ day: todayKey(now), byExam }));
  } catch { /* sin almacenamiento */ }
}
export function loadDominated(now = new Date()): Set<string> {
  return new Set(Object.values(readPlanState(now)).flatMap((x) => x.dominated));
}
export function loadExamZone(examId: string, now = new Date()): ExamZone {
  return readPlanState(now)[examId]?.zone ?? 'rojo';
}

/** Simulacros que cuentan para un examen: de su asignatura y sus temas, y creados después del examen anterior (o, si no hay, en los 35 días previos). */
export function simsForExam<T extends { subject_id: string; topic_ids: string[]; created_at: string }>(
  sims: readonly T[], exam: Pick<ExamDate, 'id' | 'subject_id' | 'date' | 'topic_ids'>, exams: readonly Pick<ExamDate, 'id' | 'subject_id' | 'date'>[],
): T[] {
  const overlaps = (a: string[], b: string[]) => !a.length || !b.length || a.some((t) => b.includes(t));
  const prev = exams.filter((e) => e.subject_id === exam.subject_id && e.id !== exam.id && e.date < exam.date).map((e) => e.date).sort().pop();
  let lower: string;
  if (prev) lower = `${prev}T23:59:59`;
  else {
    const [y, m, d] = exam.date.split('-').map(Number);
    const at = new Date(y, m - 1, d - HORIZON_DAYS);
    lower = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  }
  return sims.filter((x) => x.subject_id === exam.subject_id && overlaps(exam.topic_ids, x.topic_ids) && x.created_at > lower);
}

/** El día del examen quieres recordar al menos un 90 %, aunque tu nivel sea «Mínimo» (80 %). */
export const EXAM_DAY_TARGET = 0.9;

/**
 * «Repaso final»: tarjetas de los temas del examen que aún no tocan, pero que según FSRS
 * recordarías el día del examen con menos probabilidad que el objetivo (el mayor entre tu nivel y 90 %).
 * Se adelantan, las de menor probabilidad primero. FSRS no se toca: solo se adelanta la fecha de repaso.
 * Con `daysLeft` se reparte: hoy toca la parte que corresponde a los días que quedan (la víspera, todas).
 */
export function finalReview(cards: readonly CardRow[], examDate: string, now: Date, level: Level, daysLeft = 0, includeToday = false): CardRow[] {
  const [y, m, d] = examDate.split('-').map(Number);
  const at = new Date(y, m - 1, d, 9); // a las 9 de la mañana del día del examen
  const target = Math.max(LEVELS[level].retention, EXAM_DAY_TARGET);
  const s = schedulerFor(level);
  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return cards
    // Lo que ya repasaste hoy no vuelve hoy: si no, puntuabas «2 días» y la tarjeta salía otra vez al reabrir el repaso.
    .filter((c) => c.state !== 0 && new Date(c.due) > now && (includeToday || !(c.last_review && new Date(c.last_review) >= today0)))
    .map((c) => ({ c, r: s.get_retrievability(toCard(c), at, false) }))
    .filter((x) => x.r < target)
    .sort((a, b) => a.r - b.r)
    .filter((_, i, all) => i < Math.ceil(all.length / Math.max(1, daysLeft)))
    .map((x) => x.c);
}

export interface KeyValue { get(key: string): string | null; set(key: string, value: string): void }

/**
 * El repaso final de HOY, con la cuota fija: la lista del día se calcula una sola vez (al abrir el repaso por primera vez)
 * y se guarda por examen y día. Después solo se quitan las ya repasadas: abrir el repaso otra vez no trae tandas nuevas.
 */
export function finalToday(cards: readonly CardRow[], exam: Pick<ExamDate, 'id' | 'date'>, now: Date, level: Level, daysLeft: number, store: KeyValue): CardRow[] {
  const key = `excelsior:final:${exam.id}:${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  let ids: Set<string> | null = null;
  try { const raw = store.get(key); if (raw) ids = new Set(JSON.parse(raw) as string[]); } catch { ids = null; }
  if (!ids) {
    ids = new Set(finalReview(cards, exam.date, now, level, daysLeft, true).map((c) => c.id));
    try { store.set(key, JSON.stringify([...ids])); } catch { /* sin almacenamiento: se recalcula */ }
  }
  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return cards.filter((c) => ids!.has(c.id) && c.state !== 0 && new Date(c.due) > now && !(c.last_review && new Date(c.last_review) >= today0));
}

// ---------- Plan día a día (método de los 3 simulacros) ----------

export type PlanItemKind = 'nuevas' | 'repaso' | 'tema' | 'ejercicios' | 'ultimo' | 'simulacro' | 'fallos' | 'examen' | 'descanso';

/**
 * Nivel de un tema según lo lejos que está de TU objetivo (Mínimo 80 %, Equilibrado 90 %, Al detalle 95 %):
 * - Dominado: ya llegas al objetivo → solo repasos para no olvidar.
 * - Mantener: te faltan ≤10 puntos · Reforzar: 11–25 · A fondo: más de 25 o sin datos.
 */
export type TopicLevel = 'dominado' | 'mantener' | 'reforzar' | 'a-fondo';
export const LEVEL_LABEL: Record<TopicLevel, string> = { dominado: 'Dominado', mantener: 'Mantener', reforzar: 'Reforzar', 'a-fondo': 'A fondo' };
/** Objetivo de dominio (0–100) de cada nivel de estudio: la retención que pide ese nivel. */
export const targetOf = (level: Level) => Math.round(LEVELS[level].retention * 100);
/**
 * Margen de seguridad (puntos): un tema cuenta como dominado al pasar tu objetivo + 5 (sin pasar de 100).
 * El dominio es una estimación con ruido: así, siguiendo el plan, llegas al examen con poco riesgo de quedarte corto.
 */
export const SAFETY_MARGIN = 5;
export const goalOf = (target: number) => Math.min(100, target + SAFETY_MARGIN);
export const levelOfScore = (score: number | null | undefined, target = 90): TopicLevel => {
  if (score === null || score === undefined) return 'a-fondo';
  const gap = goalOf(target) - score;
  return gap <= 0 ? 'dominado' : gap <= 10 ? 'mantener' : gap <= 25 ? 'reforzar' : 'a-fondo';
};
/**
 * Zona del examen: verde si TODOS los temas llegan al objetivo; amarilla si de media falta ≤20 puntos; si no, roja.
 * Decide cuántos simulacros lleva el plan.
 */
export type ExamZone = 'verde' | 'amarillo' | 'rojo';
export function examZone(scores: readonly (number | null)[], target: number): ExamZone {
  if (!scores.length) return 'rojo';
  const gaps = scores.map((x) => Math.max(0, goalOf(target) - (x ?? 0)));
  if (gaps.every((g) => g === 0)) return 'verde';
  return gaps.reduce((a, b) => a + b, 0) / gaps.length <= 20 ? 'amarillo' : 'rojo';
}
/** Minutos como máximo de actividades extra (sin tarjetas) en un día. */
export const EXTRA_MIN_PER_DAY = 40;

export interface PlanItem {
  kind: PlanItemKind;
  /** Lo que lee el alumno. */
  text: string;
  /** Para abrir el repaso de ese tema. */
  topicId?: string;
  /** Simulacro ya importado. */
  examId?: string;
  /** Número del simulacro del método (1–3), en simulacros y fallos. */
  sim?: number;
  minutes?: number;
  done?: boolean;
  /** Nivel del tema y el porqué de la actividad (una línea). */
  level?: TopicLevel;
  why?: string;
}

export interface PlanDay { date: Date; daysLeft: number; items: PlanItem[]; minutes: number }

export interface PlanSim { id: string; title: string; grade: number | null; finishedAt: string | null }

export interface PlanInput {
  daysLeft: number;
  today: Date;
  /** Temas del examen, en orden. */
  topics: { id: string; title: string }[];
  /** Tarjetas sin empezar de cada tema. */
  newByTopic: Map<string, number>;
  /** Nuevas al día según tu nivel. */
  levelPerDay: number;
  /** Tarjetas que tocan cada día (hoy = 0), ya con la parte del repaso final. */
  dueByDay: number[];
  /** Segundos por tarjeta (10 si no hay datos). */
  secPerCard: number;
  /** Simulacros de la asignatura con temas del examen, del más antiguo al más nuevo. */
  sims: PlanSim[];
  /** Adaptación a ti (study/progress.ts): multiplica las nuevas al día y pone primero los temas flojos. */
  newFactor?: number;
  weak?: ReadonlySet<string>;
  /** Nuevas que ya empezaste hoy en los temas del examen: se descuentan de la cuota de hoy. */
  newDoneToday?: number;
  /** Dominio (0–100) de cada tema, o null si no hay datos. Con él, el plan reparte las actividades por nivel. */
  scores?: ReadonlyMap<string, number | null>;
  /** Tu objetivo de dominio (0–100) según tu nivel de estudio (targetOf). Por defecto, 90. */
  target?: number;
  /** Minutos de este examen cada día (por días que faltan), según tus minutos y el periodo de exámenes. Sin él, sin límite. */
  dayMin?: (daysLeft: number) => number;
}

export interface Plan {
  days: PlanDay[];
  /** «Plan comprimido: faltan N días» (menos de 10). */
  note?: string;
  /** No da tiempo a ver todas las nuevas. */
  warn?: string;
  /** Zona del examen (decide los simulacros). */
  zone: ExamZone;
}

/** Por debajo de esta nota, dos días de fallos en vez de uno. */
export const LOW_GRADE = 6.5;
const FALLOS_MIN = 25;

/**
 * Qué día (días que faltan) va cada simulacro, según lo que queda y la zona del examen:
 * - Roja (lejos del objetivo): el método de los 3 simulacros. ≥10 → D-10, D-4, D-1 · 6–9 → hoy, D-3, D-1 · 4–5 → hoy, D-2 · 1–3 → hoy.
 * - Amarilla (cerca): dos si hay tiempo (D-7 y D-3), uno si no (D-3 o hoy).
 * - Verde (objetivo cumplido): ninguno, solo repasos.
 */
export function simDays(daysLeft: number, zone: ExamZone = 'rojo'): number[] {
  if (daysLeft < 1 || zone === 'verde') return [];
  if (zone === 'amarillo') {
    if (daysLeft >= 8) return [7, 3];
    if (daysLeft >= 3) return [3];
    return [daysLeft];
  }
  if (daysLeft >= 10) return [10, 4, 1];
  if (daysLeft >= 6) return [daysLeft, 3, 1];
  if (daysLeft >= 4) return [daysLeft, 2];
  return [daysLeft];
}

type Extra = { topicId: string; kind: 'tema' | 'ejercicios' | 'ultimo'; text: string; minutes: number; level: TopicLevel; why: string };

/**
 * Actividades por tema (sin tarjetas: las tarjetas siguen SOLO las fechas FSRS). Base científica, en resumen:
 * - Repetición espaciada (Cepeda et al., 2008): para recordar el día del examen, los repasos rinden más separados
 *   por una fracción del tiempo que falta (aquí, un tercio, con un mínimo de una semana), con el último cerca del examen.
 * - Recuperación sucesiva (Rawson y Dunlosky): lo flojo se trabaja con varias sesiones cortas de recordar sin mirar,
 *   en días distintos, no todo seguido.
 * Reglas:
 * - Dominado (llegas a tu objetivo): solo repasos de mantenimiento. Último repaso en D-2; si falta más de una semana,
 *   otros antes, cada max(7, días/3) días.
 * - Por debajo del objetivo: sesiones = puntos que faltan / 5 (cada sesión de recuerdo activo ≈ 5 puntos; es una
 *   estimación, no una ley). Se reparten por igual entre hoy y D-3 sin dos días seguidos del mismo tema: cuantos más
 *   puntos faltan y menos días quedan, más seguidas. Rotan esquema sin mirar, Compruébalo y ejercicios. Más el último repaso.
 * Tope de minutos por día.
 */
export function extraActivities(p: Pick<PlanInput, 'daysLeft' | 'topics' | 'scores' | 'target' | 'dayMin'>, blocked: ReadonlySet<number>): Map<number, Extra[]> {
  const cap = (r: number) => Math.min(EXTRA_MIN_PER_DAY, p.dayMin ? p.dayMin(r) : Infinity);
  const { daysLeft, topics } = p;
  const target = p.target ?? 90;
  const out = new Map<number, Extra[]>(); // días que faltan → actividades
  const used = new Map<number, number>(); // minutos por día
  const taken = new Map<string, number[]>(); // días en que ya hay una actividad de cada tema
  const name = (id: string) => topics.find((t) => t.id === id)?.title || id;
  const push = (e: Extra, r: number) => {
    (out.get(r) ?? out.set(r, []).get(r)!).push(e);
    used.set(r, (used.get(r) ?? 0) + e.minutes);
    taken.set(e.topicId, [...(taken.get(e.topicId) ?? []), r]);
  };
  // Días en que cabe una actividad: no el examen, no la víspera, no los de simulacro.
  const free = (r: number) => r > 1 && r <= daysLeft && !blocked.has(r);
  const place = (e: Extra, want: number) => {
    // El día que toca o, si no cabe, el más cercano. Nunca pegado a otra actividad del mismo tema.
    for (const r of [want, want - 1, want + 1, want - 2, want + 2]) {
      if (!free(r)) continue;
      if ((taken.get(e.topicId) ?? []).some((d) => Math.abs(d - r) < 2)) continue;
      if ((used.get(r) ?? 0) + e.minutes > cap(r)) continue;
      push(e, r);
      return true;
    }
    return false;
  };
  const lastDay = () => (daysLeft >= 2 ? [2, 3, 4, 5].find((x) => x <= daysLeft && !blocked.has(x)) ?? daysLeft : daysLeft);
  topics.forEach((t) => {
    const score = p.scores?.get(t.id) ?? null;
    const level = levelOfScore(score, target);
    const tag = score === null ? 'sin datos' : `${score} % de ${goalOf(target)} %`;
    const last = lastDay();
    if (daysLeft >= 1) push({ topicId: t.id, kind: 'ultimo', text: `Último repaso de ${name(t.id)}: esquema sin mirar (3 min) y solo lo marcado con ★`, minutes: 10, level,
      why: level === 'dominado' ? `Dominado (${tag}): solo repasos para no olvidarlo` : `${LEVEL_LABEL[level]} (${tag}): último repaso` }, last);
    if (level === 'dominado') {
      // Mantenimiento: hacia atrás desde el último repaso, cada max(7, días/3) días.
      const gap = Math.max(7, Math.round(daysLeft / 3));
      for (let r = last + gap; r <= daysLeft; r += gap) {
        place({ topicId: t.id, kind: 'ultimo', text: `Repaso de ${name(t.id)} para no olvidarlo: esquema sin mirar (3 min) y lo marcado con ★`, minutes: 10, level, why: `Dominado (${tag}): un repaso cada ${gap} días` }, r);
      }
      return;
    }
    const missing = goalOf(target) - (score ?? 0);
    const want = Math.max(1, Math.ceil(missing / 5));
    const first = daysLeft, end = Math.min(3, daysLeft); // de hoy a D-3
    const span = first - end;
    const n = Math.min(want, Math.floor(span / 2) + 1);
    const step = n > 1 ? Math.max(2, Math.floor(span / (n - 1))) : 0;
    for (let k = 0; k < n; k++) {
      const r = first - k * step;
      if (r < end) break;
      const c = k % 3;
      const e: Extra = c === 0 ? { topicId: t.id, kind: 'tema', text: `${name(t.id)}: esquema sin mirar (3 min)`, minutes: 5, level, why: '' }
        : c === 1 ? { topicId: t.id, kind: 'tema', text: `${name(t.id)}: Compruébalo de la hoja, sin mirar`, minutes: 10, level, why: '' }
        : { topicId: t.id, kind: 'ejercicios', text: `${name(t.id)}: haz sus ejercicios`, minutes: 15, level, why: '' };
      e.why = `${LEVEL_LABEL[level]} (${tag}): ${n} ${n === 1 ? 'sesión' : 'sesiones'}${step ? `, cada ${step} días` : ''}`;
      place(e, r);
    }
  });
  return out;
}

export function buildPlan(p: PlanInput): Plan {
  const { daysLeft, today, topics, secPerCard } = p;
  const target = p.target ?? 90;
  // Zona del examen (verde, amarilla o roja): decide cuántos simulacros. Sin dominio por tema, el método de siempre.
  const zone: ExamZone = p.scores ? examZone(topics.map((t) => p.scores!.get(t.id) ?? null), target) : 'rojo';
  const when = simDays(daysLeft, zone);
  const nSims = when.length;
  const lastNewDay = LAST_NEW_DAY; // a partir de D-2, nada nuevo
  // Un tema dominado solo lleva su último repaso: sus nuevas esperan a después del examen.
  const dominated = new Set(p.scores ? topics.filter((t) => levelOfScore(p.scores!.get(t.id), target) === 'dominado').map((t) => t.id) : []);
  const newLeft = topics.reduce((a, t) => a + (dominated.has(t.id) ? 0 : p.newByTopic.get(t.id) ?? 0), 0);
  const per = newQuota({ levelPerDay: p.levelPerDay, newFactor: p.newFactor, newLeft, daysLeft });
  const doneToday = Math.max(0, p.newDoneToday ?? 0);
  const weak = p.weak ?? new Set<string>();
  const byWeak = <T extends { id: string }>(l: readonly T[]) => [...l].sort((a, b) => Number(weak.has(b.id)) - Number(weak.has(a.id)));
  const left = new Map(topics.map((t) => [t.id, dominated.has(t.id) ? 0 : p.newByTopic.get(t.id) ?? 0]));
  const name = new Map(topics.map((t, i) => [t.id, t.title || `Tema ${i + 1}`]));

  // Días de fallos: el siguiente a cada simulacro (dos si la nota fue baja); si el siguiente es el examen, el mismo día.
  const fallos = new Map<number, number>(); // días que faltan → número de simulacro
  // Con 2–5 días no hay tercer simulacro: los fallos del último se hacen la víspera.
  const eve = daysLeft >= 2 && nSims < 3 && !when.includes(1);
  when.forEach((rest, k) => {
    const grade = p.sims[k]?.grade ?? null;
    const n = grade !== null && grade < LOW_GRADE ? 2 : 1;
    const first = eve && k === nSims - 1 ? 1 : rest - 1;
    for (let j = 0; j < n; j++) {
      const r = first - j;
      if (r >= 1 && r < rest && !when.includes(r) && !fallos.has(r)) fallos.set(r, k + 1);
    }
  });

  let topicTurn = 0;
  // Con dominio por tema, las actividades se reparten por nivel; sin él, el reparto por turnos de siempre.
  const extras = p.scores ? extraActivities({ daysLeft, topics, scores: p.scores, target, dayMin: p.dayMin }, new Set(when)) : null;
  const days: PlanDay[] = [];
  for (let i = 0; i <= daysLeft; i++) {
    const rest = daysLeft - i;
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const items: PlanItem[] = [];
    if (rest === 0) {
      items.push({ kind: 'examen', text: 'Examen. Solo 10 min de tus errores al despertar', minutes: 10 });
      days.push({ date, daysLeft: rest, items, minutes: 10 });
      continue;
    }
    const k = when.indexOf(rest);
    if (k >= 0) {
      const sim = p.sims[k];
      const short = k === 2 || daysLeft === 1 || (zone === 'amarillo' && k === when.length - 1 && when.length > 1);
      const kind = zone === 'amarillo'
        ? (k === 0 && when.length > 1 ? 'completo' : 'corto, formato real')
        : k === 0 ? (daysLeft >= 10 ? 'diagnóstico, completo' : 'en frío, completo') : k === 1 ? 'completo, otra formulación' : 'corto, formato real';
      const label = `Simulacro ${k + 1}`;
      const done = !!sim?.finishedAt;
      const text = sim
        ? `${label} (${short && daysLeft === 1 ? 'corto' : kind})${sim.grade !== null ? ` · ${String(sim.grade).replace('.', ',')}` : done ? ' · hecho' : ''}`
        : `${label} (${short && daysLeft === 1 ? 'corto' : kind}) · pídelo a Claude e impórtalo`;
      items.push({ kind: 'simulacro', text, sim: k + 1, examId: sim?.id, minutes: short ? 30 : 60, done });
      if (rest === 1) items.push({ kind: 'fallos', text: `Rehaz sus fallos`, sim: k + 1, minutes: 15 });
    }
    const f = fallos.get(rest);
    if (f) items.push({ kind: 'fallos', text: `Rehaz los fallos del Simulacro ${f}`, sim: f, minutes: FALLOS_MIN });
    // Nuevas, por temas en orden, hasta D-3.
    if (rest > lastNewDay) {
      let room = i === 0 ? Math.max(0, per - doneToday) : per;
      if (p.dayMin) {
        // Solo las nuevas que caben en tus minutos de ese día, tras simulacros, actividades y repasos.
        const busyMin = items.reduce((a, x) => a + (x.kind === 'simulacro' ? 0 : x.minutes ?? 0), 0) // el simulacro va aparte
          + (extras?.get(rest) ?? []).reduce((a, e) => a + e.minutes, 0)
          + ((p.dueByDay[i] ?? 0) * secPerCard) / 60;
        const free = p.dayMin(rest) - busyMin;
        room = Math.min(room, free > 0 ? Math.floor((free * 60) / (secPerCard * 3)) : 0);
      }
      if (i === 0 && doneToday > 0 && room === 0) items.push({ kind: 'nuevas', text: `Nuevas de hoy: ${doneToday} hechas`, done: true, minutes: 0 });
      for (const t of byWeak(topics)) {
        const n = Math.min(room, left.get(t.id) ?? 0);
        if (n <= 0) continue;
        left.set(t.id, (left.get(t.id) ?? 0) - n);
        room -= n;
        items.push({ kind: 'nuevas', text: `${name.get(t.id)}: ${n} ${n === 1 ? 'nueva' : 'nuevas'}`, topicId: t.id, minutes: Math.ceil((n * secPerCard * 3) / 60) });
        if (room <= 0) break;
      }
    }
    if (extras) {
      for (const e of extras.get(rest) ?? []) items.push({ kind: e.kind, text: e.text, topicId: e.topicId, minutes: e.minutes, level: e.level, why: e.why });
    } else {
    // Tema del día, por turnos, los días sin simulacro (primero los que aún tienen nuevas).
      if (k < 0 && topics.length > 0 && rest > 1) {
        const order = byWeak(topics).sort((a, b) => Number(weak.has(b.id)) - Number(weak.has(a.id)) || Number((left.get(b.id) ?? 0) > 0) - Number((left.get(a.id) ?? 0) > 0));
        const t = order[topicTurn % order.length];
        topicTurn++;
        items.push({ kind: 'tema', text: `${name.get(t.id)}: esquema sin mirar (3 min) y repasa solo sus tarjetas`, topicId: t.id, minutes: 3 });
      }
    }
    const cards = Math.max(0, Math.round(p.dueByDay[i] ?? 0));
    if (cards > 0) {
      const mins = Math.max(1, Math.round((cards * secPerCard) / 60));
      items.push({ kind: 'repaso', text: `${i === 0 ? 'hasta ' : '~'}${cards} ${cards === 1 ? 'tarjeta' : 'tarjetas'} de repaso · ${mins} min`, minutes: mins });
    } else if (i === 0) {
      items.push({ kind: 'repaso', text: 'Repasos de hoy', done: true, minutes: 0 });
    }
    if (rest === 1) items.push({ kind: 'descanso', text: 'Nada nuevo. Duerme 8 h' });
    days.push({ date, daysLeft: rest, items, minutes: items.reduce((a, x) => a + (x.minutes ?? 0), 0) });
  }
  const leftOver = [...left.values()].reduce((a, b) => a + b, 0);
  return {
    days,
    zone,
    note: daysLeft > 0 && daysLeft < 10 ? `Plan comprimido: faltan ${daysLeft} ${daysLeft === 1 ? 'día' : 'días'}` : undefined,
    warn: leftOver > 0 ? 'No te da tiempo a ver todas las tarjetas nuevas: prioriza los simulacros' : undefined,
  };
}

/** Día (YYYY-MM-DD) que el plan da al simulacro número `n` (1–3) de un examen, o undefined si no lleva. */
export function simDay(examDate: string, n: number, today = new Date(), zone: ExamZone = 'rojo'): string | undefined {
  const left = daysUntil(examDate, today);
  if (left === null || left < 0) return undefined;
  const rest = simDays(left, zone)[n - 1];
  if (rest === undefined) return undefined;
  const [y, m, d] = examDate.split('-').map(Number);
  const at = new Date(y, m - 1, d - rest, 12);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

/**
 * Días de repaso (días que faltan) de cada tema dominado: los de mantenimiento y el último. Las tarjetas de esos temas
 * se agrupan en esos días (Nicolas, 2026-12-07): con el tema dominado, FSRS no te pide una tarjeta suelta cada día.
 */
export function reviewDaysOf(p: Pick<PlanInput, 'daysLeft' | 'topics' | 'scores' | 'target' | 'dayMin'>, zone: ExamZone): Map<string, number[]> {
  const out = new Map<string, number[]>();
  if (!p.scores) return out;
  const target = p.target ?? 90;
  const held = new Set(p.topics.filter((t) => levelOfScore(p.scores!.get(t.id), target) === 'dominado').map((t) => t.id));
  if (!held.size) return out;
  for (const [r, list] of extraActivities(p, new Set(simDays(p.daysLeft, zone)))) {
    for (const e of list) if (held.has(e.topicId)) out.set(e.topicId, [...(out.get(e.topicId) ?? []), r]);
  }
  for (const [t, rs] of out) out.set(t, [...new Set(rs)].sort((a, b) => b - a)); // de hoy hacia el examen
  return out;
}

/**
 * Día (índice desde hoy) en que se repasa una tarjeta de tema agrupado que vence el día `due`: el último día de repaso
 * que no pasa de su fecha (se adelanta un poco) o, si vence antes del primero, el primero (espera unos días).
 */
export function heldBucket(due: number, reviews: readonly number[]): number {
  const sorted = [...reviews].sort((a, b) => a - b);
  let at = sorted[0];
  for (const r of sorted) if (r <= due) at = r;
  return at;
}

/** Días de repaso guardados por examen (fechas YYYY-MM-DD) para que Repaso agrupe igual que el plan. */
const HOLD_KEY = 'excelsior:acad-hold';
type HoldStore = Record<string, { until: string; topics: Record<string, string[]> }>;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function readHold(): HoldStore {
  try { return (JSON.parse(localStorage.getItem(HOLD_KEY) ?? 'null') as HoldStore | null) ?? {}; } catch { return {}; }
}
export function saveHold(examId: string, examDate: string, days: ReadonlyMap<string, readonly number[]>) {
  try {
    const all = readHold();
    const [y, m, d] = examDate.split('-').map(Number);
    const topics: Record<string, string[]> = {};
    for (const [t, rs] of days) topics[t] = rs.map((r) => ymd(new Date(y, m - 1, d - r)));
    if (Object.keys(topics).length) all[examId] = { until: examDate, topics };
    else delete all[examId];
    localStorage.setItem(HOLD_KEY, JSON.stringify(all));
  } catch { /* sin almacenamiento: Repaso como siempre */ }
}
export function forgetHold(examId: string) {
  try { const all = readHold(); delete all[examId]; localStorage.setItem(HOLD_KEY, JSON.stringify(all)); } catch { /* nada */ }
}

/**
 * Qué hacer hoy con las tarjetas de un tema agrupado: `null` si el tema no está agrupado; si no, `until` = hasta qué
 * momento entran sus tarjetas hoy (las que vencen antes del siguiente día de repaso, o del examen) o `null` si hoy
 * no es su día y esperan.
 */
export function holdFor(topicId: string, now = new Date(), store: HoldStore = readHold()): { until: Date | null } | null {
  const today = ymd(now);
  let found = false;
  let until: Date | null = null;
  for (const ex of Object.values(store)) {
    if (ex.until < today) continue;
    const dates = ex.topics[topicId];
    if (!dates) continue;
    found = true;
    if (!dates.includes(today)) continue;
    const next = [...dates].sort().find((x) => x > today) ?? ex.until;
    const [y, m, d] = next.split('-').map(Number);
    // Hasta el principio del siguiente día de repaso; el último incluye el día del examen.
    const end = next === ex.until ? new Date(y, m - 1, d + 1) : new Date(y, m - 1, d);
    if (!until || end > until) until = end;
  }
  return found ? { until } : null;
}

/**
 * Tareas del plan (sin tarjetas) de cada día, guardadas al calcular el plan de un examen. «Hoy» las suma a sus
 * minutos aunque hoy no hayas abierto ese plan (vale lo último calculado, hasta el examen).
 */
const DAYPLAN_KEY = 'excelsior:acad-dayplan';
export type DayTask = { subjectName?: string; color?: string; subjectId: string; examTitle: string; kind: PlanItemKind; text: string; minutes: number; topicId?: string; examId?: string; key?: string; planExamId?: string };
/** Aviso de «el plan guardado ha cambiado»: las misiones de Academy se rehacen (Nicolas, 2026-12-11). */
export const DAYPLAN_CHANGED = 'academy:dayplan-changed';
/** Clave estable de una tarea del plan: examen + día + tipo + tema (+ texto corto). Sirve de id de su misión. */
export function planTaskKey(examId: string, day: string, kind: string, topicId: string | undefined, text: string): string {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return `${examId}-${day}-${kind}-${topicId ?? 'x'}-${(h >>> 0).toString(36)}`;
}
export type DayPlanStore = Record<string, { until: string; days: Record<string, DayTask[]> }>;
const TASK_KINDS: ReadonlySet<PlanItemKind> = new Set(['tema', 'ejercicios', 'ultimo', 'simulacro', 'fallos']);
const ymdDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function readDayPlan(): DayPlanStore {
  try { return (JSON.parse(localStorage.getItem(DAYPLAN_KEY) ?? 'null') as DayPlanStore | null) ?? {}; } catch { return {}; }
}
export function saveDayPlan(exam: Pick<ExamDate, 'id' | 'date' | 'subject_id' | 'title'>, days: readonly PlanDay[]) {
  try {
    const all = readDayPlan();
    const out: Record<string, DayTask[]> = {};
    for (const d of days) {
      const tasks = d.items.filter((x) => TASK_KINDS.has(x.kind) && !x.done)
        .map((x) => ({ subjectId: exam.subject_id, examTitle: exam.title, kind: x.kind, text: x.text, minutes: x.minutes ?? 0, topicId: x.topicId, examId: x.examId, planExamId: exam.id, key: planTaskKey(exam.id, ymdDay(d.date), x.kind, x.topicId, x.text) }));
      if (tasks.length) out[ymdDay(d.date)] = tasks;
    }
    const before = JSON.stringify(all[exam.id] ?? null);
    all[exam.id] = { until: exam.date, days: out };
    if (JSON.stringify(all[exam.id]) === before) return;
    localStorage.setItem(DAYPLAN_KEY, JSON.stringify(all));
    try { window.dispatchEvent(new Event(DAYPLAN_CHANGED)); } catch { /* sin ventana */ }
  } catch { /* sin almacenamiento */ }
}
export function forgetDayPlan(examId: string) {
  try { const all = readDayPlan(); delete all[examId]; localStorage.setItem(DAYPLAN_KEY, JSON.stringify(all)); window.dispatchEvent(new Event(DAYPLAN_CHANGED)); } catch { /* nada */ }
}
/** Tareas del plan para hoy, de todos los exámenes que aún no han pasado. */
export function tasksToday(now = new Date(), store: DayPlanStore = readDayPlan(), live?: ReadonlySet<string>): DayTask[] {
  const k = ymdDay(now);
  return Object.entries(store).filter(([id, x]) => x.until >= k && (!live || live.has(id))).flatMap(([, x]) => x.days[k] ?? []);
}
