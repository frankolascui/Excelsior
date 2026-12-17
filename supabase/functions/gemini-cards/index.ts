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

// Reglas basadas en evidencia (Dunlosky 2013, Bjork, efecto de generación, codificación dual, ejemplos resueltos).
// Ver /excelsior/apuntes/reglas-apuntes-evidencia.md en los archivos del proyecto.
const BASE =
  'Reglas: usa solo lo que dice el material; no inventes. Si falta algo importante, escribe [NO ESTÁ EN EL MATERIAL]. ' +
  'Pon las relaciones de forma explícita (causa, consecuencia, contraste, jerarquía), no conceptos sueltos. ' +
  'No resumas de forma larga ni parafrasees todo el material.';

const PROMPTS: Record<Mode, (text: string, n: number) => string> = {
  cards: (t, n) =>
    `Eres un tutor. Crea hasta ${n} tarjetas de estudio en español a partir del material. ${BASE}\n` +
    `Una idea por tarjeta. Pregunta abierta que obligue a recordar y producir la respuesta (evita sí/no y evita elegir entre opciones). ` +
    `Incluye algunas de "¿por qué?" y de diferencia entre dos conceptos. Respuesta breve (máximo 2 frases). No repitas tarjetas.\n\nMATERIAL:\n${t}`,
  notes: (t) =>
    `Eres un tutor. Escribe un apunte de estudio en español, en Markdown. El apunte es una herramienta para recuperar de memoria, no un texto para releer. ${BASE}\n` +
    `Estructura, en este orden:\n` +
    `- Título con #.\n` +
    `- "## Idea central": máximo 3 frases.\n` +
    `- "## Conceptos clave": cada concepto con una definición breve y un ejemplo concreto. Añade ★ al final del título de la sección que probablemente caiga en examen.\n` +
    `- Si aporta estructura (proceso, jerarquía, comparación), un esquema en un bloque de código sin lenguaje, pegado a la explicación. Nada de adorno.\n` +
    `- Si la materia es de cálculo o procedimientos: "## Ejemplo resuelto" con el porqué de cada paso, y "## Tu turno" con un problema parecido con los pasos en blanco (____).\n` +
    `- "> [!OJO] texto" para errores típicos y trampas de examen.\n` +
    `- Al final "**Compruébalo**" con 4 a 8 preguntas abiertas numeradas que se respondan sin mirar (mezcla "¿por qué?", diferencias y "explícalo con tus palabras"), y después "## Soluciones" con las respuestas numeradas.\n` +
    `Ajusta el detalle: ofrece más andamiaje en lo básico y menos en lo avanzado.\n\nMATERIAL:\n${t}`,
  exercises: (t) =>
    `Eres un profesor. Escribe una hoja de ejercicios en español, en Markdown, de 6 a 10 ejercicios con dificultad creciente. ${BASE}\n` +
    `El primero es un ejemplo resuelto con el porqué de cada paso; el segundo repite la idea con pasos en blanco (____); los demás los resuelve el alumno. ` +
    `Mezcla tipos de ejercicio de distintos temas del material en vez de agruparlos. ` +
    `Formato: un título con #; los ejercicios como lista numerada "1. …", "2. …"; después "## Soluciones" con una lista numerada con la respuesta de cada uno.\n\nMATERIAL:\n${t}`,
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return json({ error: 'Falta el secreto GEMINI_API_KEY en Supabase.' }, 500);
  const models = [Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite', Deno.env.get('GEMINI_FALLBACK_MODEL') ?? 'gemini-3.1-flash-lite'];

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
    const body = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: PROMPTS[mode](text, count) }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.3 },
    });
    // Gemini a veces responde 503 (saturado): se reintenta y, si sigue, se prueba el modelo de reserva.
    let res!: Response;
    outer: for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body,
        });
        if (res.ok || ![500, 503, 404].includes(res.status)) break outer;
        if (res.status === 404) break; // modelo desconocido: salta al siguiente
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    if (!res.ok) {
      await release(user, kind, day);
      const detail = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
      return json({ error: res.status === 429 ? 'Límite de Gemini alcanzado. Espera un minuto.' : res.status === 503 ? 'Gemini está saturado ahora mismo. Prueba en unos minutos; no se gastó tu uso de hoy.' : `Gemini respondió con error ${res.status}. ${detail}` }, res.status === 429 ? 429 : 502);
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
