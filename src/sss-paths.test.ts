import { describe, expect, it } from 'vitest';
import { completeQuest, createProfile, dayKey, emptyState, pendingQuests, undoQuest } from './game';
import { acceptPath, activePathsFrom, linkPractice, pathOffers, pathStepToday, planPracticeOps, syncPathQuests, withoutOldPractice, type ActivePath, type PzGoal, type PzStep } from './sss-paths';
import { reconcileSssXp, sssSourceId, type SssPractice } from './sss-today';
import type { GameState } from './types';

const now = new Date(2026, 11, 17, 12).getTime();
const today = dayKey(now);
const base = () => createProfile(emptyState(), 'Nico', [], now);
const accept = (s: GameState, ps: ActivePath[]) => ps.reduce((st, p) => acceptPath(st, p, now), s);
const goal = (id: string, patch: Partial<PzGoal> = {}): PzGoal => ({ id, title: `Camino ${id}`, path: true, status: 'activa', createdAt: 1, ...patch });
const steps = (g: string, done = 0): PzStep[] => [0, 1, 2].map((i) => ({ id: `${g}-s${i}`, goalId: g, title: `Paso ${i}`, order: i, done: i < done, xp: 20 }));
const path = (g: string, i = 0): ActivePath => ({ goalId: g, title: `Camino ${g}`, step: { id: `${g}-s${i}`, title: `Paso ${i}`, drill: '', xp: 20 } });
const kidOf = (s: GameState, g: string) => s.quests.find((q) => q.sss?.goalId === g && q.sss.stepId && !q.completedAt)!;
const row = (patch: Partial<SssPractice> = {}): SssPractice => ({ id: `a-s0:${today}`, day: today, goalId: 'a', stepId: 'a-s0', pathTitle: 'Camino a', title: 'Paso 0', drill: '', xp: 20, doneAt: now, ...patch });

describe('caminos en «Ahora»', () => {
  it('entran los fijados y los practicados en 14 días, máx. 3, fijados primero', () => {
    const goals = [goal('a'), goal('b', { pinned: true }), goal('c'), goal('d'), goal('e'), goal('f', { status: 'pausada', pinned: true })];
    const all = [...'abcdef'].flatMap((g) => steps(g));
    const practiced = [{ goalId: 'a', day: today }, { goalId: 'c', day: '2026-12-01' }, { goalId: 'd', day: '2026-12-10' }, { goalId: 'e', day: '2026-11-01' }];
    expect(activePathsFrom(goals, all, practiced, today).map((p) => p.goalId)).toEqual(['b', 'a', 'd']);
  });
  it('el paso actual es el primero sin superar; camino terminado no entra', () => {
    const r = activePathsFrom([goal('a', { pinned: true }), goal('b', { pinned: true })], [...steps('a', 1), ...steps('b', 3)], [], today);
    expect(r).toHaveLength(1);
    expect(r[0].step.id).toBe('a-s1');
  });
});

