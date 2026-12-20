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

import { pathRealmsFrom, syncPathRealms } from './sss-paths';
import { kingdomProgress, staleKingdoms } from './kingdoms';
describe('reinos que crecen con los caminos', () => {
  const done = (g: string, n: number) => steps(g, n).map((x) => (x.done ? { ...x, doneAt: now - 1000 } : x));
  it('cada camino con pasos superados (o en «Ahora») es un reino; cada paso, una construcción sin XP', () => {
    const realms = pathRealmsFrom([goal('a'), goal('b'), goal('c')], [...done('a', 2), ...done('b', 0), ...done('c', 0)], [path('c')], now);
    expect(realms.map((r) => r.goalId)).toEqual(['a', 'c']);
    const s = syncPathRealms(base(), realms, now);
    expect(s.kingdoms.map((k) => k.id)).toEqual(['pz:a', 'pz:c']);
    expect(kingdomProgress(s, 'pz:a').built).toBe(2);
    expect(s.xp).toEqual(base().xp);
    expect(syncPathRealms(s, realms, now)).toBe(s);
    expect(staleKingdoms(s, now + 60 * 86_400_000)).toHaveLength(0);
  });
  it('deshacer un paso quita su construcción; camino terminado = monumento', () => {
    let s = syncPathRealms(base(), pathRealmsFrom([goal('a')], done('a', 2), [], now), now);
    s = syncPathRealms(s, pathRealmsFrom([goal('a')], done('a', 1), [], now), now);
    expect(kingdomProgress(s, 'pz:a').built).toBe(1);
    s = syncPathRealms(s, pathRealmsFrom([goal('a', { status: 'cumplida' })], done('a', 3), [], now), now);
    expect(s.kingdoms.find((k) => k.id === 'pz:a')?.closedAt).toBe(now);
  });
});
