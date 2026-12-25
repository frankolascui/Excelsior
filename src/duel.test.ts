import { describe, expect, it } from 'vitest';
import { createProfile, dayKey, emptyState, xpForLevel } from './game';
import { AVATARS, avatarInfo, avatarRequirements, ensureAscended, requirementStatus } from './avatars';
import {
  arenaCard, bestMarks, duelStatus, FORCE_MAX, forceOf, ghostPace, guardOf, missing, needOf, placeBet, reflection, reflectionTargets, RELICS,
  settleDuels, startGhost, startReflection, surrender,
} from './duel';
import { BOSS_TEMPLATES } from './bosses';
import { coinBalance } from './economy';
import { cups, league } from './cups';
import { adoptPet, petInfo, petLock } from './pets';
import { equippedTitle, TITLES, titleRows, wearTitle } from './titles';
import { mergeStates } from './merge';
import type { DuelStat, GameState } from './types';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 1, 10).getTime();
let n = 0;
const focus = (s: GameState, at: number, minutes: number): GameState => ({ ...s, sessions: [...s.sessions, { id: `s${n++}`, questId: null, label: 'x', startedAt: at, endedAt: at, minutes }] });
const quest = (s: GameState, at: number, amount: number): GameState => ({ ...s, xp: [...s.xp, { id: `x${n++}`, at, amount, source: 'quest', sourceId: 'q', label: 'x' }] });
const habit = (s: GameState, at: number, i = 0): GameState => ({ ...s, habitCompletions: [...s.habitCompletions, { id: `c${n++}`, habitId: s.habits[i].id, day: dayKey(at), at }] });

/** Nivel 5, Iniciado, con 60 min de foco, 2 hábitos y 50 XP de misiones cada día de la última semana. */
function base(): GameState {
  let s = createProfile(emptyState(), 'Nico', ['Leer', 'Entrenar'], NOW - 40 * DAY);
  s = { ...s, ascended: ['iniciado'], xp: [{ id: 'lvl', at: NOW - 35 * DAY, amount: xpForLevel(5), source: 'admin', sourceId: '', label: '' }] };
  for (let d = 7; d >= 1; d--) {
    const at = NOW - d * DAY;
    s = quest(habit(habit(focus(s, at, 60), at, 0), at, 1), at, 50);
  }
  return s;
}
/** Cumple esas estadísticas de sobra en el asalto abierto. */
function win(s: GameState, at: number, stats: DuelStat[]): GameState {
  if (stats.includes('foco')) s = focus(s, at, 240);
  if (stats.includes('habitos')) for (let i = 0; i < 4; i++) s = habit(s, at, i % 2);
  if (stats.includes('misiones')) s = quest(s, at, 400);
  return s;
}

