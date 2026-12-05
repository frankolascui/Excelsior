import { describe, expect, it } from 'vitest';
import { emptyBoard, hitShape, mergeBoards, moveItem, normalize, rebase, type BoardData, type Shape, type Stroke } from './board';

const st = (x: number): Stroke => ({ c: 'tinta', w: 4, p: [[x, 0, 0.5], [x + 10, 0, 0.5]] });
const board = (...xs: number[]): BoardData => ({ ...emptyBoard(), strokes: xs.map(st) });

describe('normalize', () => {
  it('lee el formato antiguo por páginas y descarta lo roto', () => {
    const b = normalize({ pages: [[{ c: 'tinta', w: 2, p: [[0.5, 0.5, 0.5]] }]], light: true });
    expect(b.strokes[0].p[0]).toEqual([400, 400, 0.5]);
    expect(normalize({ strokes: [null, { c: 1 }], shapes: [{ k: 'x' }], texts: 'no' })).toEqual(emptyBoard());
  });
  it('guarda la marca de la nube', () => {
    const b = normalize({ strokes: [], uid: 'u', ver: 'v', dirty: true });
    expect([b.uid, b.ver, b.dirty]).toEqual(['u', 'v', true]);
  });
});

describe('mergeBoards', () => {
  it('une sin repetir y sin perder nada', () => {
    const m = mergeBoards(board(1, 2), board(2, 3));
    expect(m.strokes.map((s) => s.p[0][0])).toEqual([1, 2, 3]);
  });
});

describe('rebase', () => {
  it('lleva a la copia de la nube lo añadido y lo borrado en pantalla', () => {
    const base = board(1, 2);
    const mine = board(2, 5); // borré 1, añadí 5
    const theirs = board(1, 2, 9); // la nube trajo 9
    expect(rebase(base, mine, theirs).strokes.map((s) => s.p[0][0])).toEqual([2, 9, 5]);
  });
  it('sin cambios en pantalla, queda la nube', () => {
    expect(rebase(board(1), board(1), board(7))).toEqual(board(7));
  });
});

describe('figuras', () => {
  const rect: Shape = { k: 'rect', a: [0, 0], b: [100, 50], c: 'tinta', w: 2 };
  it('se tocan por el borde, no por dentro', () => {
    expect(hitShape(rect, 50, 1, 4)).toBe(true);
    expect(hitShape(rect, 50, 25, 4)).toBe(false);
    expect(hitShape({ ...rect, k: 'ellipse' }, 100, 25, 4)).toBe(true);
    expect(hitShape({ ...rect, k: 'line' }, 50, 25, 4)).toBe(true);
  });
  it('se mueven', () => {
    const b = moveItem({ ...emptyBoard(), shapes: [rect] }, { kind: 'shapes', i: 0 }, 10, 5);
    expect(b.shapes[0].a).toEqual([10, 5]);
    expect(b.shapes[0].b).toEqual([110, 55]);
  });
});
