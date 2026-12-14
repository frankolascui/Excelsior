# gemini-cards

Crea apuntes, flashcards y ejercicios de Academy con Gemini desde el Material. La clave nunca va en el cliente. Límite: 1 apunte y 1 mazo por día (ejecuta antes supabase/15-ia-uso.sql).

1. Crea una clave en Google AI Studio.
2. `supabase secrets set GEMINI_API_KEY=... --project-ref hvymuwscxxhsaymfkaup`
3. (Opcional) `supabase secrets set GEMINI_MODEL=<modelo>`; por defecto `gemini-3.5-flash-lite`.
4. `supabase functions deploy gemini-cards --project-ref hvymuwscxxhsaymfkaup`

Aviso: en el plan gratuito Google puede usar los datos enviados para mejorar sus productos.
