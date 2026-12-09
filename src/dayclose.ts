// Panel de cierre del día: franja horaria en que se abre solo y qué le toca a cada paso.
// Reglas puras; la franja se guarda en este dispositivo (localStorage).
import type { CalendarEvent, GameState, Habit, Quest } from './types';
import { dayLog, eventsOn, saveDayLog } from './life';
import { priorityQuests } from './priorities';
import { hasOpenChildren } from './tree';
import { dayKey, habitSatisfied, isHabitDone, shiftDay } from './game';

export interface CloseWindow { auto: boolean; from: number; to: number }
export const DEFAULT_WINDOW: CloseWindow = { auto: true, from: 20, to: 23 };
const KEY = 'excelsior:close-window';
const DISMISS_KEY = 'excelsior:close-dismissed';

export function loadWindow(): CloseWindow {
  try {
    const w = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (w && Number.isInteger(w.from) && Number.isInteger(w.to) && w.from >= 0 && w.from < 24 && w.to > 0 && w.to <= 24) return { auto: w.auto !== false, from: w.from, to: w.to };
  } catch { /* sin datos */ }
  return DEFAULT_WINDOW;
}
export function saveWindow(w: CloseWindow) {
  try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* sin almacenamiento */ }
}
export const loadDismissed = (): string | null => { try { return localStorage.getItem(DISMISS_KEY); } catch { return null; } };
export function markDismissed(day: string) { try { localStorage.setItem(DISMISS_KEY, day); } catch { /* sin almacenamiento */ } }

/** ¿Está la hora dentro de la franja? Si «hasta» es menor que «desde», la franja cruza la medianoche. */
export function inWindow(hour: number, w: CloseWindow): boolean {
  return w.from < w.to ? hour >= w.from && hour < w.to : hour >= w.from || hour < w.to;
}

export const dayClosed = (s: GameState, day: string) => !!dayLog(s, day)?.closedAt;

/** Se abre solo: dentro de la franja, si hoy no está cerrado ni lo descartaste. */
export function shouldAutoOpen(s: GameState, now: number, w: CloseWindow, dismissed: string | null): boolean {
  const day = dayKey(now);
  return w.auto && inWindow(new Date(now).getHours(), w) && !dayClosed(s, day) && dismissed !== day;
}

/** Misiones que quedan abiertas hoy: Las 3 de hoy sin hacer y lo que vence hoy o antes. Solo hojas. */
export function pendingToday(s: GameState, now: number): Quest[] {
  const day = dayKey(now);
  const ids = new Set<string>();
  const out: Quest[] = [];
  for (const q of [...priorityQuests(s, day), ...s.quests.filter((x) => x.deadline && x.deadline <= day)]) {
    if (q.completedAt || ids.has(q.id) || hasOpenChildren(s, q.id)) continue;
    ids.add(q.id);
    out.push(q);
  }
  return out.slice(0, 8);
}

/** Hábitos de hoy que se marcan a mano: los diarios y los semanales aún sin cumplir (o marcados hoy). */
export function habitsToClose(s: GameState, now: number): Habit[] {
  const day = dayKey(now);
  return s.habits.filter((h) => !h.system && (h.frequency !== 'weekly' || isHabitDone(s, h.id, day) || !habitSatisfied(s, h, now)));
}

/** Calendario de mañana. */
export function tomorrowEvents(s: GameState, now: number): CalendarEvent[] {
  return eventsOn(s, dayKey(shiftDay(now, 1))).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
}

/** Guarda lo escrito y marca el día como cerrado. */
export function closeDay(s: GameState, patch: { advanced?: string; thanks?: string; improve?: string }, now: number): GameState {
  const clean = (t?: string) => t?.trim() || undefined;
  return saveDayLog(s, { advanced: clean(patch.advanced), thanks: clean(patch.thanks), improve: clean(patch.improve), closedAt: now }, now);
}

/** El bloque del calendario de ese día que lleva esta misión dentro (si lo hay). */
export function blockOf(s: GameState, questId: string, day: string): CalendarEvent | undefined {
  return eventsOn(s, day).find((e) => e.tasks?.some((t) => t.kind === 'quest' && t.id === questId));
}

/** Suma una hora a «HH:MM» (tope 23:59). */
export function plusHour(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return h >= 23 ? '23:59' : `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
