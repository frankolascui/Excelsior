import { describe, expect, it } from 'vitest';
import { GeoError, parseGeometry } from './geometry';

describe('parseGeometry', () => {
  const MEDIATRIZ = `claro
A = punto(0, 0)
B = punto(6, 0)
s = segmento(A, B)
---
c1 = circulo(A, B) discontinua color=azul
c2 = circulo(B, A) discontinua color=verde
---
m = mediatriz(A, B) color=rojo nombre="Mediatriz"`;

  it('lee órdenes, pasos y opciones', () => {
    const g = parseGeometry(MEDIATRIZ);
    expect(g).toMatchObject({ steps: 3, light: true, axes: false });
    expect(g.commands.map((c) => [c.id, c.fn, c.step])).toEqual([
      ['A', 'punto', 0], ['B', 'punto', 0], ['s', 'segmento', 0], ['c1', 'circulo', 1], ['c2', 'circulo', 1], ['m', 'mediatriz', 2],
    ]);
    expect(g.commands[0]).toMatchObject({ args: [{ kind: 'num', value: 0 }, { kind: 'num', value: 0 }], label: 'A' });
    expect(g.commands[3]).toMatchObject({ dashed: true, color: '#3b82f6', args: [{ kind: 'ref', name: 'A' }, { kind: 'ref', name: 'B' }] });
    expect(g.commands[5].label).toBe('Mediatriz');
  });

  it('acepta tildes, comentarios, cuentas sencillas y órdenes sin nombre', () => {
    const g = parseGeometry('ejes\nP = punto(3/2, -1.5) // un punto\npolígono(P, punto2, P)'.replace('punto2', 'P'));
    expect(g.axes).toBe(true);
    expect(g.commands[0].args[0]).toEqual({ kind: 'num', value: 1.5 });
    expect(g.commands[1]).toMatchObject({ id: '_1', fn: 'poligono' });
  });

  it('las fórmulas solo pueden llevar matemáticas', () => {
    const f = parseGeometry('f = funcion("sin(x) + x^2/2", -3, 3) nombre="f(x)"').commands[0];
    expect(f).toMatchObject({ fn: 'funcion', label: 'f(x)', args: [{ kind: 'str', value: 'sin(x) + x^2/2' }, { kind: 'num', value: -3 }, { kind: 'num', value: 3 }] });
    expect(() => parseGeometry('f = funcion("alert(1)")')).toThrow(GeoError);
    expect(() => parseGeometry('f = funcion("x; window.x")')).toThrow(/solo valen/);
  });

  it('explica los errores con su línea', () => {
    expect(() => parseGeometry('A = punto(0, 0)\nB = cosa(1)')).toThrow(/Línea 2: «cosa» no es una orden/);
    expect(() => parseGeometry('s = segmento(A, B)')).toThrow(/«A» no está definido/);
    expect(() => parseGeometry('A = punto(0)')).toThrow(/punto lleva 2 datos/);
    expect(() => parseGeometry('A = punto(0, 0) color=fucsia')).toThrow(/color «fucsia»/);
    expect(() => parseGeometry('A = punto(0,0)\nA = punto(1,1)')).toThrow(/ya existe/);
    expect(() => parseGeometry('')).toThrow(/vacío/);
  });
});
