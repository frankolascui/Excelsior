import createDOMPurify from 'dompurify';

/**
 * Limpieza del HTML de los documentos. Se guarda solo lo que el editor sabe hacer:
 * texto con formato, tablas, imágenes incrustadas, tareas, alineación y color.
 * Nada de scripts, eventos, estilos libres ni enlaces que no sean https.
 */
const purify = createDOMPurify(window);

const SAFE_IMG = /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;
const SAFE_URL = /^https?:\/\//i;
const ALIGN = /^(?:left|right|center|justify)$/i;
const COLOR = /^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*(?:,\s*\d{1,3}\s*){2}(?:,\s*[\d.]+\s*)?\))$/i;

/** Deja solo text-align, color y background-color con valores válidos. */
export function cleanStyle(style: string): string {
  const out: string[] = [];
  for (const part of style.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part.slice(i + 1).trim();
    if (k === 'text-align' && ALIGN.test(v)) out.push(`text-align: ${v.toLowerCase()}`);
    else if ((k === 'color' || k === 'background-color') && COLOR.test(v)) out.push(`${k}: ${v}`);
  }
  return out.join('; ');
}

purify.addHook('afterSanitizeAttributes', (node) => {
  const el = node as Element;
  const tag = el.tagName;
  if (el.hasAttribute('style')) {
    const s = cleanStyle(el.getAttribute('style') ?? '');
    if (s) el.setAttribute('style', s); else el.removeAttribute('style');
  }
  if (tag === 'A') {
    const href = el.getAttribute('href') ?? '';
    if (!SAFE_URL.test(href)) el.removeAttribute('href');
    else { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer nofollow'); }
  }
  if (tag === 'IMG') {
    const src = el.getAttribute('src') ?? '';
    if (!SAFE_IMG.test(src) && !SAFE_URL.test(src)) el.remove();
  }
  if (tag === 'INPUT') {
    if (el.getAttribute('type') !== 'checkbox') { el.remove(); return; }
    el.setAttribute('disabled', '');
  }
});

export function cleanDocHtml(html: string): string {
  return purify.sanitize(html, {
    ALLOWED_TAGS: ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'hr', 'a', 'span',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'colgroup', 'col', 'img', 'label', 'input', 'div'],
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'style', 'colspan', 'rowspan', 'colwidth', 'data-type', 'data-checked', 'data-color', 'type', 'checked', 'target', 'rel'],
  });
}
