import { describe, expect, it } from 'vitest';
import { createProfile, emptyState } from './game';
import { addEvent } from './life';
import { blockStart, checkBlocks, onTimeWeek } from './on-time';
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
