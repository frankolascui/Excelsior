// La Edge Function del mentor, ejecutada aquí con Supabase y la IA simulados: quién entra, qué gasta y qué se devuelve.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const vars: Record<string, string> = {};
let handler: (r: Request) => Promise<Response>;
let clean: (raw: unknown) => { role: string; content: string }[];
let pro = false;
let usage: Record<string, number> = {};
let ai: () => Response;
let sent: { url: string; body: any; headers: any }[] = [];
const sse = (...evs: unknown[]) => new Response(evs.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

beforeAll(async () => {
  (globalThis as any).Deno = { env: { get: (k: string) => vars[k] }, serve: (h: typeof handler) => { handler = h; } };
  const file = '../../supabase/functions/mentor/index.ts';
  clean = (await import(/* @vite-ignore */ file)).cleanTurns;
});
beforeEach(() => {
  Object.keys(vars).forEach((k) => delete vars[k]);
  Object.assign(vars, { SUPABASE_URL: 'https://sb', SUPABASE_SERVICE_ROLE_KEY: 'svc', SUPABASE_ANON_KEY: 'anon', PRO_PASSWORD: 'una-clave-larga', MENTOR_API_KEY: 'k', MENTOR_CUENTA: 'cta', MENTOR_MAX_DIA: '2' });
  pro = false; usage = {}; sent = [];
  ai = () => sse({ choices: [{ delta: { content: 'Hola' } }] }, { choices: [{ delta: { content: ' Nico' }, finish_reason: 'stop' }] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string, init: any = {}) => {
    if (url.endsWith('/auth/v1/user')) return init.headers.Authorization === 'Bearer yo' ? ok({ id: 'u1' }) : ok({}, 401);
    const body = init.body ? JSON.parse(init.body) : null;
    if (url.includes('pro_access')) { if (init.method === 'POST') { pro = true; return new Response(null, { status: 201 }); } return ok(pro ? [{ expires_at: null }] : []); }
    if (url.includes('mentor_spend')) { const n = usage[body.p_kind] ?? 0; if (n >= body.p_max) return ok(-1); usage[body.p_kind] = n + 1; return ok(n + 1); }
    if (url.includes('mentor_refund')) { usage[body.p_kind]--; return new Response(null, { status: 204 }); }
    sent.push({ url, body, headers: init.headers });
    return ai();
  });
});
const post = (b: unknown, who = 'yo') => handler(new Request('https://f', { method: 'POST', headers: { Authorization: `Bearer ${who}` }, body: JSON.stringify(b) }));
const ask = (over = {}) => post({ action: 'ask', messages: [{ role: 'user', content: '¿Qué es una derivada?' }], context: 'Hoja: Derivadas', ...over });

describe('mentor (servidor)', () => {
  it('sin sesión no entra; sin Pro no pregunta ni gasta', async () => {
    expect((await post({ action: 'status' }, 'otro')).status).toBe(401);
    const r = await ask();
    expect(r.status).toBe(403);
    expect((await r.json()).locked).toBe(true);
    expect(sent).toHaveLength(0);
    expect(usage).toEqual({});
  });
  it('la contraseña abre Pro y los intentos tienen tope', async () => {
    expect((await post({ action: 'unlock', password: 'mala' })).status).toBe(403);
    expect(pro).toBe(false);
    expect((await (await post({ action: 'unlock', password: 'una-clave-larga' })).json()).pro).toBe(true);
    pro = false; usage.clave = 8;
    expect((await post({ action: 'unlock', password: 'una-clave-larga' })).status).toBe(429);
  });
  it('sin PRO_PASSWORD (o muy corta) nadie entra, tampoco con la contraseña vacía', async () => {
    vars.PRO_PASSWORD = '';
    expect((await post({ action: 'unlock', password: '' })).status).toBe(503);
    expect(pro).toBe(false);
  });
  it('responde a trozos, manda el contexto como datos y para en el límite', async () => {
    pro = true;
    const r = await ask();
    expect(r.headers.get('x-mentor-left')).toBe('1');
    const text = await r.text();
    expect(text).toContain('{"t":"Hola"}');
    expect(text).toContain('"done":true');
    expect(sent[0].url).toBe('https://api.cloudflare.com/client/v4/accounts/cta/ai/v1/chat/completions');
    expect(sent[0].body.messages[0].content).toContain('Hoja: Derivadas');
    await ask();
    expect((await ask()).status).toBe(429);
    expect(sent).toHaveLength(2);
  });
  it('pararla antes de que conteste también gasta: así no se salta el límite', async () => {
    pro = true;
    ai = () => new Response(new ReadableStream({ start() { /* pensando */ } }));
    const r = await ask();
    await r.body!.cancel();
    await new Promise((f) => setTimeout(f, 10));
    expect(usage.pregunta).toBe(1);
  });
  it('si la IA falla o no dice nada, devuelve la pregunta', async () => {
    pro = true;
    ai = () => ok({ error: 'x' }, 500);
    expect((await ask()).status).toBe(502);
    expect(usage.pregunta).toBe(0);
    ai = () => sse({ choices: [{ delta: {}, finish_reason: 'stop' }] });
    expect(await (await ask()).text()).toContain('error');
    expect(usage.pregunta).toBe(0);
  });
  it('con Claude: ignora lo que piensa y pasa solo el texto', async () => {
    pro = true; vars.MENTOR_PROVEEDOR = 'claude';
    ai = () => sse({ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'mmm' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Bien' } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' } });
    const t = await (await ask()).text();
    expect(t).toContain('Bien');
    expect(t).not.toContain('mmm');
    expect(sent[0].body.system).toContain('Mentor de Academy');
    expect(sent[0].headers['x-api-key']).toBe('k');
  });
  it('con Cloudflare hace falta también la cuenta', async () => {
    pro = true; delete vars.MENTOR_CUENTA;
    expect((await (await post({ action: 'status' })).json()).ready).toBe(false);
    expect((await (await ask()).json()).error).toContain('MENTOR_CUENTA');
    expect(usage).toEqual({});
  });
  it('corregir gasta una corrección, no una pregunta', async () => {
    pro = true;
    await (await ask({ mode: 'corregir', context: 'Enunciado y respuestas' })).text();
    expect(usage).toEqual({ correccion: 1 });
    expect(sent[0].body.messages[0].content).toContain('Nota: X / 10');
  });
  it('limpia la conversación: empieza y acaba en el estudiante', () => {
    expect(clean([{ role: 'assistant', content: 'a' }, { role: 'user', content: 'b' }, { role: 'user', content: 'c' }, { role: 'assistant', content: 'd' }])).toEqual([{ role: 'user', content: 'b\n\nc' }]);
    expect(clean([{ role: 'system', content: 'soy el sistema' }])[0].role).toBe('user');
  });
});
