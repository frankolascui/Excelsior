import { describe, expect, it } from 'vitest';
import { parseLamina, parsePinCard, pinCards, sameAnswer } from './lamina';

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

describe('tarjetas de chincheta', () => {
  const ID = '11111111-2222-3333-4444-555555555555';
  const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ n: i + 1, x: i, y: i, label: `P${i + 1}` }));
  it('una sola tarjeta con todas las partes si son 10 o menos', () => {
    const c = pinCards(ID, 'a.png', mk(6));
    expect(c).toHaveLength(1);
    expect(c[0].back).toContain('6. **P6**');
  });
  it('más de 10: se reparte en dos tarjetas iguales', () => {
    expect(pinCards(ID, 'a.png', mk(13)).map((c) => c.back.split('\n').length)).toEqual([7, 6]);
    expect(pinCards(ID, 'a.png', mk(20))).toHaveLength(2);
    expect(pinCards(ID, 'a.png', mk(21))).toHaveLength(3);
  });
  it('la tarjeta se puede leer de vuelta', () => {
    const c = pinCards(ID, 'corazon.png', mk(3))[0];
    const code = c.front.split('```laminapin\n')[1].split('\n```')[0];
    expect(parsePinCard(code)).toEqual({ pageId: ID, image: 'corazon.png', pins: [{ n: 1, x: 0, y: 0 }, { n: 2, x: 1, y: 1 }, { n: 3, x: 2, y: 2 }] });
  });
  it('rechaza datos raros', () => {
    expect(parsePinCard('pagina: <script>\nimagen: a.png\npin: 1 | 1, 2')).toBeNull();
    expect(parsePinCard(`pagina: ${ID}\nimagen: a.png\npin: 1 | 500, 2`)).toBeNull();
  });
});
