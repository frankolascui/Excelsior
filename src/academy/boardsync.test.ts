// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

let user = 'B';
vi.mock('../cloud', () => ({ getUserId: () => user, adminReadOnly: () => false }));
vi.mock('./cloud', () => ({ sb: () => ({}) }));

describe('saveLocal con dos cuentas en el mismo navegador', () => {
  beforeEach(() => localStorage.clear());
  it('lo que dibuja B sobre la copia de A se guarda como de B y pendiente de subir', async () => {
    const { saveLocal, readLocal, BOARD_PREFIX } = await import('./boardSync');
    const { emptyBoard } = await import('./study/board');
    const key = `${BOARD_PREFIX}x`;
    localStorage.setItem(key, JSON.stringify({ ...emptyBoard(), uid: 'A', ver: 'v1', dirty: false }));
    const data = { ...emptyBoard(), strokes: [{ id: 's', pts: [[0, 0], [5, 5]], color: '#fff', w: 2 }] } as never;
    saveLocal(key, data, { x: 0, y: 0, z: 1 } as never);
    const out = readLocal(key);
    expect(out.uid).toBe('B');
    expect(out.dirty).toBe(true);
    expect(out.ver).toBeUndefined();
  });
});
