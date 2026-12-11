// Edge Function de Supabase: crea tarjetas de estudio con Gemini a partir de apuntes.
// La clave de Gemini vive solo aquí (secreto GEMINI_API_KEY). Nunca llega al navegador.
// Despliegue: ver supabase/functions/gemini-cards/README.md
// verify_jwt (por defecto) exige una sesión de Supabase válida.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MAX_CHARS = 24_000;
const MAX_CARDS = 30;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);

  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) return json({ error: 'Falta el secreto GEMINI_API_KEY en Supabase.' }, 500);
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';

  let text = '';
  let count = 12;
  try {
    const b = await req.json();
    text = String(b.text ?? '').trim().slice(0, MAX_CHARS);
    count = Math.min(MAX_CARDS, Math.max(1, Number(b.count) || 12));
  } catch { return json({ error: 'Petición no válida' }, 400); }
  if (text.length < 40) return json({ error: 'Los apuntes son demasiado cortos.' }, 400);

  const prompt =
    `Eres un tutor. Crea hasta ${count} tarjetas de estudio (pregunta y respuesta) en español a partir de los apuntes.\n` +
    `Reglas: una idea por tarjeta; pregunta concreta; respuesta breve (máximo 2 frases); ` +
    `usa solo información que está en los apuntes; no inventes datos; no repitas tarjetas.\n\nAPUNTES:\n${text}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              cards: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: { front: { type: 'STRING' }, back: { type: 'STRING' } },
                  required: ['front', 'back'],
                },
              },
            },
            required: ['cards'],
          },
          temperature: 0.3,
        },
      }),
    },
  );
  if (!res.ok) {
    const code = res.status === 429 ? 'Límite de Gemini alcanzado. Espera un minuto o vuelve mañana.' : `Gemini respondió con error ${res.status}.`;
    return json({ error: code }, res.status === 429 ? 429 : 502);
  }
  try {
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    const parsed = JSON.parse(raw) as { cards?: { front?: unknown; back?: unknown }[] };
    const cards = (parsed.cards ?? [])
      .map((c) => ({ front: String(c.front ?? '').trim().slice(0, 500), back: String(c.back ?? '').trim().slice(0, 1000) }))
      .filter((c) => c.front && c.back)
      .slice(0, MAX_CARDS);
    return json({ cards });
  } catch { return json({ error: 'No pude leer la respuesta de Gemini.' }, 502); }
});
