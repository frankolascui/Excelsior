// Reglas del juego: funciones puras sobre GameState. Toda la lógica de XP,
// niveles, rachas y límites anti-farmeo vive aquí para poder probarla.
import type {
  ActiveTimer, GameState, Habit, Quest, QuestType, XPSource, XPTransaction, DeepWorkSession, FocusPhase, StudyPause,
} from './types';
import { ancestors, descendants, effectiveDeadline, hasOpenChildren, isLeaf } from './tree';
import { defaultRewards } from './economy';
import { ADMIN } from './admin';

// Valores iniciales; el spec (§7) pide balancearlos durante el testing.
export const XP_RULES = {
  quest: { side: 15, daily: 20, main: 50 } as Record<QuestType, number>,
  habit: 10,
  deepWorkPerMinute: 1,
  // Anti-farmeo: tope diario de XP por misiones y por hábitos.
  // El Deep Work no tiene tope diario porque está limitado por tiempo real.
  // Dificultad subida el 2026-11-18 (pedido de Nicolas): antes 200/100 y +25/+10 por nivel.
  dailyCap: { quest: 150, habit: 80 },
  capPerLevel: { quest: 15, habit: 5 }, // cada nivel sube el tope diario
  maxSessionMinutes: 240,
  minSessionMinutes: 1,
};

/** Desde el 2026-11-08 el tipo es el impacto: alto = 50 XP, medio = 20, bajo = 15 (el campo `type` se conserva). */
export const QUEST_LABEL: Record<QuestType, string> = {
  main: 'Alto',
  daily: 'Medio',
  side: 'Bajo',
};

export type ImpactLevel = NonNullable<Quest['impact']>;
export const IMPACT_TYPE: Record<ImpactLevel, QuestType> = { alto: 'main', medio: 'daily', bajo: 'side' };
export const TYPE_IMPACT: Record<QuestType, ImpactLevel> = { main: 'alto', daily: 'medio', side: 'bajo' };
/** Impacto de una misión: el marcado o, en misiones antiguas, el que corresponde a su tipo. */
export const impactOf = (q: Pick<Quest, 'impact' | 'type'>): ImpactLevel => q.impact ?? TYPE_IMPACT[q.type];

const TITLES: [number, string][] = [
  [50, 'Maestro'],
  [20, 'Experto'],
  [10, 'Competente'],
  [5, 'Aprendiz'],
  [1, 'Novato'],
];

export function emptyState(): GameState {
  return {
    version: 6,
    profile: null,
    quests: [],
    habits: [],
    habitCompletions: [],
    sessions: [],
    xp: [],
    activeTimer: null,
    kingdoms: [],
    goals: [],
    rewards: [],
    purchases: [],
    bosses: [],
  };
}

/**
 * Migra datos de versiones anteriores. Desde la V4.1 no hay atributos: se ignoran los que traigan las partidas
 * (el XP global no cambia) y el atributo elegido en una construcción pasa a ser su edificio.
 */
export function migrate(raw: { version: number } & Record<string, unknown>): GameState {
  const s = dropAttributes(renameStudyHabit(stepsToChildren(migrateToV4(raw))));
  // v4 → v5: aparecen monedas, tienda de recompensas y bosses.
  if (raw.version < 5) return { ...s, rewards: defaultRewards(Date.now()), purchases: [], bosses: [] };
  return s;
}

const BUILDING_OF_OLD: Record<string, string> = {
  voluntad: 'cuartel', sabiduria: 'biblioteca', maestria: 'forja', conexion: 'taberna', creacion: 'templo',
};

/**
 * Quita lo que dependía de los atributos. No borra nada de lo guardado (la versión anterior de la web sigue
 * leyendo esas partidas): el atributo elegido en una construcción pasa a ser su edificio y un boss que se hería
 * con un atributo pasa a herirse con XP (1 de atributo ≈ 3 XP). Idempotente.
 */
function dropAttributes(s: GameState): GameState {
  const focusOf = (q: Quest) => (q as Quest & { focus?: string }).focus;
  if (!s.quests.some((q) => !q.building && focusOf(q)) && !s.bosses.some((b) => b.source in BUILDING_OF_OLD)) return s;
  const quests = s.quests.map((q) => {
    const f = focusOf(q);
    return !q.building && f && BUILDING_OF_OLD[f] ? { ...q, building: BUILDING_OF_OLD[f] as Quest['building'] } : q;
  });
  const bosses = s.bosses.map((b) => (b.source in BUILDING_OF_OLD ? { ...b, source: 'xp' as const, hp: b.hp * 3 } : b));
  return { ...s, quests, bosses };
}

/** V3.5: el hábito de Academy pasa de «Repasar las tarjetas» a «Estudiar» (también cuenta un simulacro). */
function renameStudyHabit(s: GameState): GameState {
  if (!s.habits.some((h) => h.system === 'academy' && h.name === 'Repasar las tarjetas')) return s;
  return { ...s, habits: s.habits.map((h) => (h.system === 'academy' && h.name === 'Repasar las tarjetas' ? { ...h, name: 'Estudiar' } : h)) };
}

/** Los antiguos «pasos» pasan a ser submisiones (árbol de misiones). No da ni quita XP. */
function stepsToChildren(s: GameState): GameState {
  if (!s.quests.some((q) => q.steps?.length)) return s;
  const quests: Quest[] = [];
  for (const q of s.quests) {
    const { steps, ...rest } = q;
    quests.push(rest);
    (steps ?? []).forEach((x, i) => {
      const child: Quest = {
        id: `${q.id}-p${i}-${x.id}`, title: x.title, type: q.type, impact: impactOf(q), parentId: q.id,
        createdAt: q.createdAt + i + 1, completedAt: x.done || q.completedAt ? (q.completedAt ?? q.createdAt + i + 1) : null,
      };
      if (x.deadline) child.deadline = x.deadline;
      quests.push(child);
    });
  }
  return { ...s, quests };
}

