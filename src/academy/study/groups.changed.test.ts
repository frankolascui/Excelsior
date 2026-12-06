import { describe, expect, it, vi } from 'vitest';

const chain = (rows: unknown[]) => {
  const q: Record<string, unknown> = {};
  for (const k of ['update', 'delete', 'eq', 'select']) q[k] = () => q;
  (q as { then: unknown }).then = (ok: (v: unknown) => unknown) => ok({ data: rows, error: null });
  return q;
};
let rows: unknown[] = [];
vi.mock('../cloud', () => ({ sb: () => ({ from: () => chain(rows) }) }));
vi.mock('../../cloud', () => ({ getUserId: () => 'u' }));

describe('RLS que rechaza en silencio (D)', () => {
  it('renombrar sin permiso (0 filas) da error, no «hecho»', async () => {
    const g = await import('./groups');
    rows = [];
    await expect(g.renameGroup('g', 'x')).rejects.toThrow(/permiso/);
    rows = [{ id: 'g' }];
    await expect(g.renameGroup('g', 'x')).resolves.toBeUndefined();
  });
});
