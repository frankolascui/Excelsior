import { describe, expect, it } from 'vitest';
import { compileFormula, GeoError, keyPoints, parseGeometry, prettyFormula, sliderOf } from './geometry';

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
    expect(() => parseGeometry('f = funcion("x; window.x")')).toThrow(/Línea 1/);
  });

  it('explica los errores con su línea', () => {
    expect(() => parseGeometry('A = punto(0, 0)\nB = cosa(1)')).toThrow(/Línea 2: «cosa» no es una orden/);
    expect(() => parseGeometry('s = segmento(A, B)')).toThrow(/«A» no está definido/);
    expect(() => parseGeometry('A = punto(0)')).toThrow(/punto lleva 2 datos/);
    expect(() => parseGeometry('A = punto(0, 0) color=fucsia')).toThrow(/color «fucsia»/);
    expect(() => parseGeometry('A = punto(0,0)\nA = punto(1,1)')).toThrow(/ya existe/);
    expect(() => parseGeometry('')).toThrow(/vacío/);
  });

  it('calcula fórmulas sin ejecutar código: prioridades, potencias y multiplicar sin «*»', () => {
    const f = (s: string, x: number, v?: (n: string) => number) => compileFormula(s, new Set(['a', 'b']))(x, v);
    expect(f('2x^2 - 3x + 1', 2)).toBe(3);
    expect(f('-x^2', 3)).toBe(-9);
    expect(f('2^3^2', 0)).toBe(512);
    expect(f('(x-1)(x+2)', 2)).toBe(4);
    expect(f('3(x+1)', 1)).toBe(6);
    expect(f('sen(pi/2) + raiz(x)', 9)).toBeCloseTo(4);
    expect(f('a x + b', 2, (n) => (n === 'a' ? 3 : 1))).toBe(7);
    expect(f('x**2', 4)).toBe(16);
    expect(() => compileFormula('constructor(x)')).toThrow(/no es x/);
    expect(() => compileFormula('(x+1')).toThrow(/paréntesis/);
    expect(() => compileFormula('x +')).toThrow(/incompleta/);
    expect(() => compileFormula('sin x')).toThrow(/paréntesis/);
  });

  it('deslizadores y puntos sobre una curva', () => {
    const g = parseGeometry('a = deslizador(-2, 4, 1)\nf = funcion("a*x^2")\nP = sobre(f, 1)\nt = tangente(f, P) medida');
    expect(sliderOf(g.commands[0])).toEqual({ id: 'a', min: -2, max: 4, value: 1, step: 0.06, label: 'a' });
    expect(sliderOf(parseGeometry('k = deslizador(10, 0)').commands[0])).toMatchObject({ min: 0, max: 10, value: 5 });
    expect(g.commands[2]).toMatchObject({ fn: 'sobre', label: 'P' });
    expect(() => parseGeometry('f = funcion("a*x")')).toThrow(/«a» no es/);
    expect(() => parseGeometry('deslizador(0, 1)')).toThrow(/necesita nombre/);
    expect(() => parseGeometry('f = funcion("x")\nP = sobre(f, "1")')).toThrow(/sobre va con/);
  });

  it('encuentra los puntos clave como Desmos: raíces, corte con y, máximos, mínimos y cortes entre curvas', () => {
    const f = (x: number) => x * x / 2 - 2;
    const pts = keyPoints([f], -4, 4);
    expect(pts.filter((p) => p.kind === 'raiz').map((p) => p.x).sort((a, b) => a - b)).toEqual([-2, 2]);
    expect(pts.find((p) => p.kind === 'min')).toMatchObject({ x: 0, y: -2 });
    expect(pts.filter((p) => p.kind === 'corte-y')).toHaveLength(0); // coincide con el mínimo
    const cut = keyPoints([f, (x) => x], -4, 4).filter((p) => p.kind === 'interseccion').map((p) => p.x).sort((a, b) => a - b);
    expect(cut[0]).toBeCloseTo(1 - Math.sqrt(5), 5);
    expect(cut[1]).toBeCloseTo(1 + Math.sqrt(5), 5);
    expect(keyPoints([(x) => 1 / x], -3, 3).filter((p) => p.kind === 'raiz')).toHaveLength(0); // la asíntota no es raíz
    expect(keyPoints([Math.sin], -4, 4).filter((p) => p.kind === 'max')[0].x).toBeCloseTo(Math.PI / 2, 5);
  });

  it('escribe las fórmulas bonitas', () => {
    expect(prettyFormula('x^2/2 - 2')).toBe('x²/2 − 2');
    expect(prettyFormula('-x^3+2*x')).toBe('−x³ + 2·x');
    expect(prettyFormula('sqrt(x) * pi')).toBe('√(x)·π');
  });
});

import { dataOf as _dataOf, rowsOf as _rowsOf } from './geometry';
describe('tabla (estilo Desmos)', () => {
  it('lee tablas de datos y de función', () => {
    const g = parseGeometry('f = funcion("x^2")\nT = tabla(f, -2, 2, 1)\nD = tabla("1,2,3", "2,4,9")');
    expect(_rowsOf(g.commands[1])).toEqual([-2, -1, 0, 1, 2]);
    expect(_dataOf('1, 2, 3', '2,4,9')).toEqual({ xs: [1, 2, 3], ys: [2, 4, 9] });
  });
  it('avisa si faltan datos o la función no existe', () => {
    expect(() => parseGeometry('D = tabla("1,2", "3")')).toThrow(/mismas x/);
    expect(() => parseGeometry('A = punto(0,0)\nT = tabla(A, 0, 1)')).toThrow(/funcion/);
    expect(() => parseGeometry('f = funcion("x")\nT = tabla(f, 0, 1000, 1)')).toThrow(/40 filas/);
  });
});
