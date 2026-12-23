import { describe, expect, it } from 'vitest';
import { deepWorkVsBase } from './dw-base';
import type { DeepWorkSession, GameState } from './types';

const at = (d: string) => new Date(`${d}T12:00:00`).getTime();
const ses = (d: string, minutes: number) => ({ id: d, endedAt: at(d), minutes }) as DeepWorkSession;
const state = (...sessions: DeepWorkSession[]) => ({ sessions }) as GameState;
const now = at('2026-12-23'); // miércoles; la semana empieza el 21

describe('deepWorkVsBase', () => {
  it('sin sesiones o solo de esta semana no hay base', () => {
    expect(deepWorkVsBase(state(), now)).toBeNull();
    expect(deepWorkVsBase(state(ses('2026-12-22', 60)), now)).toBeNull();
  });
  it('media de las 4 semanas anteriores, contando las vacías', () => {
    const s = state(ses('2026-11-01', 999), ses('2026-11-24', 120), ses('2026-12-08', 120), ses('2026-12-22', 90));
    expect(deepWorkVsBase(s, now)).toEqual({ week: 90, base: 60 });
  });
  it('si llevas menos de 4 semanas, divide por las que llevas', () => {
    expect(deepWorkVsBase(state(ses('2026-12-10', 60), ses('2026-12-15', 120)), now)).toEqual({ week: 0, base: 90 });
  });
});
