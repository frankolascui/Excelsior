// Orden de las escrituras de cada tarjeta (sin Supabase: se prueba en order.test.ts).

/**
 * Escrituras de una misma tarjeta, en orden: responder, deshacer y volver a responder rápido no se adelantan
 * unas a otras (si no, un «deshacer» lento podía pisar la respuesta nueva).
 */
const cardChains = new Map<string, Promise<unknown>>();
export function inCardOrder<T>(cardId: string, fn: () => Promise<T>): Promise<T> {
  const prev = cardChains.get(cardId) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  cardChains.set(cardId, next);
  void next.catch(() => {}).finally(() => { if (cardChains.get(cardId) === next) cardChains.delete(cardId); });
  return next;
}

