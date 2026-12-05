import { describe, expect, it } from 'vitest';
import { parseLamina, sameAnswer } from './lamina';

describe('parseLamina', () => {
  it('lee imagen, título y chinchetas', () => {
    const l = parseLamina('imagen: corazon.png\ntitulo: El corazón\n2 | 60, 20 | Vena cava | nota\n1 | 32 41 | Aorta');
    expect(l.image).toBe('corazon.png');
    expect(l.title).toBe('El corazón');
    expect(l.pins.map((p) => p.n)).toEqual([1, 2]);
    expect(l.pins[0]).toMatchObject({ x: 32, y: 41, label: 'Aorta' });
    expect(l.pins[1].note).toBe('nota');
  });
  it('da errores con línea', () => {
    expect(() => parseLamina('1 | 10, 10 | A')).toThrow(/falta la imagen/);
    expect(() => parseLamina('imagen: a.png\n1 | 120, 10 | A')).toThrow(/Línea 2/);
    expect(() => parseLamina('imagen: a.png\n1 | 1, 1 | A\n1 | 2, 2 | B')).toThrow(/ya existe/);
    expect(() => parseLamina('imagen: a.png')).toThrow(/chinchetas/);
  });
});
describe('sameAnswer', () => {
  it('ignora tildes y mayúsculas y perdona una errata', () => {
    expect(sameAnswer('AORTA', 'Aorta')).toBe(true);
    expect(sameAnswer('ventriculo izquierdo', 'Ventrículo izquierdo')).toBe(true);
    expect(sameAnswer('ventriculo izquierdp', 'Ventrículo izquierdo')).toBe(true);
    expect(sameAnswer('vena', 'Aorta')).toBe(false);
    expect(sameAnswer('', 'Aorta')).toBe(false);
  });
});
