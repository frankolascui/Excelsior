// Edge Function de Supabase: crea con Gemini apuntes, flashcards o ejercicios a partir del Material.
// La clave de Gemini vive solo aquí (secreto GEMINI_API_KEY). Nunca llega al navegador.
// Límite: 1 apunte y 1 mazo (flashcards O ejercicios) por día y usuario (tabla study_ai_usage, supabase/15-ia-uso.sql).
// Despliegue: ver README.md de esta carpeta.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MAX_CHARS = 24_000;
const MAX_CARDS = 30;
type Mode = 'notes' | 'cards' | 'exercises';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const SB = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const svc = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' };

/** Quién llama: se pregunta a Supabase con su sesión. */
async function userOf(req: Request): Promise<string | null> {
  const auth = req.headers.get('Authorization');
  if (!auth) return null;
  const r = await fetch(`${SB}/auth/v1/user`, { headers: { Authorization: auth, apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? SERVICE } });
  if (!r.ok) return null;
  return ((await r.json()) as { id?: string }).id ?? null;
}
const madridDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()); // AAAA-MM-DD

/** Apunta el uso del día. false = ya usado hoy. */
async function reserve(user: string, kind: string, day: string): Promise<boolean | 'missing'> {
  const r = await fetch(`${SB}/rest/v1/study_ai_usage`, { method: 'POST', headers: { ...svc, Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: user, day, kind }) });
  if (r.status === 201) return true;
  const t = await r.text();
  if (r.status === 409 || /duplicate key/i.test(t)) return false;
  if (/study_ai_usage|schema cache|does not exist/i.test(t)) return 'missing';
  throw new Error(t);
}
const release = (user: string, kind: string, day: string) =>
  fetch(`${SB}/rest/v1/study_ai_usage?user_id=eq.${user}&day=eq.${day}&kind=eq.${kind}`, { method: 'DELETE', headers: svc }).catch(() => {});

const PROMPTS: Record<Mode, (text: string, n: number) => string> = {
  cards: (t, n) =>
    `Eres un tutor. Crea hasta ${n} tarjetas de estudio (pregunta y respuesta) en español a partir del material.\n` +
    `Reglas: una idea por tarjeta; pregunta concreta; respuesta breve (máximo 2 frases); solo información del material; no inventes; no repitas.\n\nMATERIAL:\n${t}`,
  notes: (t) =>
    `Eres un tutor. Escribe unos apuntes de estudio claros en español, en Markdown, solo con lo que dice el material (no inventes).\n` +
    `Formato: título con #, secciones con ##, listas cortas, **negrita** en lo clave. Marca con ★ al final del título las secciones que probablemente caigan en examen. ` +
    `Usa recuadros así: "> [!OJO] texto" para errores típicos y "> [!MODELO] texto" para ejemplos. ` +
    `Termina con "**Compruébalo**", una lista numerada de 3 a 5 preguntas, y luego "## Soluciones" con las respuestas numeradas.\n\nMATERIAL:\n${t}`,
  exercises: (t) =>
    `Eres un profesor. Escribe una hoja de ejercicios en español, en Markdown, con 6 a 10 ejercicios de dificultad creciente basados solo en el material.\n` +
    `Formato: un título con #; los ejercicios como lista numerada "1. …", "2. …"; después "## Soluciones" con una lista numerada con la respuesta de cada uno.\n\nMATERIAL:\n${t}`,
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return json({ error: 'Falta el secreto GEMINI_API_KEY en Supabase.' }, 500);
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';

  let text = '';
  let mode: Mode = 'cards';
  let count = 12;
  try {
    const b = await req.json();
    text = String(b.text ?? '').trim().slice(0, MAX_CHARS);
    if (['notes', 'cards', 'exercises'].includes(b.mode)) mode = b.mode;
    count = Math.min(MAX_CARDS, Math.max(1, Number(b.count) || 12));
  } catch { return json({ error: 'Petición no válida' }, 400); }
  if (text.length < 40) return json({ error: 'El material es demasiado corto.' }, 400);

  const user = await userOf(req);
  if (!user) return json({ error: 'Inicia sesión para usar la IA.' }, 401);
  const kind = mode === 'notes' ? 'apunte' : 'mazo';
  const day = madridDay();
  const ok = await reserve(user, kind, day);
  if (ok === 'missing') return json({ error: 'Falta ejecutar supabase/15-ia-uso.sql en Supabase.' }, 500);
  if (!ok) return json({ error: kind === 'apunte' ? 'Hoy ya has creado tu apunte con IA. Vuelve mañana.' : 'Hoy ya has creado tu mazo con IA (flashcards o ejercicios). Vuelve mañana.', limit: true }, 429);

  const schema = mode === 'cards'
    ? { type: 'OBJECT', properties: { cards: { type: 'ARRAY', items: { type: 'OBJECT', properties: { front: { type: 'STRING' }, back: { type: 'STRING' } }, required: ['front', 'back'] } } }, required: ['cards'] }
    : { type: 'OBJECT', properties: { markdown: { type: 'STRING' } }, required: ['markdown'] };

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: PROMPTS[mode](text, count) }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.3 },
      }),
    });
    if (!res.ok) {
      await release(user, kind, day);
      return json({ error: res.status === 429 ? 'Límite de Gemini alcanzado. Espera un minuto.' : `Gemini respondió con error ${res.status}.` }, res.status === 429 ? 429 : 502);
    }
    const data = await res.json();
    const parsed = JSON.parse(data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}');
    if (mode === 'cards') {
      const cards = ((parsed.cards ?? []) as { front?: unknown; back?: unknown }[])
        .map((c) => ({ front: String(c.front ?? '').trim().slice(0, 500), back: String(c.back ?? '').trim().slice(0, 1000) }))
        .filter((c) => c.front && c.back).slice(0, MAX_CARDS);
      if (!cards.length) throw new Error('vacío');
      return json({ cards });
    }
    const markdown = String(parsed.markdown ?? '').trim().slice(0, 40_000);
    if (markdown.length < 40) throw new Error('vacío');
    return json({ markdown });
  } catch {
    await release(user, kind, day); // si falla, no gasta tu uso del día
    return json({ error: 'No pude leer la respuesta de Gemini. No se ha gastado tu uso de hoy.' }, 502);
  }
});