describe('caminos como encargos', () => {
  it('Hiperión lo ofrece; aceptar crea la misión del camino y la submisión, cada día', () => {
    expect(syncPathQuests(base(), [path('a')], now)).toEqual(base());
    expect(pathOffers(base(), [path('a')])).toHaveLength(1);
    const s = accept(base(), [path('a')]);
    const parent = s.quests.find((q) => q.sss?.goalId === 'a' && !q.sss.stepId)!;
    const kid = kidOf(s, 'a');
    expect(kid.parentId).toBe(parent.id);
    expect(kid.repeat).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(kid.xp).toBe(20);
    expect(pendingQuests(s, now).map((q) => q.id)).toContain(kid.id);
    expect(pathOffers(s, [path('a')])).toHaveLength(0);
    expect(acceptPath(s, path('a'), now)).toBe(s);
    expect(syncPathQuests(s, [path('a')], now)).toBe(s);
  });
  it('paso superado en Project Zero: se quita el viejo y se ofrece el siguiente con la misma repetición', () => {
    let s = accept(base(), [path('a')]);
    const id = kidOf(s, 'a').id;
    s = { ...s, quests: s.quests.map((q) => (q.id === id ? { ...q, repeat: [1, 3, 5] } : q)) };
    s = syncPathQuests(s, [path('a', 1)], now);
    expect(s.quests.some((q) => q.id === id)).toBe(false);
    expect(pathOffers(s, [path('a', 1)])).toHaveLength(1);
    s = acceptPath(s, path('a', 1), now);
    expect(kidOf(s, 'a').sss?.stepId).toBe('a-s1');
    expect(kidOf(s, 'a').repeat).toEqual([1, 3, 5]);
  });
  it('camino fuera de «Ahora»: se cierra sin XP; si vuelve, se ofrece otra vez', () => {
    let s = accept(base(), [path('a')]);
    const xp = s.xp.length;
    s = syncPathQuests(s, [], now);
    expect(s.quests.filter((q) => q.sss && !q.completedAt)).toHaveLength(0);
    expect(s.xp.length).toBe(xp);
    expect(pathOffers(s, [path('a')])).toHaveLength(1);
    s = acceptPath(s, path('a'), now);
    expect(s.quests.filter((q) => q.sss?.goalId === 'a' && !q.sss.stepId)).toHaveLength(1);
    expect(kidOf(s, 'a')).toBeTruthy();
  });
});

describe('prácticas de la submisión', () => {
  it('completar aquí guarda la práctica de hoy; enlazada, no da XP dos veces', () => {
    let s = accept(base(), [path('a')]);
    const id = kidOf(s, 'a').id;
    s = completeQuest(s, id, now).state;
    const ops = planPracticeOps(s, [], now);
    expect(ops.push).toHaveLength(1);
    expect(ops.push[0].practice).toMatchObject({ id: `a-s0:${today}`, goalId: 'a', stepId: 'a-s0', xp: 20, doneAt: now });
    s = linkPractice(s, id, ops.push[0].practice.id);
    const xpBefore = s.xp.reduce((a, t) => a + t.amount, 0);
    s = reconcileSssXp(s, [row()], now).state;
    expect(s.xp.reduce((a, t) => a + t.amount, 0)).toBe(xpBefore);
    expect(planPracticeOps(s, [row()], now).state).toBe(s);
    // la repetición de mañana no hereda la práctica
    expect(kidOf(s, 'a').sss?.practiceId).toBeUndefined();
  });
  it('marcada en Project Zero: la submisión se completa sola, una vez', () => {
    let s = accept(base(), [path('a')]);
    s = reconcileSssXp(s, [row()], now).state; // «Del camino» ya dio su XP
    const ops = planPracticeOps(s, [row()], now);
    const done = ops.state.quests.find((q) => q.sss?.practiceId === row().id)!;
    expect(done.completedAt).toBe(now);
    expect(ops.state.xp.some((t) => t.sourceId === sssSourceId(row().id))).toBe(false);
    expect(ops.state.xp.filter((t) => t.sourceId === done.id)).toHaveLength(1);
    expect(ops.push).toHaveLength(0);
  });
  it('deshacer aquí desmarca la práctica; desmarcar allí deshace la misión', () => {
    let s = accept(base(), [path('a')]);
    const id = kidOf(s, 'a').id;
    s = linkPractice(completeQuest(s, id, now).state, id, row().id);
    const undone = undoQuest(s, id);
    const ops = planPracticeOps(undone, [row()], now);
    expect(ops.unset).toEqual([row().id]);
    expect(ops.state.quests.find((q) => q.id === id)?.sss?.practiceId).toBeUndefined();
    const back = planPracticeOps(s, [row({ doneAt: null })], now);
    expect(back.state.quests.find((q) => q.id === id)?.completedAt).toBeNull();
    // recién escrita desde aquí: una lectura vieja no la deshace
    expect(planPracticeOps(s, [row({ doneAt: null })], now, new Set([row().id])).state).toBe(s);
  });
  it('la tarjeta del camino marca el paso de hoy; la vista quita repeticiones viejas', () => {
    let s = accept(base(), [path('a'), path('b')]);
    const pa = s.quests.find((q) => q.sss?.goalId === 'a' && !q.sss.stepId)!;
    expect(pathStepToday(s, pa.id, now)?.sss?.stepId).toBe('a-s0');
    const yesterday = now - 86_400_000;
    s = completeQuest(s, kidOf(s, 'a').id, yesterday).state;
    expect(pathStepToday(s, pa.id, now)).toBeTruthy();
    expect(withoutOldPractice(s, now).quests.filter((q) => q.sss?.goalId === 'a' && q.completedAt)).toHaveLength(0);
    s = completeQuest(s, kidOf(s, 'a').id, now).state;
    expect(pathStepToday(s, pa.id, now)).toBeUndefined();
  });
});