describe('tu Reflejo', () => {
  it('lleva el título siguiente y pide tu mejor marca de 2 días y un punto más', () => {
    const s = base();
    expect(bestMarks(s, NOW)).toEqual({ foco: 120, habitos: 4, misiones: 100 });
    expect(reflection(s, NOW)).toMatchObject({ avatar: { id: 'disciplinado' }, forms: 1, pct: 1, beyond: false });
    // Hábitos: con 2 hábitos no se puede pedir más de 4.
    expect(reflectionTargets(s, NOW)).toEqual({ foco: 121, habitos: 4, misiones: 101 });
  });

  it('una partida sin actividad tiene un Reflejo pequeño, no imposible', () => {
    const s = createProfile(emptyState(), 'Nico', ['Leer'], NOW);
    expect(reflectionTargets(s, NOW)).toEqual({ foco: 30, habitos: 2, misiones: 20 });
  });

  it('se gana el asalto con 2 de 3 y la apuesta cumplida hace crítico', () => {
    let s = startReflection(base(), NOW);
    const d = () => s.duels![0];
    expect(duelStatus(s, d(), NOW).current).toMatchObject({ n: 0, won: false });
    s = placeBet(s, d().id, 'foco', NOW);
    s = win(s, NOW + 1000, ['habitos', 'misiones']);
    expect(duelStatus(s, d(), NOW + 2000)).toMatchObject({ rival: 3, mine: 3 });
    s = win(s, NOW + 3000, ['foco']);
    expect(duelStatus(s, d(), NOW + 4000)).toMatchObject({ rival: 2, mine: 3 });
  });

  it('no deja apostar por lo ya superado ni cambiar la apuesta', () => {
    let s = win(startReflection(base(), NOW), NOW, ['foco']);
    const id = s.duels![0].id;
    expect(placeBet(s, id, 'foco', NOW)).toBe(s);
    s = placeBet(s, id, 'habitos', NOW);
    expect(placeBet(s, id, 'misiones', NOW)).toBe(s);
  });

  it('dos días sin superarle cuestan una vida; a las tres, derrota, y el siguiente es más blando', () => {
    let s = startReflection(base(), NOW);
    expect(duelStatus(s, s.duels![0], NOW + DAY).mine).toBe(3);
    expect(duelStatus(s, s.duels![0], NOW + 2 * DAY).mine).toBe(2);
    expect(settleDuels(s, NOW + 5 * DAY)).toBe(s);
    s = settleDuels(s, NOW + 6 * DAY);
    expect(s.duels![0].result).toMatchObject({ won: false, coins: 0, cups: -10, day: dayKey(NOW + 5 * DAY) });
    expect(cups(s)).toBe(0);
    expect(reflectionTargets(s, NOW + 6 * DAY).foco).toBeLessThan(121);
  });

  it('los días de descanso no cuentan', () => {
    const s = { ...startReflection(base(), NOW), studyPauses: [{ id: 'p', from: dayKey(NOW + DAY), until: dayKey(NOW + 10 * DAY), all: true }] };
    expect(duelStatus(s, s.duels![0], NOW + 10 * DAY)).toMatchObject({ mine: 3, end: null });
  });

  it('vencerle da monedas y copas, y cumple el requisito del Camino del héroe', () => {
    let s = startReflection(base(), NOW);
    const req = avatarRequirements(s, AVATARS[2]).find((r) => r.kind === 'reflection')!;
    expect(requirementStatus(s, req, NOW).met).toBe(false);
    const before = coinBalance(s, NOW);
    for (let r = 0; r < 4; r++) s = win(s, NOW + r * 2 * DAY, ['foco', 'habitos']);
    const at = NOW + 6 * DAY + 1000;
    const done = settleDuels(s, at);
    expect(done.duels![0].result).toMatchObject({ won: true });
    expect(coinBalance(done, at) - before).toBe(done.duels![0].result!.coins);
    expect(cups(done)).toBe(25);
    expect(requirementStatus(done, req, at).met).toBe(true);
    expect(reflection(done, at).beyond).toBe(true);
    expect(settleDuels(done, at)).toBe(done);
  });

  it('el rival no se cubre dos asaltos seguidos en lo mismo y la guardia cuesta más', () => {
    const s = startReflection(base(), NOW);
    const d = s.duels![0];
    expect(guardOf(d, 0)).not.toBe(guardOf(d, 1));
    const round = [0, 1, 2].find((r) => guardOf(d, r) === 'foco')!;
    expect(needOf(d, 'foco', round)).toBe(Math.ceil(121 * 1.15));
    expect(needOf(d, 'foco', round + 1)).toBe(121);
  });

  it('rendirse es una derrota', () => {
    const s = startReflection(base(), NOW);
    expect(surrender(s, s.duels![0].id, NOW).duels![0].result).toMatchObject({ won: false });
  });

  it('quien ya tenía un título no lo pierde', () => {
    const s = { ...base(), ascended: ['iniciado', 'disciplinado', 'artifice'] };
    expect(avatarInfo(s, NOW).current.id).toBe('artifice');
    const legacy = { ...base(), ascended: undefined, xp: [...base().xp, { id: 'z', at: NOW - 30 * DAY, amount: 1, source: 'quest' as const, sourceId: '', label: '' }] };
    expect(ensureAscended(legacy, NOW).ascended).toContain('disciplinado');
  });

  it('dos dispositivos que cierran el duelo distinto no preguntan: vale la victoria', () => {
    const s = startReflection(base(), NOW);
    const id = s.duels![0].id;
    const lost = surrender(s, id, NOW);
    const won = { ...s, duels: [{ ...s.duels![0], result: { won: true, day: '2026-12-01', coins: 10, cups: 25 } }] };
    const m = mergeStates(s, lost, won);
    expect(m.conflicts).toEqual([]);
    expect(m.state.duels![0].result!.won).toBe(true);
    expect(mergeStates(s, won, lost).state.duels![0].result!.won).toBe(true);
  });
});

