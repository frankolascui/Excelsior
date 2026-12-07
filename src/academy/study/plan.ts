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
 * Temas dominados (≥90 %) de los exámenes cercanos: sus tarjetas nuevas esperan a después del examen
 * (Nicolas, 2026-12-07: un tema dominado solo lleva su último repaso). El plan los calcula y los guarda aquí
 * para que la cola de repaso haga lo mismo sin volver a calcular el dominio. Solo vale para hoy.
 */
const DOMINATED_KEY = 'excelsior:acad-dominated';
const todayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export function saveDominated(examId: string, topicIds: readonly string[], now = new Date()) {
  try {
    const raw = JSON.parse(localStorage.getItem(DOMINATED_KEY) ?? 'null') as { day: string; byExam: Record<string, string[]> } | null;
    const byExam = raw && raw.day === todayKey(now) ? raw.byExam : {};
    byExam[examId] = [...topicIds];
    localStorage.setItem(DOMINATED_KEY, JSON.stringify({ day: todayKey(now), byExam }));
  } catch { /* sin almacenamiento */ }
}
export function loadDominated(now = new Date()): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(DOMINATED_KEY) ?? 'null') as { day: string; byExam: Record<string, string[]> } | null;
    if (!raw || raw.day !== todayKey(now)) return new Set();
    return new Set(Object.values(raw.byExam).flat());
  } catch { return new Set(); }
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

/** Nivel de un tema según su dominio (0–100): decide cuántas actividades extra lleva el plan. */
export type TopicLevel = 'dominado' | 'mantener' | 'reforzar' | 'a-fondo';
export const LEVEL_LABEL: Record<TopicLevel, string> = { dominado: 'Dominado', mantener: 'Mantener', reforzar: 'Reforzar', 'a-fondo': 'A fondo' };
export const levelOfScore = (score: number | null | undefined): TopicLevel =>
  score === null || score === undefined ? 'a-fondo' : score >= 90 ? 'dominado' : score >= 70 ? 'mantener' : score >= 50 ? 'reforzar' : 'a-fondo';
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
}

export interface Plan {
  days: PlanDay[];
  /** «Plan comprimido: faltan N días» (menos de 10). */
  note?: string;
  /** No da tiempo a ver todas las nuevas. */
  warn?: string;
}

/** Por debajo de esta nota, dos días de fallos en vez de uno. */
export const LOW_GRADE = 6.5;
const FALLOS_MIN = 25;

/**
 * Qué día (días que faltan) va cada simulacro según lo que queda:
 * ≥10 → D-10, D-4, D-1 · 6–9 → hoy, D-3, D-1 · 4–5 → hoy, D-2 · 2–3 → hoy · 1 → hoy, corto.
 */
export function simDays(daysLeft: number): number[] {
  if (daysLeft >= 10) return [10, 4, 1];
  if (daysLeft >= 6) return [daysLeft, 3, 1];
  if (daysLeft >= 4) return [daysLeft, 2];
  if (daysLeft >= 1) return [daysLeft];
  return [];
}


type Extra = { topicId: string; kind: 'tema' | 'ejercicios' | 'ultimo'; text: string; minutes: number; level: TopicLevel; why: string };

/**
 * Actividades extra por tema según su nivel (sin tarjetas: las tarjetas siguen SOLO las fechas FSRS).
 * - Dominado (≥90): ninguna, salvo un «último repaso» cerca del examen.
 * - Mantener (70–89): tema del día 1 vez por semana.
 * - Reforzar (50–69): tema del día cada 3–4 días y ejercicios 1 vez por semana.
 * - A fondo (<50 o sin datos): una actividad cada 2 días, rotando esquema sin mirar, Compruébalo y ejercicios.
 * Nunca el mismo tema dos días seguidos y con tope de minutos por día.
 */
