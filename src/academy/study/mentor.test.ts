import { beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('../cloud', () => ({ sb: () => ({ functions: { invoke } }) }));
vi.mock('../../cloud', () => ({ getUserId: () => 'u1' }));
import { askMentor, forMentor, knownStatus, loadThread, mentorStatus, parseReply, saveThread } from './mentor';

const stream = (chunks: string[]) => new Response(new ReadableStream({ start(c) { chunks.forEach((x) => c.enqueue(new TextEncoder().encode(x))); c.close(); } }), { headers: { 'content-type': 'text/event-stream', 'x-mentor-left': '7' } });
const fail = (status: number, body: unknown) => ({ data: null, error: { context: new Response(JSON.stringify(body), { status }) } });
const mem = new Map<string, string>();
beforeEach(() => {
  invoke.mockReset(); mem.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) });
});

describe('respuesta del mentor', () => {
  it('saca las tarjetas y las quita del texto', () => {
    const r = parseReply('Aquí van:\n```tarjetas\n1. ¿Derivada de $x^2$?;$2x$\n- Regla; de la cadena; dos pasos\nsin separador\n```\nRevísalas.');
    expect(r.cards).toEqual([{ front: '¿Derivada de $x^2$?', back: '$2x$' }, { front: 'Regla', back: 'de la cadena; dos pasos' }]);
    expect(r.text).toBe('Aquí van:\n\nRevísalas.');
  });
  it('mientras se escriben no enseña media tarjeta', () => {
    const r = parseReply('```tarjetas\nA;B\nC;medi');
    expect(r).toMatchObject({ cards: [{ front: 'A', back: 'B' }], writingCards: true, text: '' });
  });
  it('a la IA no van dibujos ni imágenes, y se recorta', () => {
    expect(forMentor('a\n```svg\n<svg/>\n```\n![pie](x.png)')).toBe('a\n[dibujo]\n[imagen: pie]');
    expect(forMentor('x'.repeat(50), 10)).toContain('recortado');
    expect(forMentor('si a < b y c > d')).toBe('si a < b y c > d');
  });
});

describe('llamada', () => {
  it('junta los trozos aunque lleguen cortados', async () => {
    invoke.mockResolvedValue({ data: stream(['data: {"t":"Ho', 'la"}\n\ndata: {"t":" ñ"}\n', '\ndata: {"done":true}\n\n']), error: null });
    const seen: string[] = [];
    expect(await askMentor({ context: 'c', messages: [], onText: (t) => seen.push(t) })).toEqual({ text: 'Hola ñ', left: 7, cut: false });
    expect(seen).toEqual(['Hola', 'Hola ñ']);
  });
  it('si se corta a mitad, lo dice', async () => {
    invoke.mockResolvedValue({ data: stream(['data: {"t":"Hola"}\n\n']), error: null });
    expect((await askMentor({ context: '' })).cut).toBe(true);
  });
  it('sin Pro, sin función o con error, cada uno con su mensaje', async () => {
    invoke.mockResolvedValue(fail(403, { error: 'Pro', locked: true }));
    await expect(askMentor({ context: '' })).rejects.toMatchObject({ kind: 'locked' });
    invoke.mockResolvedValue(fail(404, {}));
    await expect(mentorStatus()).rejects.toMatchObject({ kind: 'missing' });
    invoke.mockResolvedValue({ data: stream(['data: {"error":"No respondió"}\n\n']), error: null });
    await expect(askMentor({ context: '' })).rejects.toThrow('No respondió');
  });
  it('recuerda si tienes Pro', async () => {
    invoke.mockResolvedValue({ data: { pro: true, ready: true }, error: null });
    await mentorStatus();
    expect(knownStatus()).toEqual({ pro: true, ready: true });
  });
});

it('guarda 20 mensajes por sitio y 15 conversaciones', () => {
  for (let i = 0; i < 18; i++) saveThread(`t${i}`, Array.from({ length: 30 }, (_, k) => ({ role: 'user' as const, content: String(k) })), i);
  expect(loadThread('t17')).toHaveLength(20);
  expect(loadThread('t0')).toEqual([]);
  saveThread('t17', []);
  expect(loadThread('t17')).toEqual([]);
});