import { areaOfPath, movePath, pathRealmsFrom, syncPathRealms } from './sss-paths';
import { AREAS, guessArea } from './areas';
import { citiesOf, kingdomProgress, realms, realmTotals, staleKingdoms } from './kingdoms';
import { coinsEarned } from './economy';
import { mergeStates } from './merge';
describe('reinos por ámbitos y áreas', () => {
  const done = (g: string, n: number) => steps(g, n).map((x) => (x.done ? { ...x, doneAt: now - 1000 } : x));
  const from = (goals: PzGoal[], all: PzStep[], areas: { id: string; parentId?: string | null }[] = []) => pathRealmsFrom(goals, all, areas, now);
  const built = (s: GameState, area: string) => kingdomProgress(s, `pz:a:${area}`).built;

  it('6 reinos con 20 subreinos; cada paso superado construye en el área de su camino, sin XP', () => {
    const p = from([goal('a', { title: 'Sueño 22:00-7:00' }), goal('b', { title: 'Backflip', status: 'pausada' })], [...done('a', 2), ...done('b', 1)]);
    const s = syncPathRealms(base(), p, now);
    expect(realms(s).map((k) => k.name)).toEqual(['Cuerpo', 'Dinero', 'Mente', 'Relaciones', 'Espíritu', 'Vida']);
    expect(realms(s).flatMap((k) => citiesOf(s, k.id))).toHaveLength(20);
    expect(built(s, 'salud')).toBe(2);
    expect(built(s, 'fisico')).toBe(1);
    expect(realmTotals(s, 'pz:r:cuerpo')).toMatchObject({ built: 3, total: 6, complete: false });
    expect(kingdomProgress(s, 'pz:a:pareja').stage).toBe('Tierras baldías');
    expect(s.xp).toEqual(base().xp);
    expect(syncPathRealms(s, p, now + 5)).toBe(s);
    expect(staleKingdoms(s, now + 60 * 86_400_000)).toHaveLength(0);
  });
  it('sin caminos no crea reinos ni toca los que haya', () => {
    const s = base();
    expect(syncPathRealms(s, from([goal('m', { path: false })], []), now)).toBe(s);
  });
  it('convierte los reinos por camino sin perder construcciones ni monedas, y respeta los tuyos', () => {
    const old: GameState = {
      ...base(),
      kingdoms: [
        { id: 'mio', name: 'Mío', createdAt: 1 },
        { id: 'pz:a', name: 'Sueño', createdAt: 1, sss: { goalId: 'a' } },
        { id: 'pz:z', name: 'Leer más', createdAt: 1, sss: { goalId: 'z' }, closedAt: 2 }, // borrado en Project Zero
      ],
      quests: [
        { id: 'q', title: 'Mía', type: 'daily', createdAt: 1, completedAt: 2, kingdomId: 'mio' },
        ...done('a', 3).map((x) => ({ id: `pz:built:${x.id}`, title: x.title, type: 'daily' as const, createdAt: 1, completedAt: 1, kingdomId: 'pz:a' })),
        { id: 'pz:built:z0', title: 'Un libro', type: 'daily', createdAt: 1, completedAt: 1, kingdomId: 'pz:z' },
      ],
    };
    const s = syncPathRealms(old, from([goal('a', { title: 'Sueño' })], done('a', 3)), now);
    expect(s.quests).toHaveLength(old.quests.length);
    expect(built(s, 'salud')).toBe(3);
    expect(built(s, 'conocimiento')).toBe(1);
    expect(s.kingdoms.filter((k) => k.sss?.goalId)).toHaveLength(0);
    expect(s.kingdoms[0]).toBe(old.kingdoms[0]);
    expect(s.quests[0]).toBe(old.quests[0]);
    expect(coinsEarned(s, now).total).toBeGreaterThanOrEqual(coinsEarned(old, now).total);
  });
  it('deshacer un paso quita su construcción; borrar o descartar el camino, no', () => {
    const g = [goal('a', { title: 'Sueño' }), goal('b', { title: 'Leer' })];
    let s = syncPathRealms(base(), from(g, [...done('a', 2), ...done('b', 1)]), now);
    s = syncPathRealms(s, from(g, [...done('a', 1), ...done('b', 1)]), now);
    expect(built(s, 'salud')).toBe(1);
    s = syncPathRealms(s, from([g[1]], done('b', 1)), now);
    expect(built(s, 'salud')).toBe(1);
    s = syncPathRealms(s, from([{ ...g[1], status: 'descartada' }], done('b', 1)), now);
    expect(kingdomProgress(s, 'pz:a:conocimiento')).toMatchObject({ built: 1, total: 1 });
  });
  it('cambiar un camino de área se lleva lo construido y se recuerda', () => {
    const p = from([goal('a', { title: 'Sueño' })], done('a', 2));
    let s = syncPathRealms(base(), p, now);
    s = movePath(s, 'a', 'libertad', p, now);
    expect([built(s, 'salud'), built(s, 'libertad')]).toEqual([0, 2]);
    expect(areaOfPath(s, p[0])).toBe('libertad');
    expect(syncPathRealms(s, p, now)).toBe(s);
  });
  it('dos dispositivos que leen Project Zero a distinta hora no crean conflicto', () => {
    const g = [goal('a', { title: 'Sueño' })];
    const at = (n: number, from0: GameState) => syncPathRealms(from0, from(g, done('a', n)), now);
    const b0 = at(0, base());
    const r = mergeStates(b0, at(1, b0), at(2, b0));
    expect(r.conflicts).toEqual([]);
    expect(built(at(2, r.state), 'salud')).toBe(2);
  });
  it('propone el área por el título y, si no, por el ámbito (también desde un subámbito)', () => {
    const cases: [string, string, string][] = [
      ['Terminar SSS y Excelsior', 'proposito', 'vocacion'], ['Primeros usuarios de Excelsior', 'proposito', 'impacto'], ['Marca personal', 'proposito', 'impacto'],
      ['PAU 11,5-12', 'inteligencia', 'conocimiento'], ['Primero yo: razonar sin IA', 'inteligencia', 'conocimiento'], ['Sueño 22:00-7:00', 'salud', 'salud'],
      ['Volumen limpio', 'salud', 'fisico'], ['Cumplir la rutina', 'fisica', 'fisico'], ['Arrancar sin ganas', 'mente', 'foco'], ['La versión real', 'mente', 'coraje'],
      ['Presencia', 'mente', 'presencia'], ['Un amigo de verdad', 'relaciones', 'amigos'], ['20 libros en 2027', 'hobbies', 'conocimiento'], ['Hobbies en vez del móvil', 'hobbies', 'foco'],
      ['Pausar', 'hobbies', 'aventura'],
    ];
    for (const [t, scope, area] of cases) expect([t, guessArea(t, scope)]).toEqual([t, area]);
    expect(from([goal('a', { areaId: 'sub' })], [], [{ id: 'fisica', parentId: null }, { id: 'sub', parentId: 'fisica' }])[0].scope).toBe('fisica');
    expect(AREAS).toHaveLength(20);
  });
});
