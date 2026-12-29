// Panel de cierre del día: franja horaria en que se abre solo y qué le toca a cada paso.
// Reglas puras; la franja se guarda en este dispositivo (localStorage).
import type { CalendarEvent, GameState, Habit, Quest } from './types';
import { DEFAULT_SETTINGS, type HealthSettings } from './health';
import { dayLog, eventsOn, saveDayLog } from './life';
import { priorityIds, priorityQuests } from './priorities';
import { effectiveDeadline, hasOpenChildren } from './tree';
import { dayKey, habitsDue, pendingQuests, shiftDay } from './game';

/** `sleep`: por defecto, desde 1 h antes de dormir hasta 1 h antes de levantarte. Si no, las horas `from`–`to` que elijas. */
export interface CloseWindow { auto: boolean; sleep: boolean; from: number; to: number }
export const DEFAULT_WINDOW: CloseWindow = { auto: true, sleep: false, from: 20, to: 23 };
export const SLEEP_WINDOW: CloseWindow = { ...DEFAULT_WINDOW, sleep: true };
const KEY = 'excelsior:close-window';
const DISMISS_KEY = 'excelsior:close-dismissed';

export function loadWindow(): CloseWindow {
  try {
    const w = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (w && Number.isInteger(w.from) && Number.isInteger(w.to) && w.from >= 0 && w.from < 24 && w.to > 0 && w.to <= 24) return { auto: w.auto !== false, sleep: w.sleep === true, from: w.from, to: w.to };
  } catch { /* sin datos */ }
  return SLEEP_WINDOW;
}
export function saveWindow(w: CloseWindow) {
  try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* sin almacenamiento */ }
}
export const loadDismissed = (): string | null => { try { return localStorage.getItem(DISMISS_KEY); } catch { return null; } };
export function markDismissed(day: string) { try { localStorage.setItem(DISMISS_KEY, day); } catch { /* sin almacenamiento */ } }

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

/** La franja en minutos del día (desde, hasta). «hasta» menor que «desde» = cruza la medianoche. */
export function windowMinutes(w: CloseWindow, hs: Pick<HealthSettings, 'levantar' | 'horas'> = DEFAULT_SETTINGS): [number, number] {
  if (!w.sleep) return [w.from * 60, w.to * 60];
  const wake = mins(hs.levantar);
  const bed = (wake - Math.round(hs.horas * 60) + 2880) % 1440;
  return [(bed - 60 + 1440) % 1440, (wake - 60 + 1440) % 1440];
}

/** ¿Está la hora (en ms) dentro de la franja? */
export function inWindow(at: number, w: CloseWindow, hs?: Pick<HealthSettings, 'levantar' | 'horas'>): boolean {
  const d = new Date(at);
  const t = d.getHours() * 60 + d.getMinutes();
  const [from, to] = windowMinutes(w, hs);
  return from < to ? t >= from && t < to : t >= from || t < to;
}

/** El día que se cierra: si la franja cruza la medianoche y ya pasó, es el día anterior. Devuelve una marca de tiempo de ese día. */
export function closingRef(now: number, w: CloseWindow, hs?: Pick<HealthSettings, 'levantar' | 'horas'>): number {
  const d = new Date(now);
  const t = d.getHours() * 60 + d.getMinutes();
  const [from, to] = windowMinutes(w, hs);
  return from > to && t < to ? shiftDay(now, -1) : now;
}

/**
 * Con qué hora se apunta lo que completas al cerrar: ahora mismo o, si ya es otro día, el final del día que cierras.
 * Así cuenta para ese día (XP, informe, Las 3) y una misión que se repite vuelve cuando toca.
 */
export function closeStamp(ref: number, now: number): number {
  return dayKey(ref) === dayKey(now) ? now : new Date(ref).setHours(23, 59, 0, 0);
}

export const dayClosed = (s: GameState, day: string) => !!dayLog(s, day)?.closedAt;

/** Se abre solo: dentro de la franja, si ese día no está cerrado ni lo descartaste. */
export function shouldAutoOpen(s: GameState, now: number, w: CloseWindow, dismissed: string | null, hs?: Pick<HealthSettings, 'levantar' | 'horas'>): boolean {
  const day = dayKey(closingRef(now, w, hs));
  return w.auto && inWindow(now, w, hs) && !dayClosed(s, day) && dismissed !== day;
}

/** Misiones que quedan abiertas hoy: Las 3 de hoy sin hacer y lo que vence hoy o antes (con su fecha o la de la misión de la que cuelga). Solo hojas. */
export function pendingToday(s: GameState, now: number): Quest[] {
  const day = dayKey(now);
  const ids = new Set(priorityIds(s, dayKey(shiftDay(now, 1)))); // lo que ya pasaste a mañana no se vuelve a pedir
  const out: Quest[] = [];
  for (const q of [...priorityQuests(s, day), ...pendingQuests(s, now).filter((x) => (effectiveDeadline(s, x) ?? '9999') <= day)]) {
    if (q.completedAt || ids.has(q.id) || hasOpenChildren(s, q.id)) continue;
    ids.add(q.id);
    out.push(q);
  }
  return out.slice(0, 8);
}

/** Hábitos de hoy que se marcan a mano: los diarios y los semanales aún sin cumplir (o marcados hoy). */
export function habitsToClose(s: GameState, now: number): Habit[] {
  return habitsDue(s, now).filter((h) => !h.system);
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

const UNLOCK_KEY = 'excelsior:close-unlocked';
/** Botón temporal de prueba: deja salir de la pantalla del reloj durante esta sesión. */
export const loadUnlocked = (): string | null => { try { return sessionStorage.getItem(UNLOCK_KEY); } catch { return null; } };
export function markUnlocked(day: string) { try { sessionStorage.setItem(UNLOCK_KEY, day); } catch { /* sin almacenamiento */ } }

/** Día cerrado y aún dentro de la franja: la app se queda en el reloj hasta que acabe. */
export function isLocked(s: GameState, now: number, w: CloseWindow, unlocked: string | null, hs?: Pick<HealthSettings, 'levantar' | 'horas'>): boolean {
  const day = dayKey(closingRef(now, w, hs));
  return w.auto && inWindow(now, w, hs) && dayClosed(s, day) && unlocked !== day;
}
