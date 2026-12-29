// Tablón de encargos: reparte las misiones de primer nivel en tres franjas según su impacto.
// Arrastrar una tarjeta a otra franja cambia el impacto (setQuestImpact); no hay estado propio.
import type { GameState, Impact, Quest } from './types';
import { impactOf, questXp } from './game';
import { descendants, effectiveDeadline } from './tree';

export const BAND_ORDER: Impact[] = ['alto', 'medio', 'bajo'];
export const BANDS: Record<Impact, { title: string; hint: string }> = {
  alto: { title: 'Encargos de honor', hint: 'importante' },
  medio: { title: 'Encargos del reino', hint: 'normal' },
  bajo: { title: 'Encargos menores', hint: 'sin prisa' },
};
/** Menores visibles antes de plegar el resto. */
export const MINOR_VISIBLE = 3;

export type SealTone = 'rose' | 'amber' | 'none';
export interface Seal { label: string; tone: SealTone; days: number }

const DAY_MS = 86_400_000;

/** Días hasta la fecha límite (YYYY-MM-DD local); negativo si venció. */
export function daysLeft(deadline: string, now: number): number {
  const [y, m, d] = deadline.split('-').map(Number);
  const t0 = new Date(now); t0.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d).getTime() - t0.getTime()) / DAY_MS);
}

/** Sello de fecha: rosa si vence en ≤2 días (o ya venció), ámbar si vence pronto (≤7), sin sello si no. */
export function sealFor(deadline: string | undefined, now: number): Seal | null {
  if (!deadline) return null;
  const days = daysLeft(deadline, now);
  if (days > 7) return null;
  const label = days < 0 ? 'Vencida' : days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : `${days} días`;
  return { label, days, tone: days <= 2 ? 'rose' : 'amber' };
}

/** `step` = la submisión de hoy de un camino aceptado: la tarjeta la enseña y la marca a ella. */
export interface Card { quest: Quest; seal: Seal | null; xp: number; subs: number; step?: Quest; deadline?: string }

/** Fecha que ordena un encargo: la más cercana entre la suya, la heredada y la de sus submisiones pendientes. */
export function boardDeadline(s: GameState, q: Quest): string | undefined {
  return [effectiveDeadline(s, q), ...descendants(s, q.id).filter((d) => !d.completedAt).map((d) => d.deadline)]
    .filter((d): d is string => !!d).sort()[0];
}

/** Franjas con sus tarjetas: primero lo que vence antes; sin fecha al final. */
export function boardBands(s: GameState, roots: Quest[], now: number, stepOf: (q: Quest) => Quest | undefined = () => undefined): Record<Impact, Card[]> {
  const out: Record<Impact, Card[]> = { alto: [], medio: [], bajo: [] };
  for (const q of roots) {
    const step = stepOf(q);
    const dl = boardDeadline(s, q);
    out[impactOf(q)].push({
      quest: q, seal: sealFor(dl, now), xp: questXp(step ?? q), step, deadline: dl,
      subs: step ? 0 : s.quests.filter((x) => x.parentId === q.id && !x.completedAt).length,
    });
  }
  for (const k of BAND_ORDER) {
    out[k].sort((a, b) => (a.deadline ?? '9999').localeCompare(b.deadline ?? '9999') || a.quest.createdAt - b.quest.createdAt);
  }
  return out;
}

/** Franja contigua (−1 sube importancia, +1 la baja); null en los extremos. */
export function shiftBand(from: Impact, step: -1 | 1): Impact | null {
  return BAND_ORDER[BAND_ORDER.indexOf(from) + step] ?? null;
}

/** Guarda la descripción del encargo (máx. 600 caracteres); vacía la borra. */
export function setQuestDescription(s: GameState, id: string, text: string): GameState {
  const clean = text.trim().slice(0, 600);
  return { ...s, quests: s.quests.map((q) => {
    if (q.id !== id) return q;
    const { description: _old, ...rest } = q;
    return clean ? { ...rest, description: clean } : rest;
  }) };
}
