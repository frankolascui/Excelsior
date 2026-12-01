import { describe, expect, it } from 'vitest';
import { edgePoint, parseSketch } from './sketch';

describe('parseSketch', () => {
  it('lee figuras, flechas entre figuras, pasos y opciones', () => {
    const s = parseSketch([
      'claro',
      'boca = caja(0, 0, 4, 2, "Boca")  // comentario',
      'esto = caja(0, 4, 4, 2, "Estómago") color=rojo relleno',
      'flecha(boca, esto, "bolo # no es comentario")',
      '---',
      'texto(8, 5, "Ácido\\n+ pepsina")',
      'c = circulo(8, 1, 1) relleno=solido discontinua grosor=3',
    ].join('\n'));
    expect(s.light).toBe(true);
    expect(s.steps).toBe(2);
    expect(s.items).toHaveLength(5);
    const [boca, esto, fl, tx, c] = s.items;
    expect(boca.shape).toEqual({ kind: 'caja', cx: 2, cy: 1, hw: 2, hh: 1 });
    expect(esto).toMatchObject({ color: '#ef4444', fill: 'hachure' });
    expect(fl.points).toEqual([[2, 2], [2, 4]]);
    expect(fl.text).toBe('bolo # no es comentario');
    expect(tx).toMatchObject({ step: 1, at: [8, 5], text: 'Ácido\n+ pepsina' });
    expect(c).toMatchObject({ fill: 'solid', dashed: true, width: 3 });
    expect(s.box.x).toBeLessThan(0);
    expect(s.box.x + s.box.w).toBeGreaterThan(9);
  });

  it('las flechas salen del borde de círculos y rombos', () => {
    expect(edgePoint({ kind: 'circulo', cx: 0, cy: 0, hw: 2, hh: 2 }, 3, 4)).toEqual([1.2, 1.6]);
    const [x, y] = edgePoint({ kind: 'rombo', cx: 0, cy: 0, hw: 2, hh: 1 }, 1, 0);
    expect([x, y]).toEqual([2, 0]);
  });

  it('dice qué línea falla y por qué', () => {
    expect(() => parseSketch('caja(0, 0, 4)')).toThrow('Línea 1: caja se escribe caja(x, y, ancho, alto, "texto")');
    expect(() => parseSketch('\nflecha(a, b)')).toThrow('Línea 2: «a» no es un número ni una figura');
    expect(() => parseSketch('dibuja(1)')).toThrow('no es una orden conocida');
    expect(() => parseSketch('texto(0, 0, "x") color=fucsia')).toThrow('color «fucsia»');
    expect(() => parseSketch('a = caja(0,0,1,1)\na = caja(2,2,1,1)')).toThrow('«a» ya existe');
    expect(() => parseSketch('')).toThrow('vacía');
  });
});
