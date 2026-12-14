// Las cuatro medidas de progreso (sustituyen a los atributos, 2026-12-14): Títulos, Social, Deep Work y Salud.
// Todas se calculan de datos que ya existen; no hay XP propio ni transacciones nuevas.
import type { GameState } from './types';
import { avatarInfo } from './avatars';
import { constantWeeks } from './health';

/** Nivel con curva k·L·(L−1): el nivel L empieza en k·L·(L−1). */
function curve(value: number, k: number) {
  const req = (l: number) => k * l * (l - 1);
  let level = 1;
  while (req(level + 1) <= value) level++;
  const current = value - req(level);
  const needed = req(level + 1) - req(level);
  return { level, current, needed, progress: current / needed };
}

/** Nivel social: XP de gremio ya cobrado. Solo sube desde Social; no bloquea ningún título. */
export function socialLevel(s: GameState) {
  const xp = s.xp.reduce((n, t) => n + (t.source === 'guild' ? t.amount : 0), 0);
  return { ...curve(xp, 25), value: xp, unit: 'XP de gremio' };
}

/** Nivel de Deep Work: horas de foco totales (Nv 2 a las 10 h, Nv 3 a las 30 h, Nv 5 a las 100 h). */
export function deepWorkLevel(s: GameState) {
  const hours = s.sessions.reduce((n, x) => n + x.minutes, 0) / 60;
  return { ...curve(hours, 5), value: hours, unit: 'h de foco' };
}

/** Nivel de Salud: semanas constantes del Reino de la Salud (Nv 2 a las 2 semanas, Nv 3 a las 6, Nv 5 a las 20). */
export function healthLevel(s: GameState) {
  const weeks = constantWeeks(s).length;
  return { ...curve(weeks, 1), value: weeks, unit: 'semanas constantes' };
}

export function measures(s: GameState, now: number) {
  return { title: avatarInfo(s, now).current, social: socialLevel(s), deepWork: deepWorkLevel(s), health: healthLevel(s) };
}
