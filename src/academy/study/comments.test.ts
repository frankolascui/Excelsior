import { describe, expect, it } from 'vitest';
import { stripComment } from './comments';

describe('stripComment', () => {
  it('quita // y # de línea', () => {
    expect(stripComment('punto(1,2) // mi punto')).toBe('punto(1,2)');
    expect(stripComment('# todo')).toBe('');
    expect(stripComment('f(x) # nota')).toBe('f(x)');
  });
  it('no corta los colores', () => {
    expect(stripComment('funcion(x^2) color=#e11d48')).toBe('funcion(x^2) color=#e11d48');
    expect(stripComment('funcion(x^2) #e11d48')).toBe('funcion(x^2) #e11d48');
    expect(stripComment('texto(0,0,"#1 y // 2")')).toBe('texto(0,0,"#1 y // 2")');
  });
  it('no corta URLs', () => { expect(stripComment('imagen https://a.b/c')).toBe('imagen https://a.b/c'); });
});
