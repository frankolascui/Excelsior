import { describe, expect, it } from 'vitest';
import {
  addHabit, addQuest, completeQuest, createProfile, emptyState, migrate, startTimer, stopTimer,
  toggleHabit, totalXp,
} from './game';
import {
  addGoal, AVATARS, avatarInfo, avatarRequirements, completeRitual, deleteGoal, ensureAscended, goalProgress, requirementStatus, updateGoal,
} from './avatars';

import type { GameState } from './types';

const NOW = new Date(2026, 9, 4, 10, 0).getTime();
const MIN = 60_000;
const base = () => createProfile(emptyState(), 'Nico', [], NOW);

describe('avatar (títulos)', () => {
  /** Estado con XP global inyectado, repartido en `days` días distintos. */
  const withXp = (global: number, _unused: object, days = 1): GameState => ({
    ...base(),
    xp: Array.from({ length: days }, (_, i) => ({
      id: `x${i}`, at: NOW - i * 86_400_000, amount: i ? 0 : global, source: 'quest' as const, sourceId: 'q', label: 'x',
    })),
  });

  it('el avatar exige nivel global y hazañas iguales para todos', () => {
    const start = avatarInfo(withXp(0, {}), NOW);
    expect(start).toMatchObject({ current: { name: 'Aprendiz' }, next: { name: 'Iniciado' } });
    // Iniciado: nivel 3 (300 XP) + 3 días con progreso.
    const oneDay = avatarInfo(withXp(300, {}), NOW);
    expect(oneDay.current.name).toBe('Aprendiz');
    expect(oneDay.progress).toBeCloseTo((1 + 1 / 3) / 2);
    // Con los requisitos cumplidos no se asciende solo: queda el ritual pendiente.
    const ready = withXp(300, {}, 3);
    expect(avatarInfo(ready, NOW)).toMatchObject({ current: { name: 'Aprendiz' }, next: { name: 'Iniciado' }, ready: true });
    const done = completeRitual(ready, 'iniciado', { answers: [{ q: '¿Por qué?', a: 'Porque sí' }], oath: 'Juro' }, NOW);
    expect(avatarInfo(done, NOW)).toMatchObject({ current: { name: 'Iniciado' }, next: { name: 'Disciplinado' }, ready: false });
    expect(done.rituals).toEqual([{ avatarId: 'iniciado', at: NOW, answers: [{ q: '¿Por qué?', a: 'Porque sí' }], oath: 'Juro' }]);
  });

  it('el Ritual del Iniciado guarda objetivos a 3 meses como requisito de Forjador', () => {
    const deadline = NOW + 90 * 86_400_000;
    const s = completeRitual(withXp(300, {}, 3), 'iniciado', {
      answers: [], oath: 'Juro', goals: [{ name: 'Ahorrar', unit: '€', start: 0, target: 1500, avatarId: 'forjador', deadline }],
    }, NOW);
    expect(s.goals).toMatchObject([{ name: 'Ahorrar', avatarId: 'forjador', deadline, current: 0 }]);
    const forjador = AVATARS.find((a) => a.id === 'forjador')!;
    expect(avatarRequirements(s, forjador).at(-1)).toEqual({ kind: 'goal', goalId: s.goals[0].id });
  });

  it('las partidas anteriores a los rituales conservan su avatar y ya no ascienden solas', () => {
    const legacy: GameState = { ...withXp(300, {}, 3), ascended: undefined };
    expect(avatarInfo(legacy, NOW).current.name).toBe('Iniciado'); // regla antigua mientras no se congela
    const frozen = ensureAscended(legacy, NOW);
    expect(frozen.ascended).toEqual(['iniciado']);
    expect(avatarInfo(frozen, NOW).current.name).toBe('Iniciado');
    expect(ensureAscended(base(), NOW).ascended).toEqual([]); // las nuevas ya traen el campo
  });

  it('las metas personales bloquean el avatar hasta cumplirse (subiendo o bajando)', () => {
    let s = withXp(300, {}, 3);
    s = addGoal(s, { name: 'Pesar', unit: 'kg', start: 80, target: 75, avatarId: 'iniciado' }, NOW);
    expect(avatarInfo(s, NOW)).toMatchObject({ current: { name: 'Aprendiz' }, ready: false });
    const goal = s.goals[0];
    s = updateGoal(s, goal.id, 77.5);
    expect(goalProgress(s.goals[0])).toBeCloseTo(0.5);
    expect(avatarInfo(s, NOW).requirements[2]).toMatchObject({ met: false, label: 'Pesar: 77,5 / 75 kg' });
    s = updateGoal(s, goal.id, 75);
    expect(avatarInfo(s, NOW).ready).toBe(true);
    expect(avatarInfo(deleteGoal(s, goal.id), NOW).ready).toBe(true);
  });

  it('la escalera tiene 10 avatares y acaba en Excelsior', () => {
    expect(AVATARS).toHaveLength(10);
    expect(AVATARS.at(-1)).toMatchObject({ id: 'prime', name: 'Excelsior' });
  });

  it('ningún título pide atributos ni nivel social', () => {
    const kinds = new Set(AVATARS.flatMap((a) => a.requirements.map((r) => r.kind)));
    expect([...kinds].sort()).toEqual(['activeDays', 'bossesDefeated', 'deepWorkMinutes', 'globalLevel', 'habitStreak', 'kingdomsCompleted']);
  });

  it('evalúa otros tipos de requisito', () => {
    let s = addHabit(base(), 'Meditar', NOW);
    for (const d of [0, 1, 2]) s = toggleHabit(s, s.habits[0].id, NOW - d * 86_400_000).state;
    expect(requirementStatus(s, { kind: 'habitStreak', days: 7 }, NOW)).toMatchObject({ met: false, label: 'Racha de 7 días en un hábito' });
    expect(requirementStatus(s, { kind: 'habitStreak', days: 3 }, NOW).met).toBe(true);
    expect(requirementStatus(s, { kind: 'deepWorkMinutes', min: 600 }, NOW)).toMatchObject({ met: false, label: '10 h de Deep Work' });
    expect(requirementStatus(s, { kind: 'questsCompleted', min: 1 }, NOW).met).toBe(false);
  });
});

