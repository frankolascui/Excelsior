import { describe, expect, it } from 'vitest';
import { createProfile, emptyState, startTimer, stopTimer } from './game';
import { deepWorkLevel, healthLevel, measures, socialLevel } from './measures';
import type { GameState } from './types';

const NOW = new Date(2026, 11, 14, 10, 0).getTime();
const MIN = 60_000;
const base = () => createProfile(emptyState(), 'Nico', [], NOW);

describe('medidas de progreso', () => {
  it('empiezan en nivel 1 y Social en 0 no molesta', () => {
    const m = measures(base(), NOW);
    expect(m.title.name).toBe('Aprendiz');
    expect(m.social).toMatchObject({ level: 1, value: 0 });
    expect(m.deepWork).toMatchObject({ level: 1, value: 0 });
    expect(m.health).toMatchObject({ level: 1, value: 0 });
  });

  it('Social solo cuenta el XP de gremio', () => {
    const s: GameState = {
      ...base(),
      xp: [
        { id: 'a', at: NOW, amount: 60, source: 'guild', sourceId: 'r1', label: 'Gremio' },
        { id: 'b', at: NOW, amount: 500, source: 'quest', sourceId: 'q', label: 'Misión' },
      ],
    };
    expect(socialLevel(s)).toMatchObject({ value: 60, level: 2 }); // Nv 2 a los 50
  });

  it('Deep Work sube por horas de foco: Nv 2 a las 10 h', () => {
    let s = base();
    for (let i = 0; i < 10; i++) s = stopTimer(startTimer(s, null, 0, NOW + i * 120 * MIN), NOW + i * 120 * MIN + 60 * MIN).state;
    expect(deepWorkLevel(s)).toMatchObject({ value: 10, level: 2 });
  });

  it('Salud sube por semanas constantes: Nv 2 a las 2 semanas', () => {
    const s = { ...base(), health: { works: [{ kind: 'templo', week: '2026-11-30' }, { kind: 'templo', week: '2026-12-07' }] } } as unknown as GameState;
    expect(healthLevel(s)).toMatchObject({ value: 2, level: 2 });
  });
});
