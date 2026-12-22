import { describe, expect, it } from 'vitest';
import { emptyState, pomodoroStep, startTimer, stopTimer } from './game';

const MIN = 60_000;
const T0 = new Date(2026, 11, 22, 10, 0).getTime();
const start = () => startTimer(emptyState(), null, 0, T0, { pomodoro: { focus: 50, rest: 10 } });

describe('Pomodoro con la app cerrada', () => {
  it('el foco acaba al cumplirse el bloque', () => {
    const t = pomodoroStep(start(), T0 + 55 * MIN).activeTimer!;
    expect(t.focusMs).toBe(50 * MIN);
    expect(t.phaseStartedAt).toBe(T0 + 50 * MIN);
  });
  it('olvidado todo el día: guarda el bloque y acaba con el descanso', () => {
    const r = stopTimer(start(), T0 + 14 * 60 * MIN);
    expect(r.session).toMatchObject({ minutes: 50, breakMinutes: 10, endedAt: T0 + 60 * MIN });
  });
});
