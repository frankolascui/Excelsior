/** Inserta `text` en la posición `at` de `content`, en su propia línea. Se usa con el texto ACTUAL, no con una copia vieja. */
export function insertLine(content: string, at: number, text: string): string {
  const pos = Math.min(Math.max(at, 0), content.length);
  const before = content.slice(0, pos);
  const pad = before && !before.endsWith('\n') ? '\n' : '';
  return before + pad + text + '\n' + content.slice(pos);
}

/**
 * Importar varios .md: cada hoja existente solo se actualiza UNA vez por importación.
 * Si dos archivos tienen el mismo título, el segundo crea hoja nueva (no pisa al primero).
 */
export function pickUpdateTargets<T extends { id: string }>(titles: string[], existing: Map<string, T>, keyOf: (t: string) => string): (T | undefined)[] {
  const claimed = new Set<string>();
  return titles.map((t) => {
    const k = keyOf(t);
    const hit = existing.get(k);
    if (!hit || claimed.has(hit.id)) return undefined;
    claimed.add(hit.id);
    return hit;
  });
}

/** Texto de una celda → número, solo si lo cambiaste (salir de la celda sin tocar nada no mueve el punto al valor redondeado). */
export function cellValue(typed: string, shown: string): number | null {
  if (typed === shown || typed.trim() === '') return null;
  const v = Number(typed.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : null;
}