describe('reliquias', () => {
  it('hay una por boss de la escalera', () => {
    expect(RELICS.map((r) => r.boss).sort()).toEqual(BOSS_TEMPLATES.map((t) => t.id).sort());
  });
  it('solo se equipa la de un boss vencido', () => {
    expect(startReflection(base(), NOW, 'hidra').duels![0].relic).toBeUndefined();
  });
  it('la Cabeza de la Hidra da una vida y la Égida ablanda el Foco', () => {
    const s = startReflection(base(), NOW);
    const d = s.duels![0];
    expect(duelStatus(s, { ...d, relic: 'hidra' }, NOW).myMax).toBe(4);
    expect(needOf({ ...d, relic: 'medusa' }, 'foco', [0, 1].find((r) => guardOf(d, r) !== 'foco')!)).toBe(Math.ceil(121 / 1.12));
  });
});

describe('fantasmas de amigos', () => {
  const ana = { id: 'ana', name: 'Ana', tier: 2, cups: 200 };
  it('un solo asalto al ritmo del amigo; se publica el resultado', () => {
    let s = startGhost(base(), ana, { foco: 90, habitos: 3, misiones: 40 }, NOW);
    expect(s.duels![0].targets).toEqual({ foco: 91, habitos: 4, misiones: 41 });
    s = settleDuels(win(s, NOW, ['foco', 'misiones']), NOW);
    expect(s.duels![0].result).toMatchObject({ won: true, coins: 25, cups: 30 });
    expect(arenaCard(s, NOW)).toMatchObject({ cups: 30, last: [{ v: 'ana', w: true, d: dayKey(NOW) }] });
  });
  it('sin datos de la Arena estima el ritmo con su semana anterior', () => {
    expect(ghostPace({ prev: { key: '2026-11-23', xp: 700, deep: 350, habits: 14 } }, NOW)).toEqual({ foco: 100, habitos: 4, misiones: 60 });
    expect(ghostPace({}, NOW)).toBeNull();
  });
});

it('ligas y lo que falta', () => {
  expect(league(0).name).toBe('Bronce');
  expect(league(260)).toMatchObject({ name: 'Oro', next: { name: 'Platino' } });
  const s = win(startReflection(base(), NOW), NOW, ['foco']);
  expect(missing(duelStatus(s, s.duels![0], NOW).current!)).toHaveLength(1);
});

describe('mascotas y títulos', () => {
  it('el huevo se abre con 2 días activos, crece y pasa hambre sin perderse', () => {
    let s = adoptPet(base(), 'buho', NOW);
    expect(s.loadout?.pet).toBe('buho');
    expect(petInfo(s, 'buho', NOW)).toMatchObject({ stage: 0, bonus: 0 });
    for (let d = 0; d < 14; d++) s = focus(s, NOW + d * DAY, 10);
    expect(petInfo(s, 'buho', NOW + DAY)!.stage).toBe(2);
    expect(petInfo(s, 'buho', NOW + 13 * DAY)).toMatchObject({ bonus: 4, hungry: false });
    expect(petInfo(s, 'buho', NOW + 16 * DAY)).toMatchObject({ stage: 2, bonus: 0, hungry: true });
    expect(startReflection(s, NOW + 13 * DAY).duels![0].boost).toMatchObject({ foco: 4, habitos: 0 });
  });
  it('solo el primer huevo es gratis', () => {
    const s = adoptPet(base(), 'buho', NOW);
    expect(petLock(s, 'lobo')).toContain('Gana 2 duelos');
    expect(adoptPet(s, 'lobo', NOW)).toBe(s);
  });
  it('los títulos se ganan con hazañas y no se puede llevar uno ajeno', () => {
    expect(new Set(TITLES.map((t) => t.name)).size).toBe(TITLES.length);
    let s = base();
    expect(wearTitle(s, 'Mente despierta')).toBe(s);
    s = focus(s, NOW - DAY, 600);
    expect(titleRows(s).find((r) => r.def.name === 'Mente despierta')!.owned).toBe(true);
    s = wearTitle(s, 'Mente despierta');
    expect(equippedTitle(s)).toMatchObject({ rarity: 'comun', bonus: 2 });
  });
  it('la fuerza total tiene tope', () => {
    expect(forceOf({ army: 5, boost: { foco: 14, habitos: 0, misiones: 0 }, relic: 'talos' }, 'foco')).toBe(FORCE_MAX);
  });
});
