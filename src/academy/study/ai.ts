// IA (Gemini) desde el Material. La clave vive en la Edge Function `gemini-cards` de Supabase, no aquí.
// Límite en el servidor: 1 apunte y 1 mazo (flashcards o ejercicios) por día.
import { sb } from '../cloud';

/** Apagada (2026-12-26): la función se retira de Supabase porque Google pide 18 años para usar su API. */
export const AI_ON: boolean = false;

export interface AiCard { front: string; back: string }
export type AiMode = 'notes' | 'cards' | 'exercises';

/** Convierte un documento del Material (HTML) en texto plano para enviar a la IA. */
export function toPlainText(content: string): string {
  return content
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function call(mode: AiMode, text: string, count = 12): Promise<{ cards?: AiCard[]; markdown?: string }> {
  const { data, error } = await sb().functions.invoke('gemini-cards', { body: { mode, text, count } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const msg = await ctx?.json().then((j: { error?: string }) => j?.error).catch(() => undefined);
    throw new Error(msg ?? 'No se pudo contactar con la IA. ¿Está desplegada la función gemini-cards?');
  }
  return data ?? {};
}

export async function generateCards(text: string, count = 12): Promise<AiCard[]> {
  const cards = (await call('cards', text, count)).cards ?? [];
  if (!cards.length) throw new Error('La IA no devolvió tarjetas.');
  return cards;
}
export async function generateMarkdown(mode: 'notes' | 'exercises', text: string): Promise<string> {
  const md = (await call(mode, text)).markdown ?? '';
  if (!md) throw new Error('La IA no devolvió texto.');
  return md;
}
