import { describe, expect, it } from 'vitest';
import {
  createProfile, currentRest, dayKey, emptyState, endStudyPause, habitAtRisk, habitStreak, pausesToShift, shiftDay,
  startRest, startStudyPause, studyPausedOn,
} from './game';
import { activeDayStreak } from './core';
import { applyInactivity } from './decay';
import type { GameState } from './types';

const NOW = new Date(2026, 11, 24, 10, 0).getTime();
const day = (n: number) => dayKey(shiftDay(NOW, n));
const later = (n: number) => shiftDay(NOW, n);

function base(done: number[]): GameState {
  const s = createProfile(emptyState(), 'Nico', ['Leer'], NOW - 30 * 86_400_000);
  const id = s.habits[0].id;
  return {
    ...s,
    habitCompletions: done.map((n) => ({ id: `c${n}`, habitId: id, day: day(n), at: later(n) })),
    xp: done.map((n) => ({ id: `x${n}`, at: later(n), amount: 500, source: 'habit' as const, sourceId: `c${n}`, label: 'x', attributes: {} })),
  };
}

describe('modo descanso', () => {
  it('protege la racha de cualquier hábito y la racha de días', () => {
    const s = startRest(base([-3, -2, -1]), null, NOW);
    const id = s.habits[0].id;
    expect(currentRest(s, later(6))).not.toBeNull();
    expect(habitStreak(s, id, later(6))).toBe(3);
    expect(activeDayStreak(s, later(6)).days).toBe(3);
    expect(habitAtRisk(s, s.habits[0], later(6))).toBeNull();
  });

  it('no desgasta XP durante el descanso y vuelve a dar un día de gracia', () => {
    const s = startRest(base([-1]), day(4), NOW);
    expect(applyInactivity(s, later(5)).decay ?? []).toEqual([]);
    expect(applyInactivity(s, later(6)).decay ?? []).toEqual([]);
    expect(applyInactivity(s, later(7)).decay?.map((d) => d.day)).toEqual([day(6)]);
  });

  it('una pausa de tarjetas en curso no protege hacia atrás el resto de hábitos', () => {
    let s = startStudyPause(base([]), day(0), null, later(-3));
    s = { ...s, studyPauses: s.studyPauses!.map((p) => ({ ...p, from: day(-3) })) };
    s = startRest(s, null, NOW);
    expect(currentRest(s, NOW)!.from).toBe(day(0));
    expect(pausesToShift(s, NOW).map((p) => p.days)).toEqual([3]);
  });

  it('al terminar el mismo día no deja rastro; después, conserva los días descansados', () => {
    const s = startRest(base([]), null, NOW);
    expect(endStudyPause(s, NOW).studyPauses).toEqual([]);
    const ended = endStudyPause(s, later(3));
    expect(currentRest(ended, later(3))).toBeNull();
    expect(studyPausedOn(ended, day(2))).toBe(true);
    expect(studyPausedOn(ended, day(3))).toBe(false);
  });

  it('si el descanso acaba antes, la pausa de tarjetas que había sigue después', () => {
    let s = startStudyPause(base([]), day(0), day(10), NOW);
    s = startRest(s, day(3), NOW);
    expect(currentRest(s, NOW)!.until).toBe(day(3));
    expect(studyPausedOn(s, day(10))).toBe(true);
    expect(currentRest(s, later(5))).toBeNull();
  });

  it('terminar cierra los descansos duplicados de dos dispositivos', () => {
    let s = base([]);
    s = { ...s, studyPauses: [{ id: 'c', from: day(-1), until: null }, { id: 'a', from: day(-1), until: null, all: true }, { id: 'b', from: day(0), until: null, all: true }] };
    expect(currentRest(s, NOW)!.id).toBe('a');
    expect(currentRest(endStudyPause(s, NOW), NOW)).toBeNull();
    expect(endStudyPause(s, NOW).studyPauses!.filter((p) => p.all && !p.endedOn)).toEqual([]);
  });
});
