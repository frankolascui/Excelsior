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
