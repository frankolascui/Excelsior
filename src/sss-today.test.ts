import { describe, expect, it } from 'vitest';
import { createProfile, emptyState, xpOnDay, dayKey } from './game';
import { reconcileSssXp, sssSourceId, type SssPractice } from './sss-today';
import { dedupeDerived } from './merge';

const now = Date.UTC(2026, 11, 12, 12);
const base = () => createProfile(emptyState(), 'Nico', [], now);
const p = (patch: Partial<SssPractice> = {}): SssPractice => ({ id: 's1:2026-12-12', day: '2026-12-12', goalId: 'g1', stepId: 's1', pathTitle: 'Backflip', title: 'Tuck jump', drill: '3x8', xp: 15, doneAt: now, ...patch });

describe('prácticas de SSS en Excelsior', () => {
  it('da el XP una sola vez por práctica hecha', () => {
    const a = reconcileSssXp(base(), [p()], now);
    expect(a.xp).toBe(15);
    expect(a.state.xp.filter((t) => t.sourceId === sssSourceId('s1:2026-12-12'))).toHaveLength(1);
    const b = reconcileSssXp(a.state, [p()], now);
    expect(b.xp).toBe(0);
    expect(b.state).toBe(a.state);
  });
  it('deshacer (aquí o en SSS) quita el XP', () => {
    const a = reconcileSssXp(base(), [p({ xp: 30 })], now);
    const b = reconcileSssXp(a.state, [p({ doneAt: null })], now);
    expect(b.state.xp.some((t) => t.sourceId?.startsWith('sss:'))).toBe(false);
  });
  it('sin hacer no da nada', () => {
    const s = base();
    expect(reconcileSssXp(s, [p({ doneAt: null })], now).state).toBe(s);
  });
  it('cuenta en el tope diario de misiones', () => {
    const many = Array.from({ length: 40 }, (_, i) => p({ id: `x${i}`, xp: 50 }));
    const r = reconcileSssXp(base(), many, now);
    expect(xpOnDay(r.state, dayKey(now), 'quest')).toBeLessThan(40 * 50);
  });
  it('dos dispositivos que apuntan la misma práctica se quedan con un solo XP', () => {
    const a = reconcileSssXp(base(), [p()], now).state;
    const dup = { ...a, xp: [...a.xp, { ...a.xp[a.xp.length - 1], id: 'otro' }] };
    expect(dedupeDerived(dup).xp.filter((t) => t.sourceId?.startsWith('sss:'))).toHaveLength(1);
  });
});
