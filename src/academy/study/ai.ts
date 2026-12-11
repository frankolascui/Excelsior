// Crear tarjetas con Gemini. La clave vive en la Edge Function `gemini-cards` de Supabase, no aquí.
import { sb } from '../cloud';

export interface AiCard { front: string; back: string }

/** Convierte una hoja (Markdown o HTML del Material) en texto plano para enviar a la IA. */
export function toPlainText(content: string): string {
  return content
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function generateCards(text: string, count: number): Promise<AiCard[]> {
  const { data, error } = await sb().functions.invoke('gemini-cards', { body: { text, count } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = await ctx?.json().then((j: { error?: string }) => j?.error).catch(() => undefined);
    throw new Error(msg ?? 'No se pudo contactar con la IA. ¿Está desplegada la función gemini-cards?');
  }
  const cards = (data?.cards ?? []) as AiCard[];
  if (!cards.length) throw new Error('La IA no devolvió tarjetas.');
  return cards;
}
