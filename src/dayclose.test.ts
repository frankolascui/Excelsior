import { describe, expect, it } from 'vitest';
import { DEFAULT_WINDOW, closeDay, dayClosed, inWindow, shouldAutoOpen } from './dayclose';
import { dayLog } from './life';
import { dayKey } from './game';
import type { GameState } from './types';

const at = (h: number) => new Date(2026, 11, 9, h, 30).getTime();
const empty = { dayLogs: [] } as unknown as GameState;

describe('cierre del día', () => {
  it('la franja por defecto es 20–23', () => {
    expect(inWindow(19, DEFAULT_WINDOW)).toBe(false);
    expect(inWindow(20, DEFAULT_WINDOW)).toBe(true);
    expect(inWindow(22, DEFAULT_WINDOW)).toBe(true);
    expect(inWindow(23, DEFAULT_WINDOW)).toBe(false);
  });
  it('una franja que cruza la medianoche vale', () => {
    const w = { auto: true, from: 22, to: 2 };
    expect(inWindow(23, w)).toBe(true);
    expect(inWindow(1, w)).toBe(true);
    expect(inWindow(12, w)).toBe(false);
  });
  it('se abre solo en la franja, una vez', () => {
    expect(shouldAutoOpen(empty, at(21), DEFAULT_WINDOW, null)).toBe(true);
    expect(shouldAutoOpen(empty, at(15), DEFAULT_WINDOW, null)).toBe(false);
    expect(shouldAutoOpen(empty, at(21), DEFAULT_WINDOW, dayKey(at(21)))).toBe(false);
    expect(shouldAutoOpen(empty, at(21), { ...DEFAULT_WINDOW, auto: false }, null)).toBe(false);
  });
  it('cerrado el día, no vuelve a abrirse', () => {
    const s = closeDay(empty, { thanks: ' mi familia ', advanced: '' }, at(21));
    expect(dayClosed(s, dayKey(at(21)))).toBe(true);
    expect(dayLog(s, dayKey(at(21)))?.thanks).toBe('mi familia');
    expect(shouldAutoOpen(s, at(22), DEFAULT_WINDOW, null)).toBe(false);
  });
});
