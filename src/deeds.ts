// Lo que haces de verdad, día a día y con su hora: de aquí salen tus golpes, los de tu Reflejo y la forma del Daimon.
import type { DuelStat, GameState } from './types';
import { dayKey } from './game';

/** Cuentan 4 h de foco al día como mucho: un duelo no se gana quitándote horas de sueño. */
export const FOCUS_DAY_CAP = 240;
/** Lo que vale cada hábito. Un minuto de foco y 1 XP de misión valen 1. */
export const HABIT_VALUE = 10;

export interface Deed {
  id: string;
  kind: DuelStat;
  day: string;
  /** Minuto del día en que pasó. */
  min: number;
  at: number;
  value: number;
  label: string;
}

const minuteOf = (at: number) => { const d = new Date(at); return d.getHours() * 60 + d.getMinutes(); };

/** Todo lo hecho desde `since` (YYYY-MM-DD), por orden de hora. */
export function deedsSince(s: GameState, since: string): Deed[] {
  const out: Deed[] = [];
  for (const x of s.sessions) {
    const day = dayKey(x.endedAt);
    if (day >= since && x.minutes >= 1) out.push({ id: `s:${x.id}`, kind: 'foco', day, min: minuteOf(x.endedAt), at: x.endedAt, value: Math.round(x.minutes), label: x.label || 'Deep Work' });
  }
  const names = new Map([...s.habits, ...(s.retiredHabits ?? [])].map((h) => [h.id, h.name]));
  for (const c of s.habitCompletions) {
    // Marcado otro día: no se sabe la hora, se pone a las 21:00.
    if (c.day >= since) out.push({ id: `h:${c.id}`, kind: 'habitos', day: c.day, min: dayKey(c.at) === c.day ? minuteOf(c.at) : 1260, at: c.at, value: HABIT_VALUE, label: names.get(c.habitId) ?? 'Hábito' });
  }
  for (const t of s.xp) {
    const day = t.source === 'quest' && t.amount > 0 ? dayKey(t.at) : '';
    if (day >= since && day) out.push({ id: `m:${t.id}`, kind: 'misiones', day, min: minuteOf(t.at), at: t.at, value: t.amount, label: t.label || 'Misión' });
  }
  out.sort((a, b) => (a.day === b.day ? a.min - b.min || a.at - b.at : a.day < b.day ? -1 : 1));
  const focus = new Map<string, number>();
  return out.filter((d) => {
    if (d.kind !== 'foco') return true;
    const used = focus.get(d.day) ?? 0;
    d.value = Math.min(d.value, FOCUS_DAY_CAP - used);
    focus.set(d.day, used + d.value);
    return d.value > 0;
  });
}

export function groupByDay(deeds: Deed[]): Map<string, Deed[]> {
  const out = new Map<string, Deed[]>();
  for (const d of deeds) out.set(d.day, [...(out.get(d.day) ?? []), d]);
  return out;
}
