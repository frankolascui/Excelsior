import { describe, expect, it } from 'vitest';
import { addQuest, completeQuest, createProfile, emptyState } from './game';
import { addBlockTask, addEvent } from './life';
import { blockStart, blockToTomorrow, cancelBlock, checkBlocks, currentBlock, pendingBlocks, delayBlock, delayedTime, delayRest, onTimeWeek } from './on-time';
import type { DeepWorkSession, GameState } from './types';

const NOW = new Date(2026, 11, 20, 9, 0).getTime();
const base = (): GameState => addEvent(createProfile(emptyState(), 'Nico', [], NOW), { title: 'Mates', day: '2026-12-20', time: '10:00', kind: 'bloque' }, NOW);
const sess = (at: number): DeepWorkSession => ({ id: 's' + at, questId: null, label: 'x', startedAt: at, endedAt: at + 50 * 60_000, minutes: 50 });

describe('a su hora', () => {
  it('antes de la hora: próximo', () => {
    expect(checkBlocks(base(), '2026-12-20', NOW)[0].status).toBe('next');
  });
  it('en la ventana sin sesión: ahora', () => {
    expect(checkBlocks(base(), '2026-12-20', blockStart('2026-12-20', '10:05'))[0].status).toBe('now');
  });
  it('pasada la ventana sin sesión: tarde', () => {
    expect(checkBlocks(base(), '2026-12-20', blockStart('2026-12-20', '10:30'))[0].status).toBe('late');
  });
  it('sesión a las 10:08: a su hora; a las 10:25: empezó tarde', () => {
    const t = blockStart('2026-12-20', '11:00');
    const a = { ...base(), sessions: [sess(blockStart('2026-12-20', '10:08'))] };
    const b = { ...base(), sessions: [sess(blockStart('2026-12-20', '10:25'))] };
    expect(checkBlocks(a, '2026-12-20', t)[0].status).toBe('on-time');
    expect(checkBlocks(b, '2026-12-20', t)[0].status).toBe('late-start');
  });
  it('la semana cuenta solo bloques pasados', () => {
    const s = { ...base(), sessions: [sess(blockStart('2026-12-20', '10:00'))] };
    expect(onTimeWeek(base(), NOW)).toEqual({ onTime: 0, total: 0 });
    expect(onTimeWeek(s, blockStart('2026-12-20', '12:00'))).toEqual({ onTime: 1, total: 1 });
  });
});

describe('ajustar hoy', () => {
  const day = '2026-12-20';
  const at = (t: string) => blockStart(day, t);
  const ev = (s: GameState) => checkBlocks(s, day, NOW)[0]?.event;
  it('atrasa 30 min y conserva la duración', () => {
    const s = base();
    expect(ev(delayBlock(s, ev(s), 30, NOW))).toMatchObject({ time: '10:30', end: '11:30' });
  });
  it('si ya pasó su hora, cuenta desde ahora', () => {
    expect(delayedTime(ev(base()), 30, at('12:02'))).toEqual({ time: '12:35', end: '13:35' });
  });
  it('no deja pasar de medianoche', () => {
    expect(delayedTime(ev(base()), 60, at('23:00'))).toBeNull();
  });
  it('a mañana y quitar', () => {
    const b = base();
    const s = blockToTomorrow(b, ev(b), NOW);
    expect(checkBlocks(s, day, NOW)).toHaveLength(0);
    expect(checkBlocks(s, '2026-12-21', NOW)[0].event.time).toBe('10:00');
    expect(checkBlocks(cancelBlock(b, ev(b)), day, NOW)).toHaveLength(0);
  });
  it('en una serie solo cambia hoy', () => {
    const s = addEvent(createProfile(emptyState(), 'Nico', [], NOW), { title: 'Mates', day, time: '10:00', kind: 'bloque', repeat: 'daily' }, NOW);
    const moved = delayRest(s, 30, NOW);
    expect(ev(moved).time).toBe('10:30');
    expect(checkBlocks(moved, '2026-12-21', NOW)[0].event.time).toBe('10:00');
  });
  it('el bloque con la sesión en marcha no sale tarde', () => {
    const s = { ...base(), activeTimer: { startedAt: at('10:02') } as GameState['activeTimer'] };
    expect(checkBlocks(s, day, at('10:40'))[0].status).toBe('on-time');
  });
});

describe('qué bloque enseña Hoy', () => {
  const day = '2026-12-20';
  const at = (t: string) => blockStart(day, t);
  const two = () => addEvent(base(), { title: 'Física', day, time: '16:00', end: '17:00', kind: 'bloque' }, NOW);
  const shown = (t: string) => currentBlock(checkBlocks(two(), day, at(t)), at(t))?.event.title;
  it('el de ahora gana al que se pasó por la mañana', () => {
    expect(shown('09:00')).toBe('Mates');
    expect(shown('10:30')).toBe('Mates'); // tarde, pero aún dentro de su hora
    expect(shown('12:00')).toBe('Física'); // el primero ya terminó: el próximo
    expect(shown('16:00')).toBe('Física');
    expect(shown('18:00')).toBe('Física');
  });
  it('un bloque con todo lo suyo hecho no está pendiente ni cuenta como tarde', () => {
    let s = addQuest(base(), 'Ejercicios', 'daily', NOW);
    s = addBlockTask(s, s.events![0].id, { kind: 'quest', id: s.quests[0].id });
    expect(checkBlocks(s, day, at('12:00'))[0].status).toBe('late');
    s = completeQuest(s, s.quests[0].id, at('10:40')).state;
    expect(checkBlocks(s, day, at('12:00'))[0].status).toBe('done');
    expect(pendingBlocks(s, at('12:00'))).toEqual([]);
    expect(onTimeWeek(s, at('12:00'))).toEqual({ onTime: 0, total: 0 });
  });
});
