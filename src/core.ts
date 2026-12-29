// Reglas pequeñas del núcleo (Hoy, hábitos, reinos) que no encajan en game.ts.
import type { DeepWorkSession, GameState } from './types';
import { dayKey, restingOn, shiftDay, XP_RULES } from './game';
import { activeDays } from './decay';

/**
 * Días seguidos con algo hecho: XP (salvo el de admin), un hábito marcado o una sesión, aunque el tope del día ya no dé XP. Cuenta hasta hoy; si hoy aún no has hecho nada,
 * la racha de ayer sigue viva hasta medianoche.
 */
export function activeDayStreak(s: GameState, now: number): { days: number; today: boolean } {
  const active = activeDays(s);
  const today = active.has(dayKey(now));
  let days = 0;
  // los días de «Modo descanso» sin nada hecho ni suman ni rompen
  for (let i = today ? 0 : 1; i < 3650; i++) {
    const day = dayKey(shiftDay(now, -i));
    if (active.has(day)) days++;
    else if (!restingOn(s, day)) break;
  }
  return { days, today };
}

// ---------- Corregir una sesión de Deep Work ----------

/** Lo que midió el reloj: la corrección nunca puede dar más foco ni terminar más tarde que eso. */
export function sessionMeasured(x: DeepWorkSession): { minutes: number; endedAt: number } {
  return x.measured ?? { minutes: x.minutes, endedAt: x.endedAt };
}

/** «HH:MM» → la primera vez que el reloj marca esa hora desde que empezó la sesión (puede ser al día siguiente). */
export function sessionEndAt(x: DeepWorkSession, time: string): number {
  const [h, m] = time.split(':').map(Number);
  const d = new Date(x.startedAt);
  d.setHours(h, m, 0, 0);
  let at = d.getTime();
  if (at < x.startedAt) at = new Date(shiftDay(at, 1)).setHours(h, m, 0, 0);
  // el mismo minuto en que se paró (o se corrigió) es ese instante exacto, con sus segundos
  const exact = [x.endedAt, sessionMeasured(x).endedAt].find((t) => Math.floor(t / 60_000) === at / 60_000);
  return exact ?? at;
}

/** Foco que cabe si la sesión terminó en `endedAt`: lo medido, sin pasarse del tiempo entre inicio y fin (menos descansos y distracciones). */
export function focusForEnd(x: DeepWorkSession, endedAt: number): number {
  const span = Math.floor((endedAt - x.startedAt) / 60_000) - (x.breakMinutes ?? 0) - (x.distractionMinutes ?? 0);
  return Math.max(1, Math.min(sessionMeasured(x).minutes, span));
}

/**
 * Corrige una sesión que se quedó encendida: hora de fin y minutos de foco. Solo puede quitar tiempo
 * (lo medido es el tope, así no se inflan sesiones) y rehace el XP de esa sesión, fechado al nuevo fin.
 */
export function editSession(s: GameState, id: string, patch: { endedAt: number; minutes: number }): GameState {
  const x = s.sessions.find((y) => y.id === id);
  if (!x) return s;
  const measured = sessionMeasured(x);
  const endedAt = Math.max(x.startedAt + 60_000, Math.min(measured.endedAt, patch.endedAt));
  const room = Math.max(1, Math.floor((endedAt - x.startedAt) / 60_000));
  const minutes = Math.max(1, Math.min(measured.minutes, room, Math.round(patch.minutes)));
  if (endedAt === x.endedAt && minutes === x.minutes) return s;
  const next: DeepWorkSession = { ...x, endedAt, minutes, measured };
  return {
    ...s,
    sessions: s.sessions.map((y) => (y.id === id ? next : y)),
    xp: s.xp.map((t) => (t.source === 'deepwork' && t.sourceId === id
      ? { ...t, at: endedAt, amount: minutes * XP_RULES.deepWorkPerMinute }
      : t)),
  };
}

/**
 * «¿Te distrajiste?» al terminar: los minutos que digas pasan del foco a la distracción (y su XP se quita).
 * Se puede cambiar después: siempre se parte del foco que había antes de decirlo. Deja al menos 1 min de foco.
 */
export function reportDistraction(s: GameState, id: string, minutes: number): { state: GameState; xp: number } {
  const x = s.sessions.find((y) => y.id === id);
  if (!x) return { state: s, xp: 0 };
  const prev = x.distractionReported ?? 0;
  const gross = x.minutes + prev;
  const d = Math.max(0, Math.min(gross - 1, Math.round(minutes) || 0));
  if (d === prev) return { state: s, xp: 0 };
  const focus = gross - d;
  const distractionMinutes = Math.max(0, (x.distractionMinutes ?? 0) - prev + d);
  const distractions = Math.max(0, (x.distractions ?? 0) - (prev > 0 ? 1 : 0) + (d > 0 ? 1 : 0));
  const next: DeepWorkSession = {
    ...x,
    minutes: focus,
    distractionMinutes,
    distractions,
    distractionReported: d,
    focusPct: Math.round((focus / (focus + distractionMinutes || 1)) * 100),
    ...(x.measured ? { measured: { ...x.measured, minutes: Math.max(1, x.measured.minutes - (d - prev)) } } : {}),
  };
  if (!d) delete next.distractionReported;
  const state: GameState = {
    ...s,
    sessions: s.sessions.map((y) => (y.id === id ? next : y)),
    xp: s.xp.map((t) => (t.source === 'deepwork' && t.sourceId === id
      ? { ...t, amount: focus * XP_RULES.deepWorkPerMinute }
      : t)),
  };
  return { state, xp: (focus - x.minutes) * XP_RULES.deepWorkPerMinute };
}

/** Borra una sesión (p. ej. la empezaste sin querer) y el XP que dio. */
export function deleteSession(s: GameState, id: string): GameState {
  return {
    ...s,
    sessions: s.sessions.filter((x) => x.id !== id),
    xp: s.xp.filter((t) => !(t.source === 'deepwork' && t.sourceId === id)),
  };
}
