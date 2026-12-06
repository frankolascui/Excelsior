import { describe, expect, it } from 'vitest';
import { dueToRestore } from './undodue';

const now = new Date('2026-12-06T10:00:00Z');
describe('dueToRestore', () => {
  it('tarjeta del repaso final: vuelve a su fecha real', () => {
    expect(dueToRestore('2026-12-06T10:00:00Z', '2026-12-20T00:00:00Z', now)).toBe('2026-12-20T00:00:00Z');
  });
  it('si ya se respondió una vez (fecha futura), se deja como está', () => {
    expect(dueToRestore('2026-12-06T10:10:00Z', '2026-12-20T00:00:00Z', now)).toBe('2026-12-06T10:10:00Z');
  });
  it('tarjeta normal: sin cambios', () => {
    expect(dueToRestore('2026-12-05T00:00:00Z', undefined, now)).toBe('2026-12-05T00:00:00Z');
  });
});

import { leechNow } from './undodue';
import { becomesLeech } from './srs';
describe('leechNow', () => {
  it('solo cuenta si el fallo sumó un olvido', () => {
    expect(leechNow(1, 7, 8, becomesLeech)).toBe(true);
    expect(leechNow(1, 8, 8, becomesLeech)).toBe(false); // fallo en aprendizaje: no suma
    expect(leechNow(3, 7, 8, becomesLeech)).toBe(false);
  });
});
