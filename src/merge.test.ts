import { describe, expect, it } from 'vitest';
import { addHabit, emptyState, toggleHabit, addQuest, completeQuest, totalXp } from './game';
import { deepEq, mergeStates } from './merge';
import type { GameState } from './types';

const NOW = new Date('2026-11-16T10:00:00').getTime();
const base0 = (): GameState => {
  let s = { ...emptyState(), profile: { name: 'N', createdAt: NOW } } as GameState;
  s = addHabit(s, 'Leer', NOW);
  s = addHabit(s, 'Meditar', NOW);
  return s;
};

describe('unir partidas de dos dispositivos', () => {
  it('lo hecho en cada lado se suma sin preguntar', () => {
    const base = base0();
    const local = toggleHabit(base, base.habits[0].id, NOW).state; // aquí: Leer
    const remote = toggleHabit(base, base.habits[1].id, NOW).state; // en el móvil: Meditar
    const { state, conflicts } = mergeStates(base, local, remote);
    expect(conflicts).toEqual([]);
    expect(state.habitCompletions.map((c) => c.habitId).sort()).toEqual([base.habits[0].id, base.habits[1].id].sort());
    expect(state.xp).toHaveLength(2);
  });

  it('lo que la app marca sola en los dos lados no se duplica (ni su XP)', () => {
    const base = base0();
    const id = base.habits[0].id;
    const local = toggleHabit(base, id, NOW).state;
    const remote = toggleHabit(base, id, NOW + 1000).state; // mismo día, id distinto
    const { state, conflicts } = mergeStates(base, local, remote);
    expect(conflicts).toEqual([]);
    expect(state.habitCompletions).toHaveLength(1);
    expect(state.xp).toHaveLength(1);
    expect(state.xp[0].sourceId).toBe(state.habitCompletions[0].id);
  });

  it('un borrado en un lado se respeta; un cambio no se pierde', () => {
    const base = addQuest(base0(), 'Tarea', 'side', NOW);
    const q = base.quests[0];
    const local = { ...base, quests: [] };
    const remote = { ...base, profile: { ...base.profile!, name: 'Nico' } };
    const r = mergeStates(base, local, remote);
    expect(r.state.quests).toHaveLength(0);
    expect(r.state.profile!.name).toBe('Nico');
    const edited = { ...base, quests: [{ ...q, title: 'Tarea cambiada' }] };
    expect(mergeStates(base, local, edited).state.quests[0].title).toBe('Tarea cambiada');
  });

  it('el orden de las claves que devuelve la base de datos no cuenta como cambio', () => {
    const base = base0();
    const rev = (x: unknown): unknown => Array.isArray(x) ? x.map(rev) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).reverse().map(([k, v]) => [k, rev(v)])) : x;
    const shuffled = rev(JSON.parse(JSON.stringify(base))) as GameState;
    expect(deepEq(base, shuffled)).toBe(true);
    const local = { ...base, tours: ['intro'] };
    const { state, conflicts } = mergeStates(base, local, shuffled);
    expect(conflicts).toEqual([]);
    expect(state.tours).toEqual(['intro']);
  });

  it('reordenar hábitos aquí se mantiene aunque la nube añada uno', () => {
    const base = base0();
    const local = { ...base, habits: [base.habits[1], base.habits[0]] };
    const remote = addHabit(base, 'Correr', NOW);
    const { state } = mergeStates(base, local, remote);
    expect(state.habits.map((h) => h.name)).toEqual(['Meditar', 'Leer', 'Correr']);
  });

  it('solo pregunta si el mismo dato cambió distinto en los dos lados', () => {
    const base = base0();
    const local = { ...base, profile: { ...base.profile!, name: 'A' } };
    const remote = { ...base, profile: { ...base.profile!, name: 'B' } };
    expect(mergeStates(base, local, remote).conflicts).toEqual(['profile.name']);
    // las novedades vistas solo crecen: gana la mayor
    const a = mergeStates({ ...base, newsSeen: '3.0' }, { ...base, newsSeen: '3.1' }, { ...base, newsSeen: '3.0.1' });
    expect(a.conflicts).toEqual([]);
    expect(a.state.newsSeen).toBe('3.1');
  });

  it('la misma misión hecha en los dos dispositivos (uno sin internet) no pregunta ni da el XP dos veces', () => {
    const base = addQuest(addQuest(base0(), 'Informe', 'main', NOW), 'Pan', 'daily', NOW);
    const [a, b] = base.quests;
    const local = completeQuest(base, a.id, NOW + 1000).state;
    const remote = completeQuest(completeQuest(base, a.id, NOW + 5000).state, b.id, NOW + 6000).state;
    for (const r of [mergeStates(base, local, remote), mergeStates(base, remote, local)]) {
      expect(r.conflicts).toEqual([]);
      expect(r.state.quests.map((q) => q.completedAt)).toEqual([NOW + 1000, NOW + 6000]);
      expect(totalXp(r.state)).toBe(totalXp(remote));
    }
  });

  it('si esa misión se repite, sale una sola copia para la próxima vez', () => {
    const base = addQuest(base0(), 'Regar', 'daily', NOW, { repeat: [0, 1, 2, 3, 4, 5, 6] });
    const id = base.quests[0].id;
    const local = completeQuest(base, id, NOW + 1000).state;
    const remote = completeQuest(base, id, NOW + 5000).state;
    const r = mergeStates(base, local, remote);
    expect(r.conflicts).toEqual([]);
    expect(r.state.quests.filter((q) => !q.completedAt)).toHaveLength(1);
    expect(r.state.quests.some((q) => q.id === r.state.quests.find((x) => x.id === id)!.spawnedId)).toBe(true);
    expect(totalXp(r.state)).toBe(totalXp(local));
  });

  it('hecha en días distintos, con otro XP o con la copia ya cambiada: pregunta, no elige por ti', () => {
    const base = addQuest(base0(), 'Regar', 'daily', NOW, { repeat: [0, 1, 2, 3, 4, 5, 6] });
    const id = base.quests[0].id;
    const local = completeQuest(base, id, NOW + 1000).state;
    const otherDay = completeQuest(base, id, NOW + 86_400_000).state;
    const done = completeQuest(base, id, NOW + 5000).state;
    const copy = done.quests.find((q) => q.id === id)!.spawnedId!;
    const edited = { ...done, quests: done.quests.map((q) => (q.id === copy ? { ...q, title: 'Regar el balcón' } : q)) };
    const copyDone = completeQuest(done, copy, NOW + 9000).state;
    const richer = { ...done, xp: done.xp.map((t) => ({ ...t, amount: t.amount + 5 })) };
    for (const other of [otherDay, edited, copyDone, richer]) {
      expect(mergeStates(base, local, other).conflicts.length).toBeGreaterThan(0);
      expect(mergeStates(base, other, local).conflicts.length).toBeGreaterThan(0);
    }
  });
});
