// «A su hora»: cruza los bloques del calendario con el inicio real del Deep Work.
// Un bloque se cumple a su hora si empiezas una sesión entre 10 min antes y 10 min después de su hora.
import type { CalendarEvent, GameState } from './types';
import { dayKey, restingOn } from './game';
import { blockItems, deleteSeries, eventSpan, eventsOn, fromMin, moveEvent } from './life';

export const ON_TIME_MARGIN_MIN = 10;

export type BlockStatus = 'next' | 'now' | 'late' | 'on-time' | 'late-start' | 'done';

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

/** Todo lo que lleva dentro está hecho: el bloque ya no te pide nada, aunque no usaras el temporizador. */
function allDone(s: GameState, event: CalendarEvent, day: string): boolean {
  const items = blockItems(s, event, day);
  return items.length > 0 && items.every((x) => x.done);
}

const blockEnd = (b: BlockCheck) => blockStart(b.event.day, '00:00') + (eventSpan(b.event)?.[1] ?? 0) * 60_000;

/** El bloque que enseña Hoy: el de ahora; si no, uno atrasado que aún no ha terminado; el próximo; o el último que se pasó. */
export function currentBlock(blocks: BlockCheck[], now: number): BlockCheck | undefined {
  const late = blocks.filter((b) => b.status === 'late');
  return blocks.find((b) => b.status === 'now')
    ?? late.filter((b) => blockEnd(b) > now).at(-1)
    ?? blocks.find((b) => b.status === 'next')
    ?? late.at(-1);
}

/** Bloques con hora de un día y su estado según el Deep Work que empezaste. */
export function checkBlocks(s: GameState, day: string, now: number): BlockCheck[] {
  const margin = ON_TIME_MARGIN_MIN * 60_000;
  return eventsOn(s, day)
    .filter((e) => e.kind === 'bloque' && !!e.time)
    .map((event) => {
      const startAt = blockStart(day, event.time as string);
      // La sesión en marcha también cuenta: si no, el bloque sale «tarde» mientras lo estás haciendo.
      const started = s.activeTimer ? [...s.sessions, { startedAt: s.activeTimer.startedAt }] : s.sessions;
      const sessions = started.filter((x) => x.startedAt >= startAt - margin && x.startedAt <= startAt + 60 * 60_000);
      let status: BlockStatus;
      if (sessions.some((x) => x.startedAt <= startAt + margin)) status = 'on-time';
      else if (sessions.length > 0) status = 'late-start';
      else if (allDone(s, event, day)) status = 'done';
      else if (now < startAt - margin) status = 'next';
      else if (now <= startAt + margin) status = 'now';
      else status = 'late';
      return { event, startAt, status };
    });
}

/** Últimos 7 días (hoy incluido): bloques ya pasados y cuántos empezaste a su hora. Los días de descanso no cuentan. */
export function onTimeWeek(s: GameState, now: number): { onTime: number; total: number } {
  let onTime = 0;
  let total = 0;
  const today = dayKey(now);
  for (let i = 0; i < 7; i++) {
    const day = addDay(today, -i);
    if (restingOn(s, day)) continue;
    for (const c of checkBlocks(s, day, now)) {
      if (c.status === 'next' || c.status === 'now' || c.status === 'done') continue; // aún no se ha pasado, o se hizo sin temporizador
      total++;
      if (c.status === 'on-time') onTime++;
    }
  }
  return { onTime, total };
}

// ---------- Imprevistos: ajustar los bloques de hoy sobre la marcha ----------

/** Bloques de hoy que aún no has empezado. */
export function pendingBlocks(s: GameState, now: number): BlockCheck[] {
  return checkBlocks(s, dayKey(now), now).filter((b) => b.status === 'next' || b.status === 'now' || b.status === 'late');
}

const LAST_START = 23 * 60 + 45;

/**
 * Nueva hora de un bloque atrasado `delta` minutos, con la misma duración. Si su hora ya pasó, se cuenta desde ahora
 * (redondeado a 5 min). `null` si ya no cabe hoy.
 */
export function delayedTime(ev: CalendarEvent, delta: number, now: number): { time: string; end: string } | null {
  const span = eventSpan(ev);
  if (!span) return null;
  const d = new Date(now);
  const nowMin = Math.ceil((d.getHours() * 60 + d.getMinutes()) / 5) * 5;
  const start = Math.max(span[0], nowMin) + delta;
  if (start > LAST_START) return null;
  return { time: fromMin(start), end: fromMin(Math.min(start + span[1] - span[0], 23 * 60 + 59)) };
}

/** Atrasa un bloque. Si se repite, solo cambia hoy. */
export function delayBlock(s: GameState, ev: CalendarEvent, delta: number, now: number): GameState {
  const to = delayedTime(ev, delta, now);
  return to ? moveEvent(s, ev, { day: ev.day, ...to }, now) : s;
}

/** Atrasa todo lo que queda: los bloques que aún no han terminado. */
export function delayRest(s: GameState, delta: number, now: number): GameState {
  return restBlocks(s, now).reduce((acc, ev) => delayBlock(acc, ev, delta, now), s);
}

export function restBlocks(s: GameState, now: number): CalendarEvent[] {
  return pendingBlocks(s, now)
    .filter((b) => blockEnd(b) > now)
    .map((b) => b.event);
}

/** Pasa el bloque a mañana, a la misma hora. */
export function blockToTomorrow(s: GameState, ev: CalendarEvent, now: number): GameState {
  return moveEvent(s, ev, { day: addDay(ev.day, 1), time: ev.time as string, end: ev.end ?? '' }, now);
}

/** Quita el bloque solo hoy. */
export function cancelBlock(s: GameState, ev: CalendarEvent): GameState {
  return deleteSeries(s, ev.id, ev.day, 'one');
}
