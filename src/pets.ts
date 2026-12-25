// Mascotas (2026-12-25, pedido de Nicolas): salen de un huevo y crecen con tus días activos. Dan fuerza en los duelos.
// Solo se guarda qué día la adoptaste y su nombre; la etapa y el hambre se calculan de lo que haces. Nunca mueren.
import type { DuelStat, GameState } from './types';
import { dayKey, restingOn, shiftDay } from './game';
import { activeDays } from './decay';
import { LEAGUE_ORO, peakCups } from './cups';

export type PetId = 'buho' | 'lobo' | 'grifo' | 'dragon' | 'pegaso' | 'fenix';
export interface PetDef {
  id: PetId;
  name: string;
  stat: DuelStat | 'todo';
  lore: string;
}
export const PETS: PetDef[] = [
  { id: 'buho', name: 'Búho de Atenea', stat: 'foco', lore: 'Ve en la oscuridad lo que otros no aguantan mirar.' },
  { id: 'lobo', name: 'Lobo de Ares', stat: 'habitos', lore: 'Vuelve cada día. Sin excusas y a la misma hora.' },
  { id: 'grifo', name: 'Grifo de Apolo', stat: 'misiones', lore: 'Guarda tesoros: los que tú vas ganando.' },
  { id: 'dragon', name: 'Dragón de la Cólquide', stat: 'misiones', lore: 'Nunca duerme. Tú sí debes.' },
  { id: 'pegaso', name: 'Pegaso', stat: 'habitos', lore: 'Nació de Medusa y sube hasta el Olimpo.' },
  { id: 'fenix', name: 'Fénix', stat: 'todo', lore: 'Solo aparece ante quien ha caído y ha vuelto.' },
];
export const petDef = (id: string | undefined) => PETS.find((p) => p.id === id);

/** Los tres primeros huevos: eliges uno gratis; los otros dos se abren al ganar duelos. */
const STARTERS: PetId[] = ['buho', 'lobo', 'grifo'];
const wins = (s: GameState) => (s.duels ?? []).filter((d) => d.result?.won).length;
const relics = (s: GameState) => new Set((s.relicsSeen ?? []).map((r) => r.id)).size;

/** ¿Ha ganado a su Reflejo justo después de perder contra él? */
function cameBack(s: GameState): boolean {
  const list = (s.duels ?? []).filter((d) => d.kind === 'reflejo' && d.result);
  return list.some((d, i) => i > 0 && d.result!.won && !list[i - 1].result!.won);
}

/** Por qué no puedes adoptarla aún (null = su huevo es tuyo). */
export function petLock(s: GameState, id: PetId): string | null {
  const owned = s.pets ?? [];
  if (owned.some((p) => p.id === id)) return null;
  if (STARTERS.includes(id)) {
    const have = owned.filter((p) => STARTERS.includes(p.id as PetId)).length;
    if (have === 0) return null;
    const need = have === 1 ? 2 : 5;
    return wins(s) >= need ? null : `Gana ${need} duelos (${wins(s)}/${need})`;
  }
  if (id === 'dragon') return relics(s) >= 5 ? null : `Consigue 5 reliquias (${relics(s)}/5)`;
  if (id === 'pegaso') return peakCups(s) >= LEAGUE_ORO ? null : `Llega a la liga de Oro (${peakCups(s)}/${LEAGUE_ORO} copas)`;
  return cameBack(s) ? null : 'Pierde contra tu Reflejo y gánale en la revancha';
}

export function adoptPet(s: GameState, id: PetId, now: number): GameState {
  if ((s.pets ?? []).some((p) => p.id === id) || petLock(s, id)) return s;
  return { ...s, pets: [...(s.pets ?? []), { id, day: dayKey(now) }], loadout: { ...s.loadout, pet: id } };
}
export const namePet = (s: GameState, id: string, name: string): GameState => ({
  ...s, pets: (s.pets ?? []).map((p) => (p.id === id ? { ...p, name: name.trim().slice(0, 20) || undefined } : p)),
});

/** 0 huevo, 1 cría, 2 adulta, 3 mítica. */
export type Stage = 0 | 1 | 2 | 3;
export const STAGES: { name: string; days: number; bonus: number }[] = [
  { name: 'Huevo', days: 0, bonus: 0 },
  { name: 'Cría', days: 2, bonus: 2 },
  { name: 'Adulta', days: 14, bonus: 4 },
  { name: 'Mítica', days: 45, bonus: 6 },
];

export function petInfo(s: GameState, id: string | undefined, now: number) {
  const own = (s.pets ?? []).find((p) => p.id === id);
  const def = petDef(id);
  if (!own || !def) return null;
  const active = activeDays(s);
  const days = [...active].filter((d) => d >= own.day).length;
  let stage = 0 as Stage;
  while (stage < 3 && days >= STAGES[stage + 1].days) stage = (stage + 1) as Stage;
  const next = STAGES[stage + 1] ?? null;
  const today = dayKey(now);
  const yesterday = dayKey(shiftDay(now, -1));
  const resting = restingOn(s, today);
  // Un día sin hacer nada no pasa nada; a los dos, tiene hambre y no ayuda hasta que hagas algo.
  const hungry = stage > 0 && !resting && !active.has(today) && !active.has(yesterday) && !restingOn(s, yesterday);
  const bonus = hungry ? 0 : STAGES[stage].bonus;
  return { def, name: own.name || def.name, days, stage, next, hungry, resting, bonus, progress: next ? (days - STAGES[stage].days) / (next.days - STAGES[stage].days) : 1 };
}
export type PetInfo = NonNullable<ReturnType<typeof petInfo>>;

/** Fuerza que da: la suya en su especialidad, o la mitad en todo si es el Fénix. */
export function petBoost(p: Pick<PetInfo, 'def' | 'bonus'> | null): Record<DuelStat, number> {
  const out = { foco: 0, habitos: 0, misiones: 0 };
  if (!p) return out;
  if (p.def.stat === 'todo') return { foco: p.bonus / 2, habitos: p.bonus / 2, misiones: p.bonus / 2 };
  out[p.def.stat] = p.bonus;
  return out;
}
