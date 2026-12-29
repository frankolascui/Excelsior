// Actividad diaria derivada del historial: alimenta la gráfica de XP y el mapa de cuadraditos.
import type { GameState, Quest } from './types';
import { isPathBuilding } from './areas';
import { activeDays } from './decay';
import { dayKey, restingOn, shiftDay } from './game';

export interface DayActivity {
  day: string; // YYYY-MM-DD local
  ts: number; // mediodía de ese día (evita saltos por cambio de hora)
  xp: number;
  quests: number;
  habits: number;
  deepWork: number; // minutos de foco
  active?: boolean; // hiciste algo, aunque no diera XP (tope del día)
  rest?: boolean; // «Modo descanso»: sin XP, ni suma ni rompe la racha
}

/** Las que se cierran solas (el camino que sale de «Ahora», la obra de un paso superado) no son misiones que hayas hecho. */
export const closedAlone = (q: Quest) => (!!q.sss && !q.sss.stepId) || isPathBuilding(q);

/**
 * Cuándo hiciste cada misión. Por la misión y no solo por su XP: con el tope diario lleno se hacen sin XP,
 * y el bonus de «Las 3» da XP sin ser una misión. Las borradas cuentan por el XP que dejaron.
 */
export function questsDoneAt(s: GameState): number[] {
  const at = new Map<string, number>();
  for (const t of s.xp) if (t.source === 'quest' && !t.sourceId.startsWith('prio:')) at.set(t.sourceId, t.at);
  for (const q of s.quests) if (q.completedAt && !closedAlone(q)) at.set(q.id, q.completedAt);
  return [...at.values()];
}

/** Hizo algo ese día: con XP o sin él. */
const didSomething = (d: DayActivity) => d.active || d.xp > 0;

function noon(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime();
}

/** Los últimos `days` días hasta hoy (incluido), en orden cronológico. */
export function activityByDay(s: GameState, now: number, days: number): DayActivity[] {
  const byDay = new Map<string, DayActivity>();
  const out: DayActivity[] = [];
  const active = activeDays(s);
  for (let i = days - 1; i >= 0; i--) {
    const ts = noon(shiftDay(now, -i));
    const a = { day: dayKey(ts), ts, xp: 0, quests: 0, habits: 0, deepWork: 0 };
    if (active.has(a.day)) Object.assign(a, { active: true });
    if (restingOn(s, a.day)) Object.assign(a, { rest: true });
    byDay.set(a.day, a);
    out.push(a);
  }
  for (const t of s.xp) {
    const a = byDay.get(dayKey(t.at));
    if (!a) continue;
    a.xp += t.amount;
  }
  for (const at of questsDoneAt(s)) {
    const a = byDay.get(dayKey(at));
    if (a) a.quests++;
  }
  for (const c of s.habitCompletions) {
    const a = byDay.get(c.day);
    if (a) a.habits++;
  }
  for (const x of s.sessions) {
    const a = byDay.get(dayKey(x.endedAt));
    if (a) a.deepWork += x.minutes;
  }
  return out;
}

/** Intensidad 0–4 de un día respecto al mejor día del periodo (0 = sin XP). */
export function heatLevel(xp: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (xp <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((xp / max) * 4))) as 1 | 2 | 3 | 4;
}

/** Días seguidos haciendo algo, hasta hoy (si hoy aún no hay nada, cuenta hasta ayer). El descanso se salta. */
export function activeDayStreak(days: DayActivity[]): number {
  let i = days.length - 1;
  if (i >= 0 && !didSomething(days[i])) i--;
  let n = 0;
  for (; i >= 0; i--) {
    if (didSomething(days[i])) n++;
    else if (!days[i].rest) break;
  }
  return n;
}

export function bestDayStreak(days: DayActivity[]): number {
  let best = 0;
  let run = 0;
  for (const d of days) {
    if (didSomething(d)) run++;
    else if (!d.rest) run = 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Marcas «redondas» para el eje Y: 0, paso, 2·paso… cubriendo `max`. */
export function niceTicks(max: number, count = 4): number[] {
  const raw = Math.max(1, max) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const top = Math.ceil(Math.max(1, max) / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}