function migrateToV4(raw: { version: number } & Record<string, unknown>): GameState {
  const base = { ...emptyState(), ...raw, version: 6 } as GameState; // v5 → v6 (V3): solo campos nuevos opcionales
  // v3 → v4: los reinos pasan a tener construcciones (misiones) y aparecen las metas; no hay nada que recalcular.
  // Antes se rehacía cada reino solo con id, nombre y fecha, y al recargar se perdían la fecha objetivo y lo demás.
  // Solo los reinos de la v3 (con su `progress` viejo) se rehacen; desde la v4 se conservan enteros.
  if (raw.version === 3) return { ...base, kingdoms: base.kingdoms.map(({ id, name, createdAt }) => ({ id, name, createdAt: createdAt ?? Date.now() })) };
  if (raw.version > 3) return { ...base, kingdoms: base.kingdoms.map((k) => ({ ...k, createdAt: k.createdAt ?? Date.now() })) };
  return base;
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function dayKey(ts: number): string {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function shiftDay(ts: number, days: number): number {
  const d = new Date(ts);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

// ---------- Niveles ----------

/** XP acumulado necesario para alcanzar el nivel L: 50·L·(L−1). */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export function titleFor(level: number): string {
  return TITLES.find(([min]) => level >= min)![1];
}

export function levelInfo(totalXp: number) {
  let level = 1;
  while (xpForLevel(level + 1) <= totalXp) level++;
  const base = xpForLevel(level);
  const needed = xpForLevel(level + 1) - base;
  const current = totalXp - base;
  return { level, title: titleFor(level), current, needed, progress: current / needed };
}

// ---------- Consultas ----------

/** XP total: lo ganado menos el desgaste por inactividad (src/decay.ts). */
export function totalXp(s: GameState): number {
  return earnedXp(s) - (s.decay ?? []).reduce((n, d) => n + d.amount, 0);
}

/** XP ganado sin descontar el desgaste (las monedas salen de aquí: el desgaste no quita monedas). */
export function earnedXp(s: GameState): number {
  return s.xp.reduce((sum, t) => sum + t.amount, 0);
}

export function xpOnDay(s: GameState, day: string, source?: XPSource): number {
  return s.xp
    .filter((t) => dayKey(t.at) === day && (!source || t.source === source))
    .reduce((sum, t) => sum + t.amount, 0);
}

export function deepWorkMinutesOnDay(s: GameState, day: string): number {
  return s.sessions.filter((x) => dayKey(x.endedAt) === day).reduce((n, x) => n + x.minutes, 0);
}

/** Veces que se marcó el hábito ese día (más de una solo con perDay). */
export function habitDayCount(s: GameState, habitId: string, day: string): number {
  return s.habitCompletions.filter((c) => c.habitId === habitId && c.day === day).length;
}

export const PER_DAY_MAX = 3;

/** Tope de veces por semana: 6 (7 ya es «cada día»), o 7 × perDay si se puede hacer más de una vez al día. */
export const maxPerWeek = (perDay?: number) => ((perDay ?? 1) > 1 ? 7 * perDay! : 6);

export function isHabitDone(s: GameState, habitId: string, day: string): boolean {
  return s.habitCompletions.some((c) => c.habitId === habitId && c.day === day);
}

/** Lunes (YYYY-MM-DD) de la semana de `ts`. */
export function weekStart(ts: number): string {
  const d = new Date(ts);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7), 12).getTime());
}

/** Veces que se hizo el hábito en la semana (lunes a domingo) de `ts`. */
export function habitWeekCount(s: GameState, habitId: string, ts: number): number {
  const start = weekStart(ts);
  const end = dayKey(shiftDay(new Date(`${start}T12:00:00`).getTime(), 6));
  return s.habitCompletions.filter((c) => c.habitId === habitId && c.day >= start && c.day <= end).length;
}

/** ¿Ya cumplió su objetivo de la semana? (los diarios: ¿está hecho hoy?) */
export function habitSatisfied(s: GameState, h: Habit, now: number): boolean {
  return h.frequency === 'weekly' ? habitWeekCount(s, h.id, now) >= (h.perWeek ?? 1) : isHabitDone(s, h.id, dayKey(now));
}

/** Los que tocan ese día: los diarios y los semanales aún sin cumplir esta semana (o marcados ese día). */
export function habitsDue(s: GameState, now: number): Habit[] {
  const day = dayKey(now);
  return s.habits.filter((h) => h.frequency !== 'weekly' || isHabitDone(s, h.id, day) || !habitSatisfied(s, h, now));
}

const restingInWeek = (s: GameState, ts: number) => {
  const monday = new Date(`${weekStart(ts)}T12:00:00`).getTime();
  return Array.from({ length: 7 }, (_, i) => dayKey(shiftDay(monday, i))).some((d) => restingOn(s, d));
};

/**
 * Racha: días seguidos para los diarios; semanas seguidas cumpliendo el objetivo para los semanales
 * (la semana en curso cuenta solo si ya está cumplida).
 */
export function habitStreak(s: GameState, habitId: string, now: number): number {
  const habit = s.habits.find((h) => h.id === habitId);
  if (habit?.frequency === 'weekly') {
    const need = habit.perWeek ?? 1;
    let cursor = habitWeekCount(s, habitId, now) >= need ? now : shiftDay(now, -7);
    let weeks = 0;
    for (let i = 0; i < 520; i++) {
      if (habitWeekCount(s, habitId, cursor) >= need) weeks++;
      else if (!restingInWeek(s, cursor)) break; // una semana con descanso ni suma ni rompe
      cursor = shiftDay(cursor, -7);
    }
    return weeks;
  }
  return dailyStreak(s, habitId, now);
}

/** Racha en días equivalentes (una semana cumplida = 7 días), para los requisitos de avatar. */
export function habitStreakDays(s: GameState, habitId: string, now: number): number {
  const habit = s.habits.find((h) => h.id === habitId);
  const n = habitStreak(s, habitId, now);
  return habit?.frequency === 'weekly' ? n * 7 : n;
}

// ---------- Pausa de las tarjetas (vacaciones) ----------

/** El hábito que se pausa con las tarjetas (el mismo id que ACADEMY_HABIT_ID de academy-game.ts). */
export const STUDY_PAUSE_HABIT = 'sys-academy';

const addDay = (day: string, n: number) => dayKey(shiftDay(new Date(`${day}T12:00:00`).getTime(), n));

/** Último día en pausa (incluido), o null si sigue abierta sin fecha de fin. */
export function pauseLastDay(p: StudyPause): string | null {
  const end = p.endedOn ? addDay(p.endedOn, -1) : null;
  if (end && (!p.until || end < p.until)) return end;
  return p.until;
}

/** ¿Ese día está dentro de alguna pausa de las tarjetas? */
export function studyPausedOn(s: GameState, day: string): boolean {
  return (s.studyPauses ?? []).some((p) => {
    const last = pauseLastDay(p);
    return p.from <= day && (last === null || day <= last);
  });
}

/** ¿Ese día es de «Modo descanso»? (no cuenta nada: ni hábitos, ni racha de días, ni desgaste) */
export function restingOn(s: GameState, day: string): boolean {
  return (s.studyPauses ?? []).some((p) => {
    const last = pauseLastDay(p);
    return !!p.all && p.from <= day && (last === null || day <= last);
  });
}

/** El «Modo descanso» activo hoy, si lo hay. */
export function currentRest(s: GameState, now: number): StudyPause | null {
  const p = currentStudyPause(s, now);
  return p?.all && p.from <= dayKey(now) ? p : null;
}

/**
 * Empieza hoy el «Modo descanso» (o le cambia el final). Si había una pausa solo de tarjetas en curso, se cierra
 * ayer para que los días de antes no protejan el resto de hábitos. Lo que esa pausa (o una programada) cubría
 * después del descanso se conserva como pausa de tarjetas.
 */
