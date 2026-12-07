/**
 * Quita un comentario de línea (// o #) de un bloque de dibujo.
 * Un comentario empieza al principio de la línea o tras un espacio, fuera de comillas,
 * y «#» seguido de un color (#e11d48, #fff) no cuenta.
 */
export function stripComment(raw: string): string {
  let quote = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') { quote = !quote; continue; }
    if (quote) continue;
    if (i > 0 && !/\s/.test(raw[i - 1])) continue;
    if (c === '/' && raw[i + 1] === '/') return raw.slice(0, i).trimEnd();
    if (c === '#' && !/^#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z])/.test(raw.slice(i))) return raw.slice(0, i).trimEnd();
  }
  return raw;
}
