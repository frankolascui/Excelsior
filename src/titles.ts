// Títulos con rareza y poder (2026-12-25): cada uno se gana con una hazaña, se equipa y da fuerza en los duelos.
// Los del Camino del héroe (Aprendiz, Iniciado…) son tu rango y van aparte. Los de trofeos sociales también valen aquí.
import type { DuelStat, GameState } from './types';
import type { IconName } from './icon-data';
import { unlockedTitles } from './trophies';
import { LEAGUE_ORO, peakCups } from './cups';
import { kingdomProgress } from './kingdoms';
import { STAGES } from './pets';
import { activeDays } from './decay';

export type Rarity = 'comun' | 'raro' | 'epico' | 'legendario';
export const RARITY: Record<Rarity, { name: string; color: string }> = {
  comun: { name: 'Común', color: '#9fb0c6' },
  raro: { name: 'Raro', color: '#4fa8ff' },
  epico: { name: 'Épico', color: '#b77bff' },
  legendario: { name: 'Legendario', color: '#ffb02e' },
};

export interface TitleDef {
  name: string;
  group: string;
  icon: IconName;
  rarity: Rarity;
  stat: DuelStat | 'todo';
  bonus: number;
  /** Lo que hay que hacer: «{n} h de Deep Work». */
  goal: string;
  need: number;
  metric: keyof Metrics;
}

interface Metrics { hours: number; habits: number; quests: number; relics: number; reflex: number; ghosts: number; cups: number; villas: number; petDays: number }

function measure(s: GameState): Metrics {
  const won = (k: string) => (s.duels ?? []).filter((d) => d.kind === k && d.result?.won).length;
  const active = (s.pets ?? []).length ? activeDays(s) : new Set<string>();
  return {
    hours: Math.floor(s.sessions.reduce((n, x) => n + x.minutes, 0) / 60),
    habits: s.habitCompletions.length,
    quests: s.quests.filter((q) => q.completedAt && !q.id.startsWith('pz:built:')).length,
    relics: (s.relicsSeen ?? []).length,
    reflex: won('reflejo'),
    ghosts: won('fantasma'),
    cups: peakCups(s),
    villas: s.kingdoms.filter((k) => kingdomProgress(s, k.id).built >= 3).length,
    petDays: Math.max(0, ...(s.pets ?? []).map((p) => [...active].filter((d) => d >= p.day).length)),
  };
}

const line = (group: string, icon: IconName, stat: TitleDef['stat'], metric: keyof Metrics, goal: string, steps: [string, number, Rarity, number][]): TitleDef[] =>
  steps.map(([name, need, rarity, bonus]) => ({ name, group, icon, rarity, stat, bonus, goal: goal.replace('{n}', String(need)), need, metric }));

export const TITLES: TitleDef[] = [
  ...line('Foco', 'hourglass', 'foco', 'hours', '{n} h de Deep Work', [
    ['Mente despierta', 10, 'comun', 2], ['Filo sereno', 50, 'raro', 3], ['Maestro del silencio', 150, 'epico', 5], ['El que no parpadea', 400, 'legendario', 8]]),
  ...line('Constancia', 'flame', 'habitos', 'habits', '{n} hábitos cumplidos', [
    ['Constante', 50, 'comun', 2], ['Relojero', 250, 'raro', 3], ['Inquebrantable', 800, 'epico', 5], ['Voluntad de hierro', 2000, 'legendario', 8]]),
  ...line('Tablón', 'scroll', 'misiones', 'quests', '{n} misiones completadas', [
    ['Cumplidor', 25, 'comun', 2], ['Cazador de encargos', 100, 'raro', 3], ['Mano del destino', 300, 'epico', 5], ['Leyenda del Tablón', 800, 'legendario', 8]]),
  ...line('Reflejo', 'spartan-helmet', 'todo', 'reflex', 'Vence {n} veces a tu Reflejo', [
    ['Más que ayer', 1, 'raro', 1], ['Rompespejos', 5, 'epico', 3], ['Mi mejor versión', 15, 'legendario', 5]]),
  ...line('Bestias', 'dragon-head', 'todo', 'relics', 'Consigue {n} reliquias', [
    ['Matabestias', 3, 'raro', 1], ['Portador de reliquias', 8, 'epico', 3], ['Azote del Olimpo', 15, 'legendario', 5]]),
  ...line('Arena', 'crossed-swords', 'todo', 'cups', 'Llega a {n} copas', [
    ['Gladiador', LEAGUE_ORO, 'epico', 2], ['Campeón del Olimpo', 1000, 'legendario', 5]]),
  ...line('Rivales', 'users', 'todo', 'ghosts', 'Vence a {n} fantasmas de amigos', [
    ['Cazafantasmas', 3, 'raro', 1], ['Rival a batir', 15, 'epico', 3]]),
  ...line('Reinos', 'castle', 'misiones', 'villas', '{n} reinos o ciudades en Villa o más', [
    ['Señor de villas', 3, 'raro', 3], ['Rey de reyes', 10, 'legendario', 7]]),
  ...line('Mascotas', 'eagle', 'habitos', 'petDays', 'Una mascota mítica ({n} días activos juntos)', [
    ['Alma gemela', STAGES[3].days, 'epico', 5]]),
];

/** Títulos de trofeos sociales: raros, y épica la corona de la semana. */
function social(name: string): TitleDef {
  const epic = /Corona|MVP|Excusas|hueste/.test(name);
  return { name, group: 'Con otros', icon: 'medal', rarity: epic ? 'epico' : 'raro', stat: 'todo', bonus: epic ? 2 : 1, goal: 'Trofeo social', need: 1, metric: 'ghosts' };
}

export interface TitleRow { def: TitleDef; have: number; owned: boolean }

export function titleRows(s: GameState): TitleRow[] {
  const m = measure(s);
  return [
    ...TITLES.map((def) => ({ def, have: m[def.metric], owned: m[def.metric] >= def.need })),
    ...unlockedTitles(s).map((t) => ({ def: social(t), have: 1, owned: true })),
  ];
}

export const titleDef = (name: string | null | undefined): TitleDef | null => (name ? TITLES.find((t) => t.name === name) ?? social(name) : null);
/** El título que llevas puesto, si sigue siendo tuyo. */
export function equippedTitle(s: GameState): TitleDef | null {
  return s.title ? titleRows(s).find((r) => r.def.name === s.title && r.owned)?.def ?? null : null;
}
export function wearTitle(s: GameState, name: string | null): GameState {
  if (name !== null && !titleRows(s).some((r) => r.def.name === name && r.owned)) return s;
  return { ...s, title: name };
}
export function titleBoost(t: TitleDef | null): Record<DuelStat, number> {
  const on = (k: DuelStat) => (t && (t.stat === 'todo' || t.stat === k) ? t.bonus : 0);
  return { foco: on('foco'), habitos: on('habitos'), misiones: on('misiones') };
}
/** El siguiente título que tienes más cerca. */
export function nextTitle(s: GameState): TitleRow | null {
  return titleRows(s).filter((r) => !r.owned).sort((a, b) => b.have / b.def.need - a.have / a.def.need)[0] ?? null;
}