export function extraActivities(p: Pick<PlanInput, 'daysLeft' | 'topics' | 'scores'>, blocked: ReadonlySet<number>): Map<number, Extra[]> {
  const { daysLeft, topics } = p;
  const out = new Map<number, Extra[]>(); // días que faltan → actividades
  const used = new Map<number, number>(); // minutos por día
  const taken = new Map<string, number[]>(); // días en que ya hay una actividad de cada tema
  const name = (id: string) => topics.find((t) => t.id === id)?.title || id;
  // Días en que cabe una actividad: no el examen, no la víspera, no los de simulacro.
  const free = new Set(Array.from({ length: Math.max(0, daysLeft - 1) }, (_, i) => daysLeft - i).filter((r) => r > 1 && !blocked.has(r)));
  const place = (e: Extra, want: number) => {
    // El día que toca o, si no cabe, uno antes o uno después. Nunca pegado a otra actividad del mismo tema.
    for (const r of [want, want - 1, want + 1]) {
      if (!free.has(r)) continue;
      if ((taken.get(e.topicId) ?? []).some((d) => Math.abs(d - r) < 2)) continue;
      if ((used.get(r) ?? 0) + e.minutes > EXTRA_MIN_PER_DAY) continue;
      (out.get(r) ?? out.set(r, []).get(r)!).push(e);
      used.set(r, (used.get(r) ?? 0) + e.minutes);
      taken.set(e.topicId, [...(taken.get(e.topicId) ?? []), r]);
      return;
    }
  };
  topics.forEach((t, ti) => {
    const score = p.scores?.get(t.id) ?? null;
    const level = levelOfScore(score);
    const tag = score === null ? 'sin datos' : `${score} %`;
    if (level === 'dominado') {
      // Último repaso: D-2 (o el día no bloqueado más cercano), u hoy si faltan menos de 2 días.
      const r = daysLeft >= 2 ? [2, 3, 4, 5].find((x) => x <= daysLeft && !blocked.has(x)) : undefined;
      const e: Extra = { topicId: t.id, kind: 'ultimo', text: `Último repaso de ${name(t.id)}: esquema sin mirar (3 min) y solo lo marcado con ★`, minutes: 10, level, why: `Dominado (${tag}): solo un último repaso antes del examen` };
      if (r !== undefined) (out.get(r) ?? out.set(r, []).get(r)!).push(e);
      else if (daysLeft >= 1) (out.get(daysLeft) ?? out.set(daysLeft, []).get(daysLeft)!).push(e);
      return;
    }
    const step = level === 'mantener' ? 7 : level === 'reforzar' ? 3 : 2;
    let n = 0;
    for (let off = ti % step; off < daysLeft; off += step) {
      const rest = daysLeft - off; // el plan empieza con rest = daysLeft
      let kind: Extra['kind'] = 'tema';
      let text = `${name(t.id)}: esquema sin mirar (3 min)`;
      let minutes = 3;
      if (level === 'reforzar' && n > 0 && n % 3 === 2) { kind = 'ejercicios'; text = `${name(t.id)}: haz sus ejercicios`; minutes = 15; }
      if (level === 'a-fondo') {
        const c = n % 3;
        if (c === 1) { text = `${name(t.id)}: Compruébalo de la hoja, sin mirar`; minutes = 10; }
        if (c === 2) { kind = 'ejercicios'; text = `${name(t.id)}: haz sus ejercicios`; minutes = 15; }
      }
      n++;
      const why = level === 'mantener' ? `Mantener (${tag}): una vez por semana`
        : level === 'reforzar' ? `Reforzar (${tag}): tema cada 3 días y ejercicios`
        : `A fondo (${tag}): una actividad cada 2 días`;
      place({ topicId: t.id, kind, text, minutes, level, why }, rest);
    }
  });
  return out;
}

export function buildPlan(p: PlanInput): Plan {
  const { daysLeft, today, topics, secPerCard } = p;
  const when = simDays(daysLeft);
  const nSims = when.length;
  const lastNewDay = LAST_NEW_DAY; // a partir de D-2, nada nuevo
  // Un tema dominado solo lleva su último repaso: sus nuevas esperan a después del examen.
  const dominated = new Set(p.scores ? topics.filter((t) => levelOfScore(p.scores!.get(t.id)) === 'dominado').map((t) => t.id) : []);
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
  const extras = p.scores ? extraActivities({ daysLeft, topics, scores: p.scores }, new Set(when)) : null;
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
      const short = k === 2 || (daysLeft === 1);
      const kind = k === 0 ? (daysLeft >= 10 ? 'diagnóstico, completo' : 'en frío, completo') : k === 1 ? 'completo, otra formulación' : 'corto, formato real';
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
      if (i === 0 && doneToday > 0 && room === 0) items.push({ kind: 'nuevas', text: `Nuevas de hoy: ${doneToday} hechas`, done: true, minutes: 0 });
      for (const t of byWeak(topics)) {
        const n = Math.min(room, left.get(t.id) ?? 0);
        if (n <= 0) continue;
        left.set(t.id, (left.get(t.id) ?? 0) - n);
        room -= n;
        items.push({ kind: 'nuevas', text: `${n} ${n === 1 ? 'nueva' : 'nuevas'} del ${name.get(t.id)}`, topicId: t.id, minutes: Math.ceil((n * secPerCard * 3) / 60) });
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
    note: daysLeft > 0 && daysLeft < 10 ? `Plan comprimido: faltan ${daysLeft} ${daysLeft === 1 ? 'día' : 'días'}` : undefined,
    warn: leftOver > 0 ? 'No te da tiempo a ver todas las tarjetas nuevas: prioriza los simulacros' : undefined,
  };
}

/** Día (YYYY-MM-DD) que el plan da al simulacro número `n` (1–3) de un examen, o undefined si no lleva. */
export function simDay(examDate: string, n: number, today = new Date()): string | undefined {
  const left = daysUntil(examDate, today);
  if (left === null || left < 0) return undefined;
  const rest = simDays(left)[n - 1];
  if (rest === undefined) return undefined;
  const [y, m, d] = examDate.split('-').map(Number);
  const at = new Date(y, m - 1, d - rest, 12);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}