export function startRest(s: GameState, until: string | null, now: number): GameState {
  const today = dayKey(now);
  const end = until && until < today ? today : until;
  const cur = currentStudyPause(s, now);
  if (cur?.all && cur.from <= today) return { ...s, studyPauses: (s.studyPauses ?? []).map((p) => (p.id === cur.id ? { ...p, until: end } : p)) };
  const others = (s.studyPauses ?? []).flatMap((p) => (p.id !== cur?.id ? [p] : p.from >= today ? [] : [{ ...p, endedOn: today }]));
  const rest: StudyPause = { id: uid(), from: today, until: end, all: true };
  const tail: StudyPause[] = [];
  if (cur && end !== null && (cur.until === null || cur.until > end)) {
    const next = addDay(end, 1);
    tail.push({ id: uid(), from: cur.from > next ? cur.from : next, until: cur.until });
  }
  return { ...s, studyPauses: [...others, rest, ...tail] };
}

/** La pausa en curso o la próxima programada (la que aún no ha terminado), si la hay. */
export function currentStudyPause(s: GameState, now: number): StudyPause | null {
  const today = dayKey(now);
  const open = (s.studyPauses ?? []).filter((p) => {
    const last = pauseLastDay(p);
    return !p.endedOn && (last === null || last >= today) && (last === null || p.from <= last);
  });
  // si dos dispositivos crearon varias, manda el descanso que ya está en marcha
  return open.find((p) => p.all && p.from <= today) ?? open[0] ?? null;
}

/** Programa (o empieza hoy) una pausa. Sustituye a la que hubiera pendiente. */
export function startStudyPause(s: GameState, from: string, until: string | null, now: number): GameState {
  const today = dayKey(now);
  const start = from < today ? today : from;
  const end = until && until < start ? start : until;
  const cur = currentStudyPause(s, now);
  let pauses = s.studyPauses ?? [];
  // Si ya había una: la que aún no empezó se cambia; la que está en curso se mantiene y se le cambia el final.
  if (cur) pauses = pauses.map((p) => (p.id === cur.id ? { ...p, from: cur.from <= today ? cur.from : start, until: end } : p));
  else pauses = [...pauses, { id: uid(), from: start, until: end }];
  return { ...s, studyPauses: pauses };
}

/** Reanuda hoy la pausa en curso; si aún no había empezado, se borra. */
export function endStudyPause(s: GameState, now: number): GameState {
  const today = dayKey(now);
  const cur = currentStudyPause(s, now);
  if (!cur) return s;
  // al terminar un descanso se cierran todos los que estén en marcha (puede haber uno por dispositivo)
  const ends = (p: StudyPause) => p.id === cur.id
    || (!!cur.all && !!p.all && !p.endedOn && p.from <= today && (pauseLastDay(p) ?? today) >= today);
  const pauses = (s.studyPauses ?? []).flatMap((p) => (!ends(p) ? [p] : p.from >= today ? [] : [{ ...p, endedOn: today }]));
  return { ...s, studyPauses: pauses };
}

/** Pausas ya terminadas cuyas fechas de repaso aún no se han movido, con los días que hay que moverlas. */
export function pausesToShift(s: GameState, now: number): { pause: StudyPause; days: number }[] {
  const today = dayKey(now);
  return (s.studyPauses ?? []).flatMap((p) => {
    if (p.shifted !== undefined) return [];
    const last = pauseLastDay(p);
    if (last === null || last >= today) return [];
    const days = Math.round((new Date(`${last}T12:00:00`).getTime() - new Date(`${p.from}T12:00:00`).getTime()) / 86_400_000) + 1;
    return [{ pause: p, days: Math.max(0, days) }];
  });
}

/**
 * Desde cuándo una tarjeta cuenta como «repasada durante la pausa» (y no se mueve): el final del primer día de pausa.
 * Así, lo que repasaste el mismo día antes de pausar sí se mueve (su fecha caía dentro de la pausa).
 */
export function pauseSinceIso(fromDay: string): string {
  const [y, m, d] = fromDay.split('-').map(Number);
  return new Date(y, m - 1, d + 1).toISOString();
}

export function markPauseShifted(s: GameState, id: string, days: number): GameState {
  return { ...s, studyPauses: (s.studyPauses ?? []).map((p) => (p.id === id ? { ...p, shifted: days } : p)) };
}

/** ¿Ese día no cuenta para el hábito? La pausa de tarjetas afecta al de repasar; el «Modo descanso», a todos. */
export const habitPausedOn = (s: GameState, habitId: string, day: string) => restingOn(s, day) || (habitId === STUDY_PAUSE_HABIT && studyPausedOn(s, day));

/** El día anterior a `ts` que sí cuenta (saltando los días en pausa). */
export function prevActiveDay(s: GameState, habitId: string, ts: number): number {
  let c = shiftDay(ts, -1);
  for (let i = 0; i < 400 && habitPausedOn(s, habitId, dayKey(c)); i++) c = shiftDay(c, -1);
  return c;
}

function dailyStreak(s: GameState, habitId: string, now: number): number {
  return dailyStreakInfo(s, habitId, now).streak;
}

/** Hasta este día (incluido) seguía el escudo gratis de 1 fallo por semana; desde entonces los escudos se compran. */
export const FREE_SHIELD_UNTIL = '2026-10-26';
/** Escudos de racha que puedes tener guardados a la vez (SHIELD.max en economy.ts). */
export const SHIELD_MAX = 2;

/** Días de un hábito salvados con escudos comprados en la tienda. */
export function shieldedDays(s: GameState, habitId: string): Set<string> {
  return new Set(s.purchases.filter((p) => p.shield?.habitId === habitId).map((p) => p.shield!.day));
}

/**
 * Racha diaria con escudos: un día fallado no la rompe si tiene un escudo de la tienda y el día anterior sí lo hiciste
 * (nunca dos días seguidos). El día salvado no suma. `shields` son los días salvados.
 * Las rachas antiguas conservan el escudo gratis (1 por semana) hasta FREE_SHIELD_UNTIL.
 */
export function dailyStreakInfo(s: GameState, habitId: string, now: number): { streak: number; shields: string[] } {
  const days = new Set(s.habitCompletions.filter((c) => c.habitId === habitId).map((c) => c.day));
  const bought = shieldedDays(s, habitId);
  let cursor = days.has(dayKey(now)) ? now : shiftDay(now, -1);
  let streak = 0;
  const shields: string[] = [];
  for (;;) {
    const day = dayKey(cursor);
    if (days.has(day)) {
      streak++;
    } else if (habitPausedOn(s, habitId, day)) {
      // día de vacaciones de las tarjetas: ni suma ni rompe la racha
    } else {
      const prevDone = days.has(dayKey(prevActiveDay(s, habitId, cursor)));
      if (!prevDone) break;
      if (!bought.has(day)) {
        // ayer fallado y aún no se ha perdido: hoy se puede salvar haciéndolo (o con un escudo)
        const pending = streak === 0 && shields.length === 0 && day === dayKey(prevActiveDay(s, habitId, now));
        const week = weekStart(cursor);
        const free = day <= FREE_SHIELD_UNTIL && !shields.some((d) => weekStart(new Date(`${d}T12:00:00`).getTime()) === week);
        if (!pending && !free) break;
        if (!free) { cursor = shiftDay(cursor, -1); continue; } // pendiente: no es un escudo
      }
      shields.push(day);
    }
    cursor = shiftDay(cursor, -1);
  }
  return { streak, shields };
}

