import { describe, expect, it } from 'vitest';
import { DEFAULT_WINDOW, SLEEP_WINDOW, closeDay, closingRef, dayClosed, inWindow, shouldAutoOpen, windowMinutes } from './dayclose';
import { dayLog } from './life';
import { dayKey } from './game';
import type { GameState } from './types';

const at = (h: number) => new Date(2026, 11, 9, h, 30).getTime();
const empty = { dayLogs: [] } as unknown as GameState;

describe('cierre del día', () => {
  it('la franja por defecto es 20–23', () => {
    expect(inWindow(at(19), DEFAULT_WINDOW)).toBe(false);
    expect(inWindow(at(20), DEFAULT_WINDOW)).toBe(true);
    expect(inWindow(at(22), DEFAULT_WINDOW)).toBe(true);
    expect(inWindow(at(23), DEFAULT_WINDOW)).toBe(false);
  });
  it('una franja que cruza la medianoche vale', () => {
    const w = { ...DEFAULT_WINDOW, from: 22, to: 2 };
    expect(inWindow(at(23), w)).toBe(true);
    expect(inWindow(at(1), w)).toBe(true);
    expect(inWindow(at(12), w)).toBe(false);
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
  it('por defecto: 1 h antes de dormir hasta 1 h antes de levantarte', () => {
    // levantarse 07:00 con 8,5 h en cama → cama 22:30 → franja 21:30 a 06:00
    expect(windowMinutes(SLEEP_WINDOW, { levantar: '07:00', horas: 8.5 })).toEqual([21 * 60 + 30, 6 * 60]);
    expect(inWindow(new Date(2026, 11, 9, 21, 29).getTime(), SLEEP_WINDOW)).toBe(false);
    expect(inWindow(new Date(2026, 11, 9, 21, 30).getTime(), SLEEP_WINDOW)).toBe(true);
    expect(inWindow(new Date(2026, 11, 10, 5, 59).getTime(), SLEEP_WINDOW)).toBe(true);
    expect(inWindow(new Date(2026, 11, 10, 6, 0).getTime(), SLEEP_WINDOW)).toBe(false);
  });
  it('de madrugada se cierra el día anterior', () => {
    const t = new Date(2026, 11, 10, 1, 0).getTime();
    expect(dayKey(closingRef(t, SLEEP_WINDOW))).toBe('2026-12-09');
    expect(dayKey(closingRef(new Date(2026, 11, 9, 22, 0).getTime(), SLEEP_WINDOW))).toBe('2026-12-09');
  });
});
