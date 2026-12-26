import { describe, expect, it } from 'vitest';
import { createProfile, dayKey, emptyState, xpForLevel } from './game';
import { AVATARS, avatarInfo, avatarRequirements, ensureAscended, requirementStatus } from './avatars';
import {
  arenaCard, duelStatus, echoId, FORCE_MAX, forceOf, ghostPace, ghostScript, playCard, reflection, reflectionScript, RELICS,
  settleDuels, startGhost, startReflection, surrender,
} from './duel';
import { BOSS_TEMPLATES } from './bosses';
import { coinBalance } from './economy';
import { cups, league } from './cups';
import { bestEyes, daimonBoost, daimonInfo, daimonLook, nameDaimon, safeLook, whisper, whispers } from './daimon';
import { equippedTitle, TITLES, titleRows, wearTitle } from './titles';
import { mergeStates } from './merge';
import type { GameState } from './types';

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
const HOUR = 3_600_000;
/** Lanza el golpe más fuerte de ese tipo. */
function play(s: GameState, kind: 'foco' | 'habitos' | 'misiones', at: number): GameState {
  const d = s.duels!.at(-1)!;
  const c = duelStatus(s, d, at).hand.find((x) => x.kind === kind);
  if (!c) throw new Error(`sin ${kind}`);
  return playCard(s, d.id, c.id, at);
}
const st = (s: GameState, at: number) => duelStatus(s, s.duels!.at(-1)!, at);
/** Un día como los de base(): 60 de foco, 2 hábitos y 50 XP. */
const sameDay = (s: GameState, at: number) => quest(habit(habit(focus(s, at, 60), at, 0), at, 1), at, 50);

/** Empieza sin fuerza de equipo, para que los números salgan redondos. */
function begin(): GameState {
  const s = startReflection(base(), NOW);
  return { ...s, duels: s.duels!.map((d) => ({ ...d, boost: undefined })) };
}

