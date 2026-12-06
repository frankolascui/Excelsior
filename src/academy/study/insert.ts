/** Inserta `text` en la posición `at` de `content`, en su propia línea. Se usa con el texto ACTUAL, no con una copia vieja. */
export function insertLine(content: string, at: number, text: string): string {
  const pos = Math.min(Math.max(at, 0), content.length);
  const before = content.slice(0, pos);
  const pad = before && !before.endsWith('\n') ? '\n' : '';
  return before + pad + text + '\n' + content.slice(pos);
}
