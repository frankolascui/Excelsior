// «A su hora»: cruza los bloques del calendario con el inicio real del Deep Work.
// Un bloque se cumple a su hora si empiezas una sesión entre 10 min antes y 10 min después de su hora.
import type { CalendarEvent, GameState } from './types';
import { dayKey } from './game';
import { eventsOn } from './life';

export const ON_TIME_MARGIN_MIN = 10;

export type BlockStatus = 'next' | 'now' | 'late' | 'on-time' | 'late-start';

export interface BlockCheck {
  event: CalendarEvent;
  startAt: number;
  status: BlockStatus;
}

/** Marca de tiempo del inicio de un bloque (día YYYY-MM-DD + hora HH:MM, hora local). */
export function blockStart(day: string, time: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min).getTime();
}

function addDay(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n).getTime());
}

/** Bloques con hora de un día y su estado según el Deep Work que empezaste. */
export function checkBlocks(s: GameState, day: string, now: number): BlockCheck[] {
  const margin = ON_TIME_MARGIN_MIN * 60_000;
  return eventsOn(s, day)
    .filter((e) => e.kind === 'bloque' && !!e.time)
    .map((event) => {
      const startAt = blockStart(day, event.time as string);
      const sessions = s.sessions.filter((x) => x.startedAt >= startAt - margin && x.startedAt <= startAt + 60 * 60_000);
      let status: BlockStatus;
      if (sessions.some((x) => x.startedAt <= startAt + margin)) status = 'on-time';
      else if (sessions.length > 0) status = 'late-start';
      else if (now < startAt - margin) status = 'next';
      else if (now <= startAt + margin) status = 'now';
      else status = 'late';
      return { event, startAt, status };
    });
}

/** Últimos 7 días (hoy incluido): bloques ya pasados y cuántos empezaste a su hora. */
export function onTimeWeek(s: GameState, now: number): { onTime: number; total: number } {
  let onTime = 0;
  let total = 0;
  const today = dayKey(now);
  for (let i = 0; i < 7; i++) {
    const day = addDay(today, -i);
    for (const c of checkBlocks(s, day, now)) {
      if (c.status === 'next' || c.status === 'now') continue; // aún no se ha pasado
      total++;
      if (c.status === 'on-time') onTime++;
    }
  }
  return { onTime, total };
}