/**
 * Racha en peligro: ayer no se hizo (ni hay escudo) pero anteayer sí, y hoy aún no. Si hoy tampoco, se pierde.
 * Devuelve el día fallado o null.
 */
export function habitAtRisk(s: GameState, h: Habit, now: number): string | null {
  if (h.frequency === 'weekly' || isHabitDone(s, h.id, dayKey(now)) || habitPausedOn(s, h.id, dayKey(now))) return null;
  const yTs = shiftDay(now, -1);
  const y = dayKey(yTs);
  if (isHabitDone(s, h.id, y) || habitPausedOn(s, h.id, y) || shieldedDays(s, h.id).has(y) || y <= FREE_SHIELD_UNTIL) return null;
  return isHabitDone(s, h.id, dayKey(prevActiveDay(s, h.id, yTs))) ? y : null;
}

/** Tope diario de XP: crece con el nivel con el que empezaste el día (más nivel, más margen). */
export function dailyCap(s: GameState, source: 'quest' | 'habit', now: number): number {
  const level = levelInfo(totalXp(s) - xpOnDay(s, dayKey(now))).level;
  return XP_RULES.dailyCap[source] + XP_RULES.capPerLevel[source] * (level - 1);
}

function cappedAmount(s: GameState, source: 'quest' | 'habit', base: number, now: number): number {
  if (ADMIN) return base; // la partida de pruebas no tiene topes
  const left = dailyCap(s, source, now) - xpOnDay(s, dayKey(now), source);
  return Math.max(0, Math.min(base, left));
}

function withXp(s: GameState, tx: Omit<XPTransaction, 'id'>): GameState {
  if (tx.amount <= 0) return s;
  return { ...s, xp: [...s.xp, { ...tx, id: uid() }] };
}

export interface ActionResult {
  state: GameState;
  xp: number;
  capped?: boolean;
}

// ---------- Personaje ----------

export function createProfile(s: GameState, name: string, habitNames: string[], now: number): GameState {
  return {
    ...s,
    profile: { name: name.trim(), createdAt: now },
    habits: habitNames.map((n) => ({ id: uid(), name: n, frequency: 'daily' as const, createdAt: now })),
    rewards: s.rewards.length ? s.rewards : defaultRewards(now),
    ascended: [], // se asciende de avatar con los rituales de Hiperión
  };
}

// ---------- Misiones ----------

/** Límites de lo personalizable: los topes diarios siguen protegiendo del farmeo. */
export const CUSTOM_LIMITS = { questXp: 100, habitXp: 50 };

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(n * 10) / 10));

export interface QuestOptions {
  kingdomId?: string;
  building?: Quest['building'];
  xp?: number;
  deadline?: string;
  repeat?: number[];
  impact?: Quest['impact'];
  /** Submisión de esta misión: hereda su impacto si no se indica otro. */
  parentId?: string;
}

export function questXp(q: Quest): number {
  return q.xp ?? XP_RULES.quest[IMPACT_TYPE[impactOf(q)]];
}

export function addQuest(s: GameState, title: string, type: QuestType, now: number, opts: QuestOptions = {}): GameState {
  const parent = opts.parentId ? s.quests.find((q) => q.id === opts.parentId) : undefined;
  if (opts.parentId) {
    if (!parent || parent.completedAt) return s;
    opts = { ...opts, impact: opts.impact ?? impactOf(parent), kingdomId: undefined };
  }
  // el impacto manda sobre el tipo (son lo mismo desde la V2.1)
  const quest: Quest = { id: uid(), title: title.trim(), type: opts.impact ? IMPACT_TYPE[opts.impact] : type, createdAt: now, completedAt: null };
  if (opts.kingdomId) quest.kingdomId = opts.kingdomId;
  if (opts.building) quest.building = opts.building;
  if (opts.xp !== undefined) quest.xp = Math.round(clamp(opts.xp, CUSTOM_LIMITS.questXp));
  if (opts.deadline) quest.deadline = opts.deadline;
  quest.impact = opts.impact ?? TYPE_IMPACT[type];
  const repeat = cleanRepeat(opts.repeat);
  if (repeat && !opts.kingdomId) quest.repeat = repeat;
  if (!parent) return { ...s, quests: [...s.quests, quest] };
  quest.parentId = parent.id;
  // una misión con submisiones no se repite (la repetición es cosa de las hojas)
  const quests = s.quests.map((q) => {
    if (q.id !== parent.id || !q.repeat) return q;
    const next = { ...q };
    delete next.repeat;
    return next;
  });
  return { ...s, quests: [...quests, quest] };
}

// ---------- Misiones que se repiten ----------

