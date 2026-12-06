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

import { cellValue } from './insert';
describe('cellValue', () => {
  it('sin cambios no devuelve nada', () => { expect(cellValue('1,33', '1,33')).toBeNull(); });
  it('cambio válido (coma o punto)', () => { expect(cellValue('2,5', '1,33')).toBe(2.5); expect(cellValue('3.1', '1')).toBe(3.1); });
  it('vacío o texto raro: nada', () => { expect(cellValue(' ', '1')).toBeNull(); expect(cellValue('abc', '1')).toBeNull(); });
});
