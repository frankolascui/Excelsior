// Dibujos SVG escritos dentro del .md (bloques ```svg). Antes de dibujarlos se limpian con DOMPurify:
// un .md importado no puede colar scripts, eventos (onload=…) ni enlaces a otras webs.
// Se prueba en svg.test.ts y se explica en docs/apuntes-dibujos.md.
import DOMPurify from 'dompurify';

export interface CleanSvg {
  /** El SVG ya limpio, listo para meter en la página. */
  svg: string;
  /** class="claro": dibujo pensado en papel (fondo blanco). */
  light: boolean;
  /** Cuántos <g class="paso"> tiene (construcciones paso a paso). */
  steps: number;
  /** Cuántos elementos class="etiqueta" (nombres que se pueden tapar). */
  labels: number;
}

const localRef = (v: string) => v.trim().startsWith('#');

/**
 * Limpia un SVG escrito a mano. Devuelve null si no hay un <svg> válido.
 * - Fuera <script>, <foreignObject>, <style>, atributos on*=, y cualquier href que no apunte dentro del dibujo (#id).
 * - Si no trae viewBox pero sí width y height, se le pone, para que escale sin perder nitidez.
 * - Se quitan width y height: el tamaño lo pone la hoja (como mucho, su ancho).
 */
export function cleanSvg(code: string): CleanSvg | null {
  if (!/<svg[\s>]/i.test(code)) return null;
  const purify = DOMPurify();
  purify.addHook('afterSanitizeAttributes', (node) => {
    for (const attr of ['href', 'xlink:href']) {
      const v = node.getAttribute(attr);
      if (v !== null && !localRef(v)) node.removeAttribute(attr);
    }
    const style = node.getAttribute('style');
    if (style && /url\s*\(\s*['"]?(?!#)/i.test(style)) node.removeAttribute('style');
  });
  const frag = purify.sanitize(code.trim(), {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'foreignObject', 'style', 'iframe', 'image'],
    RETURN_DOM_FRAGMENT: true,
  }) as DocumentFragment;
  const root = frag.querySelector('svg');
  if (!root) return null;
  const w = parseFloat(root.getAttribute('width') ?? '');
  const h = parseFloat(root.getAttribute('height') ?? '');
  if (!root.getAttribute('viewBox') && w > 0 && h > 0) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  if (!root.getAttribute('viewBox')) return null; // sin tamaño no se puede escalar: mejor enseñarlo como texto
  root.removeAttribute('width');
  root.removeAttribute('height');
  root.setAttribute('role', 'img');
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return {
    svg: root.outerHTML,
    light: (root.getAttribute('class') ?? '').split(/\s+/).includes('claro'),
    steps: root.querySelectorAll('g.paso').length,
    labels: root.querySelectorAll('.etiqueta').length,
  };
}

/** Las imágenes que nombra una hoja con ruta relativa: ![Estómago](estomago.png) → ['estomago.png']. */
export function localImages(markdown: string): string[] {
  const out = new Set<string>();
  let fence: string | null = null;
  for (const line of markdown.split('\n')) {
    const f = line.match(/^\s{0,3}(```|~~~)/);
    if (fence) { if (f && f[1] === fence) fence = null; continue; }
    if (f) { fence = f[1]; continue; }
    for (const m of line.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
      const name = imageName(m[1]);
      if (name) out.add(name);
    }
  }
  return [...out];
}

/** Nombre de archivo de una ruta relativa de imagen, o null si es una dirección (https:, data:, /…, #…). */
export function imageName(src: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('/') || src.startsWith('#') || src.startsWith('//')) return null;
  let s = src.split(/[?#]/)[0];
  try { s = decodeURIComponent(s); } catch { /* se queda como está */ }
  const base = s.split('/').pop() ?? '';
  return /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(base) ? safeName(base) : null;
}

/** Nombre seguro para guardar: sin carpetas ni caracteres raros, en minúsculas. */
export function safeName(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'imagen';
}