function cleanRepeat(days: number[] | undefined): number[] | undefined {
  const r = [...new Set((days ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  return r.length ? r : undefined;
}

/** Primer día después de `now` que toca según los días de la semana de la repetición. */
export function nextRepeatDay(repeat: number[], now: number): string {
  for (let i = 1; i <= 7; i++) {
    const t = shiftDay(now, i);
    if (repeat.includes(new Date(t).getDay())) return dayKey(t);
  }
  return dayKey(shiftDay(now, 1));
}

/** «Cada día», «Lunes a viernes», «Fines de semana» o «L X V». */
export function repeatLabel(repeat: number[]): string {
  const k = [...repeat].sort().join('');
  if (k === '0123456') return 'Cada día';
  if (k === '12345') return 'Lunes a viernes';
  if (k === '06') return 'Fines de semana';
  const WD = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => repeat.includes(d)).map((d) => WD[d]).join(' ');
}

/** Cambia (o quita, con null) los días en que se repite una misión pendiente. */
export function setQuestRepeat(s: GameState, id: string, days: number[] | null): GameState {
  const repeat = cleanRepeat(days ?? undefined);
  return {
    ...s,
    quests: s.quests.map((q) => {
      if (q.id !== id || q.kingdomId) return q;
      const next = { ...q };
      if (repeat) next.repeat = repeat;
      else delete next.repeat;
      return next;
    }),
  };
}

/** Repeticiones ya creadas que aún no tocan (salen en pendientes el día que empiezan). */
export function scheduledQuests(s: GameState, now: number): Quest[] {
  const today = dayKey(now);
  return s.quests.filter((q) => !q.completedAt && !q.parentId && q.startsOn && q.startsOn > today).sort((a, b) => a.startsOn!.localeCompare(b.startsOn!));
}

/** Pone o quita (null) la fecha límite de una misión. */
export function setQuestDeadline(s: GameState, id: string, day: string | null): GameState {
  return {
    ...s,
    quests: s.quests.map((q) => {
      if (q.id !== id) return q;
      const next = { ...q };
      if (day) next.deadline = day;
      else delete next.deadline;
      return next;
    }),
  };
}

/** Días que faltan hasta la fecha límite (0 = hoy, negativo = vencida), o null si no tiene. */
export function daysUntil(day: string | undefined, now: number): number | null {
  if (!day) return null;
  const [y, m, d] = day.split('-').map(Number);
  const today = new Date(now);
  return Math.round((new Date(y, m - 1, d).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000);
}

/** Edita una misión. `xp` a undefined vuelven al valor automático. Lo ya ganado no cambia. */
export function updateQuest(
  s: GameState, id: string, patch: { title?: string; type?: QuestType; xp?: number },
): GameState {
  return {
    ...s,
    quests: s.quests.map((q) => {
      if (q.id !== id) return q;
      const next: Quest = { ...q, title: patch.title?.trim() || q.title, type: patch.type ?? q.type };
      delete next.xp;
      if (patch.xp !== undefined) next.xp = Math.round(clamp(patch.xp, CUSTOM_LIMITS.questXp));
      return next;
    }),
  };
}

export function completeQuest(s: GameState, id: string, now: number): ActionResult {
  const q = s.quests.find((x) => x.id === id);
  // con submisiones pendientes no se cierra: primero se hacen (o se borran) las hojas
  if (!q || q.completedAt || hasOpenChildren(s, id)) return { state: s, xp: 0 };
  const base = questXp(q);
  const amount = cappedAmount(s, 'quest', base, now);
  let quests = s.quests.map((x) => (x.id === id ? { ...x, completedAt: now } : x));
  if (q.repeat?.length && !q.kingdomId) {
    // la siguiente repetición: misma misión, sin fecha límite, visible desde el próximo día que toca
    const copy: Quest = { ...q, id: uid(), createdAt: now, completedAt: null, startsOn: nextRepeatDay(q.repeat, now) };
    delete copy.deadline;
    delete copy.spawnedId;
    // la práctica guardada es de esta repetición, no de la siguiente
    if (copy.sss) copy.sss = { goalId: copy.sss.goalId, stepId: copy.sss.stepId };
    if (copy.steps) copy.steps = copy.steps.map((x) => ({ ...x, id: uid(), done: false }));
    quests = [...quests.map((x) => (x.id === id ? { ...x, spawnedId: copy.id } : x)), copy];
  }
  let state: GameState = { ...s, quests };
  state = withXp(state, { at: now, amount, source: 'quest', sourceId: id, label: q.title });
  // «Las 3 de hoy»: cerrar las tres prioridades del día da un bonus pequeño y fijo (una vez por día)
  const day = dayKey(now);
  const prio = dayPriorityIds(state, day);
  const bonusId = `prio:${day}`;
  let bonus = 0;
  if (prio.includes(id) && prio.length === 3 && !state.xp.some((t) => t.sourceId === bonusId)
    && prio.every((pid) => state.quests.some((x) => x.id === pid && x.completedAt))) {
    bonus = cappedAmount(state, 'quest', PRIORITY_BONUS, now);
    state = withXp(state, { at: now, amount: bonus, source: 'quest', sourceId: bonusId, label: 'Las 3 de hoy' });
  }
  return { state, xp: amount + bonus, capped: amount < base };
}

/** XP por cerrar las 3 prioridades del día. */
export const PRIORITY_BONUS = 15;

const dayPriorityIds = (s: GameState, day: string) => s.priorities?.find((p) => p.day === day)?.ids ?? [];
const IMPACT_ORDER = { alto: 0, medio: 1, bajo: 2 } as const;

/** Deshacer devuelve la misión a pendiente y retira su XP (evita farmear marcando/desmarcando). */
export function undoQuest(s: GameState, id: string): GameState {
  const q = s.quests.find((x) => x.id === id);
  // si su misión de arriba ya estaba cerrada, vuelve a abrirse (y devuelve su XP): no puede estar hecha con una hija pendiente
  const closed = q ? ancestors(s, q).filter((a) => a.completedAt) : [];
  return closed.reduce((st, a) => undoOne(st, a.id), undoOne(s, id));
}

function undoOne(s: GameState, id: string): GameState {
  // si era una de «Las 3» del día en que se completó, el bonus de ese día se retira también
  const done = s.quests.find((q) => q.id === id)?.completedAt;
  const bonusId = done && dayPriorityIds(s, dayKey(done)).includes(id) ? `prio:${dayKey(done)}` : null;
  return {
    ...s,
    quests: s.quests
      .filter((x) => !(x.completedAt === null && x.id === s.quests.find((q) => q.id === id)?.spawnedId))
      .map((x) => {
        if (x.id !== id) return x;
        const next = { ...x, completedAt: null };
        delete next.spawnedId;
        return next;
      }),
    xp: s.xp.filter((t) => !(t.source === 'quest' && (t.sourceId === id || t.sourceId === bonusId))),
  };
}

/** Borra la misión y todas sus submisiones. */
export function deleteQuest(s: GameState, id: string): GameState {
  const gone = new Set([id, ...descendants(s, id).map((q) => q.id)]);
  const sims = s.quests.filter((x) => gone.has(x.id) && x.academy && !x.completedAt).map((x) => x.academy!.simId);
  const next = { ...s, quests: s.quests.filter((x) => !gone.has(x.id)) };
  // la misión de un simulacro borrada no vuelve a salir
  return sims.length ? { ...next, academyIgnored: [...new Set([...(s.academyIgnored ?? []), ...sims])] } : next;
}

// ---------- Hábitos ----------

export function habitXp(h: Habit): number {
  return h.xp ?? XP_RULES.habit;
}

export const MINIMUM_MAX = 80;

export function addHabit(
  s: GameState, name: string, now: number, opts: { xp?: number; perWeek?: number; minimum?: string; perDay?: number } = {},
): GameState {
  const habit: Habit = {
    id: uid(), name: name.trim(), frequency: 'daily', createdAt: now,
  };
  const perDay = Math.max(1, Math.min(PER_DAY_MAX, Math.round(opts.perDay ?? 1)));
  if (perDay > 1) habit.perDay = perDay;
  if (opts.perWeek && opts.perWeek !== 7) {
    habit.frequency = 'weekly';
    habit.perWeek = Math.max(1, Math.min(maxPerWeek(habit.perDay), Math.round(opts.perWeek)));
  }
  if (opts.xp !== undefined) habit.xp = Math.round(clamp(opts.xp, CUSTOM_LIMITS.habitXp));
  if (opts.minimum?.trim()) habit.minimum = opts.minimum.trim().slice(0, MINIMUM_MAX);
  return { ...s, habits: [...s.habits, habit] };
}

/** El mismo nombre sin contar mayúsculas, tildes ni espacios de más. */
export const sameName = (a: string, b: string): boolean => {
  const n = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
  return n(a) === n(b);
};

/** Edita un hábito; los cambios valen para los próximos días (lo ya ganado no cambia). */
export function updateHabit(s: GameState, id: string, patch: { name?: string; xp?: number; minimum?: string; perDay?: number }): GameState {
  return {
    ...s,
    habits: s.habits.map((h) => {
      if (h.id !== id) return h;
      const next: Habit = { ...h, name: patch.name?.trim() || h.name };
      delete next.xp;
      if (patch.xp !== undefined) next.xp = Math.round(clamp(patch.xp, CUSTOM_LIMITS.habitXp));
      if (patch.perDay !== undefined) {
        const n = Math.max(1, Math.min(PER_DAY_MAX, Math.round(patch.perDay)));
        if (n > 1) next.perDay = n; else delete next.perDay;
        if (next.perWeek) next.perWeek = Math.min(next.perWeek, maxPerWeek(next.perDay));
      }
      if (patch.minimum !== undefined) {
        const m = patch.minimum.trim().slice(0, MINIMUM_MAX);
        if (m) next.minimum = m; else delete next.minimum;
      }
      return next;
    }),
  };
}

/**
 * Ya no hay que hacerlo hoy: hecho hoy (una marca basta; las veces extra de perDay son opcionales)
 * o, si es semanal, objetivo de la semana cumplido.
 */
export const habitCleared = (s: GameState, h: Habit, now: number) =>
  isHabitDone(s, h.id, dayKey(now)) || habitSatisfied(s, h, now);

/** Orden en pantalla: los que faltan arriba y los ya cumplidos al final; dentro de cada grupo, el orden elegido. */
export function habitsInOrder(s: GameState, now: number): Habit[] {
  const done = (h: Habit) => habitCleared(s, h, now);
  return [...s.habits.filter((h) => !done(h)), ...s.habits.filter(done)];
}

/**
 * Nuevo orden para un grupo de hábitos (los que se ven juntos, p. ej. los pendientes): ocupan los mismos huecos
 * de la lista guardada, así los ya hechos no se quedan abajo para siempre al día siguiente.
 */
export function reorderHabits(s: GameState, order: string[]): GameState {
  const slots = order.map((id) => s.habits.findIndex((h) => h.id === id)).filter((i) => i >= 0).sort((a, b) => a - b);
  if (slots.length !== order.length) return s;
  const habits = [...s.habits];
  slots.forEach((slot, k) => { habits[slot] = s.habits.find((h) => h.id === order[k])!; });
  return { ...s, habits };
}

export function deleteHabit(s: GameState, id: string): GameState {
  return { ...s, habits: s.habits.filter((h) => h.id !== id) };
}

/**
 * Marca o desmarca el hábito hoy, o un día pasado (`day`): el XP cuenta para ese día.
 * Con perDay se marca otra vez hasta el tope, y al pulsar en el tope se quitan todas las de ese día.
 */
export function toggleHabit(s: GameState, habitId: string, now: number, day = dayKey(now), bySystem = false): ActionResult {
  const habit = s.habits.find((h) => h.id === habitId);
  if (!habit || day > dayKey(now)) return { state: s, xp: 0 };
  // los hábitos del sistema (apuntar la noche, repasar) solo los marca la app al hacer la cosa de verdad
  if (habit.system && !bySystem) return { state: s, xp: 0 };
  if (day !== dayKey(now)) now = new Date(`${day}T20:00:00`).getTime();
  const existing = s.habitCompletions.filter((c) => c.habitId === habitId && c.day === day);
  if (existing.length >= (habit.perDay ?? 1)) {
    const ids = new Set(existing.map((c) => c.id));
    const removed = s.xp.filter((t) => t.source === 'habit' && ids.has(t.sourceId)).reduce((n, t) => n + t.amount, 0);
    return {
      state: {
        ...s,
        habitCompletions: s.habitCompletions.filter((c) => !ids.has(c.id)),
        xp: s.xp.filter((t) => !(t.source === 'habit' && ids.has(t.sourceId))),
      },
      xp: -removed,
    };
  }
  const completion = { id: uid(), habitId, day, at: now };
  const base = habitXp(habit);
  // si ese día tenía escudo, ya no hace falta: vuelve sin usar (o se devuelven sus monedas si ya tienes el máximo guardado)
  if (s.purchases.some((p) => p.shield?.habitId === habitId && p.shield.day === day)) {
    let stock = s.purchases.filter((p) => p.rewardId === 'streak-shield' && p.usedAt === null).length;
    s = {
      ...s,
      purchases: s.purchases.flatMap((p) => {
        if (p.shield?.habitId !== habitId || p.shield.day !== day) return [p];
        if (stock >= SHIELD_MAX) return [];
        stock++;
        const { shield: _, ...rest } = p;
        return [{ ...rest, usedAt: null }];
      }),
    };
  }
  const amount = cappedAmount(s, 'habit', base, now);
  let state: GameState = { ...s, habitCompletions: [...s.habitCompletions, completion] };
  state = withXp(state, { at: now, amount, source: 'habit', sourceId: completion.id, label: habit.name });
  return { state, xp: amount, capped: amount < base };
}

/**
 * Hábitos de varias veces al día: deja el día en `n` marcas (0…perDay). Sube de una en una con su XP
 * y, al bajar, quita las últimas con el XP que dieron. Así se corrige una marca de más sin perder las demás.
 */
export function setHabitDayCount(s: GameState, habitId: string, n: number, now: number, day = dayKey(now)): ActionResult {
  const habit = s.habits.find((h) => h.id === habitId);
  if (!habit || habit.system || day > dayKey(now)) return { state: s, xp: 0 };
  const target = Math.max(0, Math.min(habit.perDay ?? 1, Math.round(n)));
  const existing = s.habitCompletions.filter((c) => c.habitId === habitId && c.day === day).sort((a, b) => a.at - b.at);
  if (target > existing.length) {
    let res: ActionResult = { state: s, xp: 0 };
    for (let i = existing.length; i < target; i++) {
      const r = toggleHabit(res.state, habitId, now, day);
      res = { state: r.state, xp: res.xp + r.xp, capped: res.capped || r.capped };
    }
    return res;
  }
  if (target === existing.length) return { state: s, xp: 0 };
  const ids = new Set(existing.slice(target).map((c) => c.id));
  const removed = s.xp.filter((t) => t.source === 'habit' && ids.has(t.sourceId)).reduce((sum, t) => sum + t.amount, 0);
  return {
    state: { ...s, habitCompletions: s.habitCompletions.filter((c) => !ids.has(c.id)), xp: s.xp.filter((t) => !(t.source === 'habit' && ids.has(t.sourceId))) },
    xp: -removed,
  };
}

// ---------- Deep Work ----------

/** `targetMinutes = 0` es una sesión libre (cronómetro); > 0 es una cuenta atrás de minutos de foco. */
export function startTimer(
  s: GameState, questId: string | null, targetMinutes: number, now: number,
  opts: { intent?: string; pomodoro?: { focus: number; rest: number } } = {},
): GameState {
  if (s.activeTimer) return s;
  const intent = opts.intent?.trim().slice(0, 80) || undefined;
  const timer: ActiveTimer = {
    startedAt: now, questId, targetMinutes,
    phase: 'focus', phaseStartedAt: now, focusMs: 0, breakMs: 0, distractionMs: 0, distractions: 0,
  };
  if (intent) timer.intent = intent;
  if (opts.pomodoro) {
    timer.pomodoro = opts.pomodoro;
    timer.pomoDone = 0;
  }
  return { ...s, activeTimer: timer };
}

/** Estado del Pomodoro en curso: lo que queda de foco o de descanso. */
export function pomodoroStatus(t: ActiveTimer, now: number) {
  if (!t.pomodoro) return null;
  const totals = timerTotals(t, now);
  const done = t.pomoDone ?? 0;
  const focusLeft = Math.max(0, (done + 1) * t.pomodoro.focus * 60_000 - totals.focusMs);
  const restLeft = totals.phase === 'break' && t.restMs ? Math.max(0, t.restMs - (now - (t.phaseStartedAt ?? now))) : null;
  return { done, focusLeft, restLeft };
}

/**
 * Al acabar un pomodoro: lo cuenta y empieza el descanso. El bloque acaba cuando se cumplen sus minutos,
 * no cuando vuelves a abrir la app: lo que pase después no cuenta como foco.
 */
export function pomodoroStep(s: GameState, now: number): GameState {
  const t = s.activeTimer;
  const st = t && pomodoroStatus(t, now);
  if (!t?.pomodoro || !st || (t.phase ?? 'focus') !== 'focus' || st.focusLeft > 0) return s;
  const done = st.done + 1;
  const over = timerTotals(t, now).focusMs - done * t.pomodoro.focus * 60_000;
  const next = setPhase(s, 'break', Math.max(t.phaseStartedAt ?? t.startedAt, now - over));
  return { ...next, activeTimer: { ...next.activeTimer!, pomoDone: done, restMs: t.pomodoro.rest * 60_000 } };
}

export interface TimerTotals {
  phase: FocusPhase;
  focusMs: number;
  breakMs: number;
  distractionMs: number;
  distractions: number;
}

const PHASE_KEY = { focus: 'focusMs', break: 'breakMs', distraction: 'distractionMs' } as const;

/** Tiempo acumulado por fase hasta `now`, incluida la fase en curso. */
export function timerTotals(t: ActiveTimer, now: number): TimerTotals {
  const phase = t.phase ?? 'focus';
  const totals = {
    phase,
    focusMs: t.focusMs ?? 0,
    breakMs: t.breakMs ?? 0,
    distractionMs: t.distractionMs ?? 0,
    distractions: t.distractions ?? 0,
  };
  totals[PHASE_KEY[phase]] += Math.max(0, now - (t.phaseStartedAt ?? t.startedAt));
  return totals;
}

/** % de foco real: foco / (foco + distracción) × 100. Los descansos no cuentan en contra. */
export function focusPercent(focusMs: number, distractionMs: number): number {
  const total = focusMs + distractionMs;
  return total === 0 ? 100 : Math.round((focusMs / total) * 100);
}

/** Cambia de fase (foco, descanso, distracción) guardando el tiempo de la fase anterior. */
export function setPhase(s: GameState, phase: FocusPhase, now: number): GameState {
  const t = s.activeTimer;
  if (!t || (t.phase ?? 'focus') === phase) return s;
  const totals = timerTotals(t, now);
  return {
    ...s,
    activeTimer: {
      ...t,
      phase,
      phaseStartedAt: now,
      focusMs: totals.focusMs,
      breakMs: totals.breakMs,
      distractionMs: totals.distractionMs,
      distractions: totals.distractions + (phase === 'distraction' ? 1 : 0),
      restMs: undefined,
    },
  };
}

export function cancelTimer(s: GameState): GameState {
  return { ...s, activeTimer: null };
}

export interface StopResult extends ActionResult {
  session: DeepWorkSession | null;
}

/**
 * Termina la sesión: la duración sale del reloj, el usuario no la introduce.
 * Solo el tiempo de foco da XP; en cuenta atrás, como mucho los minutos objetivo.
 */
export function stopTimer(s: GameState, now: number): StopResult {
  // si el bloque de Pomodoro ya acabó (app cerrada), se corta ahí antes de contar
  const t = pomodoroStep(s, now).activeTimer;
  if (!t) return { state: s, xp: 0, session: null };
  // y si el descanso automático terminó hace rato, la sesión acabó con él, no ahora
  const restEnd = t.phase === 'break' && t.restMs ? (t.phaseStartedAt ?? now) + t.restMs : now;
  const end = now - restEnd > 5 * 60_000 ? restEnd : now;
  const totals = timerTotals(t, end);
  let elapsed = Math.floor(totals.focusMs / 60000);
  if (t.targetMinutes > 0) elapsed = Math.min(elapsed, t.targetMinutes);
  const minutes = Math.min(elapsed, XP_RULES.maxSessionMinutes);
  if (minutes < XP_RULES.minSessionMinutes) {
    return { state: { ...s, activeTimer: null }, xp: 0, session: null };
  }
  const quest = t.questId ? s.quests.find((q) => q.id === t.questId) : undefined;
  const session: DeepWorkSession = {
    id: uid(),
    questId: quest?.id ?? null,
    label: quest?.title ?? t.intent ?? 'Deep Work libre',
    startedAt: t.startedAt,
    endedAt: end,
    minutes,
    breakMinutes: Math.floor(totals.breakMs / 60000),
    distractionMinutes: Math.floor(totals.distractionMs / 60000),
    distractions: totals.distractions,
    focusPct: focusPercent(totals.focusMs, totals.distractionMs),
  };
  if (t.pomodoro) session.pomodoros = t.pomoDone ?? 0;
  const amount = minutes * XP_RULES.deepWorkPerMinute;
  let state: GameState = { ...s, activeTimer: null, sessions: [...s.sessions, session] };
  state = withXp(state, {
    at: end, amount, source: 'deepwork', sourceId: session.id, label: session.label
  });
  const focus = checkFocusHabit(state, end);
  return { state: focus.state, xp: amount + focus.xp, session, capped: elapsed > XP_RULES.maxSessionMinutes || focus.capped };
}

// ---------- Hábito de Deep Work (minutos al día que pones tú) ----------

export const FOCUS_HABIT_ID = 'sys-deepwork';
export const FOCUS_HABIT_RULES = { min: 10, max: 480, default: 60 };

const clampFocus = (min: number) => Math.max(FOCUS_HABIT_RULES.min, Math.min(FOCUS_HABIT_RULES.max, Math.round(min)));

/** Crea el hábito de Deep Work (o le cambia los minutos) y lo marca si hoy ya llegas. */
export function setFocusHabit(s: GameState, minutes: number, now: number): ActionResult {
  const focusMin = clampFocus(minutes);
  const has = s.habits.some((h) => h.id === FOCUS_HABIT_ID);
  const habits = has
    ? s.habits.map((h) => (h.id === FOCUS_HABIT_ID ? { ...h, focusMin } : h))
    : [...s.habits, { id: FOCUS_HABIT_ID, name: 'Deep Work', frequency: 'daily' as const, createdAt: now, system: 'deepwork' as const, focusMin }];
  return checkFocusHabit({ ...s, habits }, now);
}

/** Si el hábito de Deep Work existe y hoy ya sumas sus minutos, se marca solo. */
export function checkFocusHabit(s: GameState, now: number): ActionResult {
  const habit = s.habits.find((h) => h.id === FOCUS_HABIT_ID);
  const today = dayKey(now);
  if (!habit || s.habitCompletions.some((c) => c.habitId === FOCUS_HABIT_ID && c.day === today)) return { state: s, xp: 0 };
  if (deepWorkMinutesOnDay(s, today) < (habit.focusMin ?? FOCUS_HABIT_RULES.default)) return { state: s, xp: 0 };
  return toggleHabit(s, FOCUS_HABIT_ID, now, today, true);
}

// ---------- ¿Qué hago ahora? ----------

export type Suggestion =
  | { kind: 'timer' }
  | { kind: 'quest'; quest: Quest }
  | { kind: 'habit'; habitId: string; name: string }
  | { kind: 'create' }
  | { kind: 'done' };

const QUEST_PRIORITY: Record<QuestType, number> = { main: 0, daily: 1, side: 2 };

/**
 * Pendientes en el orden en que conviene hacerlas: primero «Las 3 de hoy» (de más a menos impacto),
 * luego lo vencido o que vence en 2 días (por fecha), luego por impacto (alto → medio → bajo), fecha más cercana y antigüedad.
 */
export function pendingQuests(s: GameState, now = Date.now()): Quest[] {
  return openQuests(s, now).filter((q) => isLeaf(s, q));
}

/**
 * Lo que vence, para el calendario: todas las pendientes con fecha límite propia, también las misiones grandes
 * con submisiones por hacer (pendingQuests solo da las hojas).
 */
export function dueQuests(s: GameState, now = Date.now()): Quest[] {
  return openQuests(s, now).filter((q) => q.deadline);
}

function openQuests(s: GameState, now: number): Quest[] {
  const urgent = (q: Quest) => {
    // cuenta su fecha o la más cercana de las misiones de las que cuelga
    const d = daysUntil(effectiveDeadline(s, q), now);
    return d !== null && d <= 2 ? d : null;
  };
  const today = dayKey(now);
  const prio = dayPriorityIds(s, today);
  const impact = (q: Quest) => IMPACT_ORDER[impactOf(q)];
  const prioIndex = (q: Quest) => {
    const hit = [q, ...ancestors(s, q)].find((x) => prio.includes(x.id));
    return hit ? prio.indexOf(hit.id) : -1;
  };
  return s.quests
    // Las tareas del plan de Academy de otros días no salen aún (solo las de hoy o atrasadas).
    .filter((q) => !q.completedAt && !(q.startsOn && q.startsOn > today) && !(q.academy?.task && q.academy.task.day > today))
    .sort((a, b) => {
      // una submisión de una misión grande elegida en Las 3 cuenta como de Las 3
      const ia = prioIndex(a), ib = prioIndex(b);
      const pa = ia >= 0, pb = ib >= 0;
      if (pa !== pb) return pa ? -1 : 1;
      if (pa && pb) return impact(a) - impact(b) || ia - ib;
      const ua = urgent(a), ub = urgent(b);
      if (ua !== null || ub !== null) {
        if (ua === null) return 1;
        if (ub === null) return -1;
        if (ua !== ub) return ua - ub;
      }
      // a igual impacto, antes lo que tiene fecha (propia o heredada) más cercana
      const da = effectiveDeadline(s, a) ?? '9999', db = effectiveDeadline(s, b) ?? '9999';
      return impact(a) - impact(b) || da.localeCompare(db) || QUEST_PRIORITY[a.type] - QUEST_PRIORITY[b.type] || a.createdAt - b.createdAt;
    });
}

export function suggest(s: GameState, now: number): Suggestion {
  if (s.activeTimer) return { kind: 'timer' };
  if (s.quests.length === 0) return { kind: 'create' };
  const quest = pendingQuests(s, now)[0];
  if (quest) return { kind: 'quest', quest };
  const day = dayKey(now);
  const habit = s.habits.find((h) => !isHabitDone(s, h.id, day) && !habitSatisfied(s, h, now));
  if (habit) return { kind: 'habit', habitId: habit.id, name: habit.name };
  return { kind: 'done' };
}

// ---------- Tutoriales vistos ----------

export function hasSeenTour(s: GameState, id: string): boolean {
  return s.tours?.includes(id) ?? false;
}

export function markTour(s: GameState, id: string): GameState {
  return hasSeenTour(s, id) ? s : { ...s, tours: [...(s.tours ?? []), id] };
}

/** Modo admin: XP de prueba (solo en la partida de pruebas). */
export function grantAdminXp(s: GameState, amount: number, now: number): GameState {
  const tx: XPTransaction = {
    id: uid(), at: now, amount, source: 'admin', sourceId: 'admin', label: 'Modo admin',
  };
  return { ...s, xp: [...s.xp, tx] };
}

/** Modo admin: XP justo para llegar al nivel indicado (si ya lo tienes, no hace nada). */
export function adminToLevel(s: GameState, level: number, now: number): GameState {
  const missing = xpForLevel(Math.max(1, Math.floor(level))) - totalXp(s);
  return missing > 0 ? grantAdminXp(s, missing, now) : s;
}

/**
 * Modo admin: rellena los últimos `days` días (sin contar hoy) como si hubieras jugado:
 * todos tus hábitos hechos y una hora de Deep Work cada día. Sirve para probar rachas, días activos y avatares.
 */
export function simulatePastDays(s: GameState, days: number, now: number): GameState {
  let next = s;
  for (let d = days; d >= 1; d--) {
    const at = new Date(shiftDay(now, -d)).setHours(12, 0, 0, 0);
    const day = dayKey(at);
    for (const h of next.habits) {
      if (isHabitDone(next, h.id, day)) continue;
      const completion = { id: uid(), habitId: h.id, day, at };
      next = withXp({ ...next, habitCompletions: [...next.habitCompletions, completion] }, {
        at, amount: habitXp(h), source: 'habit', sourceId: completion.id, label: h.name,
      });
    }
    if (!next.sessions.some((x) => dayKey(x.endedAt) === day)) {
      const session: DeepWorkSession = {
        id: uid(), questId: null, label: 'Sesión simulada', startedAt: at - 3600000, endedAt: at, minutes: 60, focusPct: 100,
      };
      next = withXp({ ...next, sessions: [...next.sessions, session] }, {
        at, amount: 60 * XP_RULES.deepWorkPerMinute, source: 'deepwork', sourceId: session.id, label: session.label,
      });
    }
  }
  return next;
}
