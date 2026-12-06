import { describe, expect, it, vi } from 'vitest';
import { DocSaver, flushDoc, registerDoc } from './docsave';

/** Nube falsa con versión: solo acepta guardar si la base coincide. */
function fakeCloud(start = 'v0') {
  const db = { html: '', version: start, n: 0 };
  const calls: string[] = [];
  let gate: (() => void) | null = null;
  const save = async (html: string, base: string) => {
    calls.push(html);
    if (gate) await new Promise<void>((ok) => { const g = gate!; gate = null; ok(); g(); });
    if (base !== db.version) return null;
    db.html = html; db.version = `v${++db.n}`;
    return db.version;
  };
  return { db, calls, save, hold: () => new Promise<void>((release) => { gate = release; }) };
}

describe('DocSaver (guardado del Material)', () => {
  it('guarda el texto más nuevo y avanza la versión', async () => {
    const c = fakeCloud();
    const s = new DocSaver('v0', c.save, undefined, 10_000);
    s.set('<p>a</p>');
    s.set('<p>ab</p>');
    await s.flush();
    expect(c.calls).toEqual(['<p>ab</p>']);
    expect(c.db.html).toBe('<p>ab</p>');
    expect(s.state).toBe('guardado');
    expect(s.version).toBe('v1');
  });

  it('lo escrito mientras se guarda sale en el guardado siguiente (no se pierde ni se desordena)', async () => {
    const db = { html: '', v: 0 };
    let release!: () => void;
    const first = new Promise<void>((ok) => { release = ok; });
    let calls = 0;
    const save = vi.fn(async (html: string, base: string) => {
      calls++;
      if (calls === 1) await first;
      if (base !== `v${db.v}`) return null;
      db.html = html; db.v++;
      return `v${db.v}`;
    });
    const s = new DocSaver('v0', save, undefined, 10_000);
    s.set('uno');
    const p = s.flush();
    s.set('uno dos'); // se escribe durante el guardado
    release();
    await p;
    await s.flush();
    expect(db.html).toBe('uno dos');
    expect(s.state).toBe('guardado');
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('si falla la red, el texto se conserva y Reintentar lo guarda', async () => {
    let fail = true;
    const save = vi.fn(async (_h: string, base: string) => { if (fail) throw new Error('sin red'); return `${base}+`; });
    const s = new DocSaver('v0', save, undefined, 10_000);
    s.set('texto');
    await s.flush();
    expect(s.state).toBe('error');
    expect(s.dirty).toBe(true);
    fail = false;
    await s.retry();
    expect(s.state).toBe('guardado');
    expect(save).toHaveBeenLastCalledWith('texto', 'v0');
  });

  it('si otro dispositivo lo cambió, no lo pisa y deja elegir', async () => {
    const c = fakeCloud('v0');
    c.db.version = 'v9'; // otro dispositivo guardó
    const s = new DocSaver('v0', c.save, undefined, 10_000);
    s.set('mío');
    await s.flush();
    expect(s.state).toBe('conflicto');
    expect(c.db.html).toBe('');
    // mientras hay conflicto no se intenta guardar otra vez
    s.set('mío más');
    await s.flush();
    expect(c.calls).toEqual(['mío']);
    await s.keepMine('v9');
    expect(c.db.html).toBe('mío más');
    expect(s.state).toBe('guardado');
  });

  it('«Usar la otra» descarta lo de aquí y sigue desde la versión de la nube', async () => {
    const c = fakeCloud('v5');
    const s = new DocSaver('v0', c.save, undefined, 10_000);
    s.set('mío');
    await s.flush();
    s.takeTheirs('v5');
    expect(s.dirty).toBe(false);
    s.set('nuevo');
    await s.flush();
    expect(c.db.html).toBe('nuevo');
  });

  it('flushDoc espera lo pendiente antes de leer (reabrir, copiar a Hojas, descargar)', async () => {
    const c = fakeCloud();
    const s = new DocSaver('v0', c.save, undefined, 10_000);
    const off = registerDoc('doc1', s);
    s.set('último');
    await flushDoc('doc1');
    expect(c.db.html).toBe('último');
    off();
    await flushDoc('doc1'); // ya no está abierto: no hace nada
  });
});
