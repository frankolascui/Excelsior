import { describe, expect, it } from 'vitest';
import { inCardOrder } from './order';

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

describe('inCardOrder (deshacer y volver a responder rápido)', () => {
  it('las escrituras de una tarjeta terminan en el orden en que se pidieron, aunque la primera tarde más', async () => {
    const log: string[] = [];
    const a = inCardOrder('c1', async () => { await wait(30); log.push('responder'); return 'r1'; });
    const b = inCardOrder('c1', async () => { await a; log.push('deshacer'); });
    const c = inCardOrder('c1', async () => { log.push('responder otra vez'); });
    await Promise.all([a, b, c]);
    expect(log).toEqual(['responder', 'deshacer', 'responder otra vez']);
  });

  it('un fallo no bloquea las siguientes, y tarjetas distintas no se esperan entre sí', async () => {
    const log: string[] = [];
    const a = inCardOrder('c1', async () => { await wait(20); throw new Error('sin red'); });
    const b = inCardOrder('c1', async () => { log.push('c1 sigue'); });
    const other = inCardOrder('c2', async () => { log.push('c2'); });
    await expect(a).rejects.toThrow('sin red');
    await Promise.all([b, other]);
    expect(log).toEqual(['c2', 'c1 sigue']);
  });
});