describe('tu Reflejo', () => {
  it('repite tus tres mejores días, del más suave al mejor, a la misma hora', () => {
    let s = base();
    s = focus(s, NOW - 3 * DAY + 5 * HOUR, 90);
    const { script, mirror } = reflectionScript(s, NOW);
    expect(reflection(s, NOW)).toMatchObject({ avatar: { id: 'disciplinado' }, forms: 1, pct: 1, beyond: false });
    expect(mirror).toHaveLength(3);
    expect(mirror[2]).toBe(dayKey(NOW - 3 * DAY));
    expect(script.filter((x) => x.day === 2).at(-1)).toMatchObject({ kind: 'foco', value: 90, min: 15 * 60 });
    expect(script.filter((x) => x.day === 0).reduce((n, x) => n + x.value, 0)).toBe(130);
  });
  it('una partida sin actividad tiene un Reflejo pequeño, no imposible', () => {
    const { script, mirror } = reflectionScript(createProfile(emptyState(), 'Nico', ['Leer'], NOW), NOW);
    expect(mirror).toEqual([null, null, null]);
    expect(script.filter((x) => x.day === 0).map((x) => x.value)).toEqual([10, 20, 30]);
  });

  it('lo que haces es tu mano; la Lanza choca con su escudo y el Tajo lo atraviesa', () => {
    let s = begin(); // su día es a las 10:00: ya ha salido entero
    expect(st(s, NOW)).toMatchObject({ foeMax: 330, foe: 330, foeShield: 20, incoming: 110, threat: 110, hand: [] });
    s = sameDay(s, NOW + 1000);
    expect(st(s, NOW + 2000).hand).toHaveLength(4);
    expect(st(play(s, 'foco', NOW + 2000), NOW + 3000)).toMatchObject({ foe: 290, foeShield: 0 });
    expect(st(play(s, 'misiones', NOW + 2000), NOW + 3000)).toMatchObject({ foe: 280, foeShield: 20 });
    expect(st(play(s, 'habitos', NOW + 2000), NOW + 3000)).toMatchObject({ foe: 330, threat: 100 });
  });

  it('tres distintos seguidos hacen tríada; el eco repite a la mitad una vez al día', () => {
    let s = sameDay(begin(), NOW + 1000);
    const id = s.duels![0].id;
    expect(playCard(s, id, echoId(0), NOW + 2000)).toBe(s);
    s = play(play(s, 'misiones', NOW + 2000), 'habitos', NOW + 2000);
    expect(st(s, NOW + 3000).chain).toEqual(['misiones', 'habitos']);
    s = play(s, 'foco', NOW + 2000); // 90 − 20 de escudo
    expect(st(s, NOW + 3000)).toMatchObject({ foe: 330 - 50 - 70, chain: [] });
    s = playCard(s, id, echoId(0), NOW + 3000);
    expect(st(s, NOW + 4000)).toMatchObject({ foe: 210 - 30, echoed: true });
    expect(playCard(s, id, echoId(0), NOW + 4000)).toBe(s);
    s = play(s, 'habitos', NOW + 4000);
    s = { ...s, habitCompletions: s.habitCompletions.slice(0, -2) }; // se desmarcan los hábitos: sus golpes ya no valen
    expect(st(s, NOW + 5000).threat).toBe(110);
  });

  it('repetir el mismo golpe rompe la cadena', () => {
    let s = quest(quest(begin(), NOW, 20), NOW, 30);
    s = play(play(s, 'misiones', NOW), 'misiones', NOW);
    expect(st(s, NOW).chain).toEqual(['misiones']);
  });

  it('a medianoche entra lo que no has parado y lo que no lanzaste sale solo, sin tríada', () => {
    const s = sameDay(begin(), NOW + 1000);
    const next = st(s, NOW + DAY - 2 * HOUR); // mañana a las 8:00
    expect(next).toMatchObject({ day: 1, mine: 330 - 90, foe: 330 - 90, incoming: 0, hand: [] });
    expect(next.log.filter((l) => l.t === 'me' && l.auto)).toHaveLength(4);
  });

  it('sin hacer nada caes al tercer día; el siguiente pega menos', () => {
    let s = begin();
    expect(st(s, NOW + 2 * DAY).mine).toBe(110);
    expect(settleDuels(s, NOW + 2 * DAY)).toBe(s);
    s = settleDuels(s, NOW + 3 * DAY);
    expect(s.duels![0].result).toMatchObject({ won: false, coins: 0, cups: -10, day: dayKey(NOW + 2 * DAY) });
    expect(cups(s)).toBe(0);
    const total = (x: GameState, at: number) => reflectionScript(x, at).script.reduce((n, y) => n + y.value, 0);
    expect(total(s, NOW + 3 * DAY)).toBeLessThan(total(base(), NOW));
  });

  it('igualar tus tres mejores días sin jugar es empate, y el empate es tuyo', () => {
    let s = begin();
    for (let d = 0; d < 3; d++) s = sameDay(s, NOW + d * DAY + 1000);
    expect(st(s, NOW + 3 * DAY).end).toEqual({ won: true, day: dayKey(NOW + 2 * DAY) });
  });

  it('los días de descanso no cuentan', () => {
    const s = { ...begin(), studyPauses: [{ id: 'p', from: dayKey(NOW + DAY), until: dayKey(NOW + 10 * DAY), all: true }] };
    expect(st(s, NOW + 10 * DAY)).toMatchObject({ day: 0, open: false, end: null });
  });

  it('vencerle da monedas y copas, y cumple el requisito del Camino del héroe', () => {
    let s = begin();
    const req = avatarRequirements(s, AVATARS[2]).find((r) => r.kind === 'reflection')!;
    expect(requirementStatus(s, req, NOW).met).toBe(false);
    s = play(quest(s, NOW, 400), 'misiones', NOW);
    const done = settleDuels(s, NOW + 1000);
    expect(done.duels![0].result).toMatchObject({ won: true });
    expect(coinBalance(done, NOW + 1000) - coinBalance(s, NOW + 1000)).toBe(done.duels![0].result!.coins);
    expect(cups(done)).toBe(25);
    expect(requirementStatus(done, req, NOW + 1000).met).toBe(true);
    expect(reflection(done, NOW + 1000).beyond).toBe(true);
    expect(settleDuels(done, NOW + 1000)).toBe(done);
  });

  it('un duelo a medias de las reglas antiguas se retira sin ganar ni perder', () => {
    const old = { id: 'v', kind: 'reflejo' as const, createdAt: NOW, startDay: dayKey(NOW), army: 0 };
    const s = { ...base(), duels: [old] };
    expect(settleDuels(s, NOW).duels).toEqual([]);
    expect(startReflection(s, NOW).duels).toHaveLength(2);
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
  it('la Cabeza de la Hidra da vida, Medusa afila las Lanzas y Hades para la primera noche', () => {
    const s = focus(begin(), NOW, 100);
    const d = s.duels![0];
    expect(duelStatus(s, { ...d, relic: 'hidra' }, NOW).myMax).toBe(Math.round(330 * 1.15));
    expect(duelStatus(s, { ...d, relic: 'cronos' }, NOW).foeMax).toBe(Math.round(330 * 0.85));
    expect(duelStatus(s, { ...d, relic: 'medusa' }, NOW).hand[0].value).toBe(112);
    expect(duelStatus(s, { ...d, relic: 'hades' }, NOW + DAY).mine).toBe(330);
  });
});

describe('fantasmas de amigos', () => {
  const ana = { id: 'ana', name: 'Ana', tier: 2, cups: 200 };
  it('dos días al ritmo del amigo; se publica el resultado', () => {
    const script = ghostScript({ foco: 90, habitos: 3, misiones: 40 });
    expect(script.filter((x) => x.kind === 'habitos').map((x) => x.day)).toEqual([0, 0, 1]);
    let s = startGhost(base(), ana, { foco: 90, habitos: 3, misiones: 40 }, NOW);
    expect(duelStatus(s, s.duels![0], NOW).total).toBe(2);
    s = settleDuels(play(quest(s, NOW, 400), 'misiones', NOW), NOW);
    expect(s.duels![0].result).toMatchObject({ won: true, coins: 25, cups: 30 });
    expect(arenaCard(s, NOW)).toMatchObject({ cups: 30, last: [{ v: 'ana', w: true, d: dayKey(NOW) }] });
  });
  it('sin datos de la Arena estima el ritmo con su semana anterior', () => {
    expect(ghostPace({ prev: { key: '2026-11-23', xp: 700, deep: 350, habits: 14 } }, NOW)).toEqual({ foco: 100, habitos: 4, misiones: 60 });
    expect(ghostPace({}, NOW)).toBeNull();
  });
});

it('ligas', () => {
  expect(league(0).name).toBe('Bronce');
  expect(league(260)).toMatchObject({ name: 'Oro', next: { name: 'Platino' } });
});

describe('Daimon', () => {
  it('toma el cuerpo, la luz y los ojos de tus datos', () => {
    let s = base(); // 7 días: 60 de foco, 20 de hábitos y 50 de misiones, a las 10:00
    expect(daimonLook(s, NOW)).toMatchObject({ nature: 'foco', hour: 'alba', cracks: 0, gold: 0 });
    for (let i = 1; i < 5; i++) s = quest(s, NOW - i * DAY + 12 * HOUR, 200);
    expect(daimonLook(s, NOW)).toMatchObject({ nature: 'misiones', hour: 'noche' });
    expect(daimonLook(s, NOW).eyes).toEqual([false, false, false, false, false, true, false]); // 1 dic 2026 es martes
    expect(bestEyes(s, NOW)).toBe(1);
    expect(daimonBoost(s, NOW)).toEqual({ foco: 0, habitos: 0, misiones: 1 });
  });
  it('se apaga a los 2 días sin nada y vuelve', () => {
    const s = base();
    expect(daimonInfo(s, NOW).faded).toBe(false);
    expect(daimonInfo(s, NOW + 2 * DAY)).toMatchObject({ faded: true, bonus: 0 });
    expect(daimonInfo(focus(s, NOW + 2 * DAY, 10), NOW + 2 * DAY).faded).toBe(false);
  });
  it('cada derrota es una grieta y la victoria siguiente la llena de oro', () => {
    let s = startReflection(base(), NOW);
    s = surrender(s, s.duels![0].id, NOW);
    expect(daimonLook(s, NOW)).toMatchObject({ cracks: 1, gold: 0 });
    s = settleDuels(play(quest(startReflection(s, NOW), NOW, 400), 'misiones', NOW), NOW);
    expect(daimonLook(s, NOW)).toMatchObject({ cracks: 1, gold: 1 });
  });
  it('solo susurra lo que los datos dicen de verdad', () => {
    expect(whispers(base(), NOW)).toEqual([]);
    expect(whisper(base(), NOW)).toContain('conociendo');
    let s = base();
    for (let i = 1; i <= 6; i++) { s = focus(s, NOW - i * DAY - 2 * HOUR, 100); s = focus(s, NOW - i * DAY + 8 * HOUR, 25); }
    expect(whispers(s, NOW)).toContainEqual(expect.stringMatching(/^Tus sesiones por la mañana duran \d+ min más que por la tarde\.$/));
  });
  it('se le pone nombre sin tocar las mascotas antiguas y el de un amigo se sanea', () => {
    const s = nameDaimon({ ...base(), pets: [{ id: 'buho', day: '2026-12-01' }] }, '  Sun ', NOW);
    expect(s.pets).toHaveLength(2);
    expect(daimonInfo(s, NOW).name).toBe('Sun');
    expect(safeLook({ nature: 'x' })).toBeNull();
    expect(safeLook({ nature: 'foco', hour: 'alba', eyes: 'mal', cracks: 99, gold: 200, marks: [1, 'hidra'] })).toMatchObject({ cracks: 6, gold: 6, marks: ['hidra'] });
  });
});

describe('títulos', () => {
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
