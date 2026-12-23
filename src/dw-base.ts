// Deep Work de esta semana frente a tu base: la media de las 4 semanas completas anteriores.
import type { GameState } from './types';
import { dayKey, shiftDay } from './game';
import { weekStart } from './summary';

export const BASE_WEEKS = 4;

/** null hasta que haya al menos una semana completa anterior desde tu primera sesión. */
export function deepWorkVsBase(s: GameState, now: number): { week: number; base: number } | null {
  if (!s.sessions.length) return null;
  const monday = weekStart(now);
  const first = weekStart(Math.min(...s.sessions.map((x) => x.endedAt)));
  const starts = Array.from({ length: BASE_WEEKS }, (_, i) => dayKey(shiftDay(monday, -7 * (i + 1)))).filter((d) => d >= dayKey(first));
  if (!starts.length) return null;
  const from = starts[starts.length - 1];
  const thisWeek = dayKey(monday);
  let week = 0;
  let before = 0;
  for (const x of s.sessions) {
    const d = dayKey(x.endedAt);
    if (d >= thisWeek) week += x.minutes;
    else if (d >= from) before += x.minutes;
  }
  return { week, base: Math.round(before / starts.length) };
}