describe('migración de datos guardados', () => {
  it('migra datos de la versión 1 sin tocar el XP global', () => {
    let s = addHabit(addQuest(base(), 'A', 'main', NOW), 'Entrenar', NOW);
    s = completeQuest(s, s.quests[0].id, NOW).state;
    s = toggleHabit(s, s.habits[0].id, NOW).state;
    s = stopTimer(startTimer(s, null, 25, NOW), NOW + 10 * MIN).state;
    const v1 = JSON.parse(JSON.stringify({ ...s, version: 1, kingdoms: undefined }));
    const m = migrate(v1);
    expect(m.version).toBe(6);
    expect(m.kingdoms).toEqual([]);
    expect(m.rewards.length).toBeGreaterThan(0);
    expect(m.bosses).toEqual([]);
    expect(totalXp(m)).toBe(totalXp(s));
  });

  it('sin atributos: el foco de una construcción pasa a edificio y el boss de atributo a XP, sin borrar nada', () => {
    const s = base();
    const old = JSON.parse(JSON.stringify({
      ...s,
      quests: [{ id: 'q', title: 'Biblioteca', type: 'side', focus: 'sabiduria', rewards: { sabiduria: 3 }, createdAt: NOW, completedAt: null }],
      habits: [{ id: 'h', name: 'Leer', frequency: 'daily', createdAt: NOW, rewards: { sabiduria: 3 } }],
      xp: [{ id: 't', at: NOW, amount: 50, source: 'quest', sourceId: 'q', label: 'x', attributes: { creacion: 7 } }],
      bosses: [{ id: 'b', name: 'Mío', icon: 'skull', source: 'conexion', hp: 40, createdAt: NOW, deadline: NOW + 86_400_000, reward: 20 }],
    }));
    const m = migrate(old);
    expect(m.quests[0]).toMatchObject({ building: 'biblioteca', focus: 'sabiduria' });
    expect(m.bosses[0]).toMatchObject({ source: 'xp', hp: 120 });
    expect(totalXp(m)).toBe(50);
    expect((m.xp[0] as unknown as { attributes: object }).attributes).toEqual({ creacion: 7 }); // se conserva
    expect(migrate(JSON.parse(JSON.stringify(m)))).toEqual(m); // idempotente
  });
});
