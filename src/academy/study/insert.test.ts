import { describe, expect, it } from 'vitest';
import { insertLine } from './insert';

describe('insertLine', () => {
  it('añade en su propia línea', () => { expect(insertLine('ab', 1, 'X')).toBe('a\nX\nb'); });
  it('conserva lo escrito mientras subía la imagen (usa el texto actual)', () => {
    const current = 'hola mundo, texto nuevo';
    expect(insertLine(current, 4, '![](a.webp)')).toBe('hola\n![](a.webp)\n mundo, texto nuevo');
  });
  it('posición fuera de rango no rompe', () => { expect(insertLine('ab', 99, 'X')).toBe('ab\nX\n'); });
});

import { pickUpdateTargets } from './insert';
describe('pickUpdateTargets (Binder)', () => {
  it('dos archivos con el mismo título: solo el primero actualiza la hoja', () => {
    const ex = new Map([['tema 1', { id: 'p1' }]]);
    expect(pickUpdateTargets(['Tema 1', 'Tema 1', 'Otro'], ex, (t) => t.toLowerCase())).toEqual([{ id: 'p1' }, undefined, undefined]);
  });
});
