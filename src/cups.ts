// Copas y ligas de la Arena: suben al ganar duelos y bajan un poco al perder (nunca de 0).
import type { GameState } from './types';

export const LEAGUE_ORO = 250;
export const LEAGUES = [
  { min: 0, name: 'Bronce', color: '#cd8a4b' },
  { min: 100, name: 'Plata', color: '#b9c4d6' },
  { min: LEAGUE_ORO, name: 'Oro', color: '#f5c542' },
  { min: 450, name: 'Platino', color: '#6fe3d2' },
  { min: 700, name: 'Diamante', color: '#7cb8ff' },
  { min: 1000, name: 'Olimpo', color: '#d9a7ff' },
];
export function league(n: number) {
  let i = 0;
  while (i + 1 < LEAGUES.length && n >= LEAGUES[i + 1].min) i++;
  const next = LEAGUES[i + 1] ?? null;
  return { ...LEAGUES[i], index: i, next, progress: next ? (n - LEAGUES[i].min) / (next.min - LEAGUES[i].min) : 1 };
}

function walk(s: GameState): { now: number; peak: number } {
  let now = 0;
  let peak = 0;
  for (const d of s.duels ?? []) if (d.result) { now = Math.max(0, now + d.result.cups); peak = Math.max(peak, now); }
  return { now, peak };
}
export const cups = (s: GameState): number => walk(s).now;
/** Lo más alto que has llegado: es lo que abre mascotas y títulos, y no se pierde. */
export const peakCups = (s: GameState): number => walk(s).peak;
