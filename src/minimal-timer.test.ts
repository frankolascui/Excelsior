import { describe, expect, it } from 'vitest';
import { splitMinutes } from './minimal-timer';

describe('splitMinutes', () => {
  it('cuenta atrás: redondea hacia arriba', () => {
    expect(splitMinutes(50 * 60_000)).toEqual({ h: 0, m: 50 });
    expect(splitMinutes(49 * 60_000 + 1000)).toEqual({ h: 0, m: 50 });
    expect(splitMinutes(1000)).toEqual({ h: 0, m: 1 });
    expect(splitMinutes(0)).toEqual({ h: 0, m: 0 });
  });
  it('sesión libre: redondea hacia abajo y pasa a horas', () => {
    expect(splitMinutes(59_999, true)).toEqual({ h: 0, m: 0 });
    expect(splitMinutes(61 * 60_000, true)).toEqual({ h: 1, m: 1 });
  });
  it('90 minutos son 1 h 30', () => {
    expect(splitMinutes(90 * 60_000)).toEqual({ h: 1, m: 30 });
  });
});
