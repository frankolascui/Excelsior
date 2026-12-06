// Ordenar apuntes pegados o escritos a mano para que se vean bien.
// Todo es lógica pura (texto entra, texto sale): se prueba en format.test.ts.
import GithubSlugger from 'github-slugger';

// Símbolos que la gente usa como viñetas al copiar de Word, PDF o el móvil.
const BULLET = /^(\s*)(?:[•●◦○▪▫■□·‣⁃➤➢►▶→⇒✓✔︎✗]|[-–—*](?=\s))\s*/; // «*» solo si va seguido de espacio: «**negrita**» no es viñeta
const NUMBERED = /^(\s*)(\d{1,2})[).]\s+/;
const LETTERED = /^(\s*)([a-zA-Z])\)\s+/;

/**
 * Arreglo suave, el que se aplica solo al pegar o importar:
 * viñetas raras → "- ", "1)" → "1.", tabuladores → sangría, y como mucho una línea en blanco seguida.
 */
export function tidyText(text: string): string {
  let fence = '';
  const lines = text.replace(/\r\n?/g, '\n').replace(/ /g, ' ').split('\n').map((raw) => {
    // Dentro de un bloque de código (``` o ~~~) no se toca nada.
    const f = raw.match(/^\s*(```|~~~)/);
    if (fence) { if (f && f[1] === fence) fence = ''; return raw === '' ? '\u0000' : raw; } // \u0000 = línea en blanco protegida
    if (f) { fence = f[1]; return raw.replace(/\s+$/, ''); }
    const line = raw.replace(/\t/g, '  ').replace(/\s+$/, '');
    if (/^\s*[-*]\s*[-*]\s*[-*][-*\s]*$/.test(line)) return '---'; // línea separadora
    const b = line.match(BULLET);
    if (b) return `${indent(b[1])}- ${line.slice(b[0].length)}`;
    const n = line.match(NUMBERED);
    if (n) return `${indent(n[1])}${n[2]}. ${line.slice(n[0].length)}`;
    const l = line.match(LETTERED);
    if (l) return `${indent(l[1])}- **${l[2]})** ${line.slice(l[0].length)}`;
    return line;
  });
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim().replace(/\u0000/g, '') + '\n';
}

/** Sangría de lista: cada 2-4 espacios de antes cuentan como un nivel (2 espacios en Markdown). */
function indent(spaces: string): string {
  if (!spaces.includes('\t') && spaces.length % 2 === 0) return spaces; // ya es Markdown válido: no se resta sangría
  const level = Math.round(spaces.length / 3);
  return '  '.repeat(level);
}

const isMarkdownLine = (l: string) => /^\s*(#|[-*+]\s|\d+\.\s|>|\||```|\$\$|---)/.test(l);

/**
 * El botón «Ordenar formato»: además de tidyText, adivina la estructura.
 * - Línea en MAYÚSCULAS y corta → apartado (##).
 * - Línea corta que acaba en ":" sola → subapartado (###).
 * - "Concepto: definición" → el concepto en negrita.
 * Solo toca líneas que todavía no tienen formato Markdown.
 */
export function smartFormat(text: string): string {
  const lines = tidyText(text).split('\n');
  let fence = '';
  const out = lines.map((line, i) => {
    const f = line.match(/^\s*(```|~~~)/);
    if (fence) { if (f && f[1] === fence) fence = ''; return line; }
    if (f) { fence = f[1]; return line; }
    const t = line.trim();
    if (!t || isMarkdownLine(line) || /\*\*/.test(t)) return line;
    const letters = t.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
    if (letters.length >= 3 && t.length <= 60 && letters === letters.toUpperCase() && !/[.]$/.test(t)) {
      return `## ${sentenceCase(t)}`;
    }
    const next = lines[i + 1]?.trim() ?? '';
    if (/^[^:]{2,50}:$/.test(t) && (next === '' || /^(- |\d+\. )/.test(next) || next.length > 0)) {
      return `### ${t.slice(0, -1)}`;
    }
    const def = t.match(/^([^:.!?]{2,40}):\s+(.+)$/);
    if (def && !/https?$/i.test(def[1])) return `**${def[1].trim()}:** ${def[2]}`;
    return line;
  });
  return out.join('\n');
}

function sentenceCase(s: string): string {
  const lower = s.toLocaleLowerCase('es');
  return lower.charAt(0).toLocaleUpperCase('es') + lower.slice(1);
}

export interface Heading { level: 2 | 3; text: string; slug: string }

/**
 * Índice de una hoja: sus apartados (##) y subapartados (###), con el mismo
 * identificador que pone rehype-slug a cada encabezado, para poder saltar a él.
 */
export function headingsOf(markdown: string): Heading[] {
  const slugger = new GithubSlugger();
  const out: Heading[] = [];
  let inCode = false;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('```')) inCode = !inCode;
    if (inCode) continue;
    const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!m) continue;
    const text = m[2].replace(/\*\*|__|`|\$/g, '').trim();
    const slug = slugger.slug(text); // se cuentan todos los niveles, como hace rehype-slug
    if (m[1].length === 2 || m[1].length === 3) out.push({ level: m[1].length as 2 | 3, text, slug });
  }
  return out;
}

/** Texto plano para las listas: quita las marcas de Markdown más comunes (**negrita**, _cursiva_, `código`, $). */
export function plainPreview(markdown: string): string {
  return markdown
    .replace(/```laminapin[\s\S]*?```/g, '[lámina] ')
    .replace(/\*\*|__|`|\$\$?/g, '')
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
}

/** Para comparar títulos: sin mayúsculas, tildes, signos ni estrellas. */
export function titleKey(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim();
}

/**
 * Título repetido: si la primera línea con contenido es «# X» y X es el título de la hoja,
 * se quita (la cabecera de la hoja ya lo muestra). Si no coincide, la hoja queda igual.
 */
export function stripLeadingTitle(markdown: string, title: string): string {
  const m = markdown.match(/^(\s*\n)?[ \t]{0,3}#[ \t]+(.+?)[ \t]*#*[ \t]*(\n|$)/);
  if (!m || !titleKey(title) || titleKey(m[2]) !== titleKey(title)) return markdown;
  return markdown.slice(m[0].length).replace(/^\s*\n/, '');
}

/** raw = la línea «## …» tal cual estaba (para volver a montar la hoja). */
export interface Section { heading: Heading | null; body: string; star: boolean; raw: string }

/**
 * Parte la hoja por sus «##». El texto antes del primer ## es la sección 0, sin título.
 * Los ### quedan dentro de su ##. Lo que está dentro de bloques ``` no cuenta como título.
 * star = el título lleva ★.
 */
export function sectionsOf(markdown: string): Section[] {
  const slugger = new GithubSlugger();
  const out: Section[] = [{ heading: null, body: '', star: false, raw: '' }];
  const body: string[][] = [[]];
  let fence: string | null = null;
  for (const line of markdown.split('\n')) {
    const f = line.match(/^\s{0,3}(```|~~~)/);
    if (fence) { if (f && f[1] === fence) fence = null; body[body.length - 1].push(line); continue; }
    if (f) { fence = f[1]; body[body.length - 1].push(line); continue; }
    const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) {
      const text = m[2].replace(/\*\*|__|`|\$/g, '').trim();
      const slug = slugger.slug(text);
      if (m[1].length === 2) {
        out.push({ heading: { level: 2, text, slug }, body: '', star: text.includes('★'), raw: line });
        body.push([]);
        continue;
      }
    }
    body[body.length - 1].push(line);
  }
  out.forEach((s, i) => { s.body = body[i].join('\n').replace(/^\n+/, '').replace(/\s+$/, ''); });
  return out;
}

/** Los recuadros «> [!EXAMEN]» de un trozo de Markdown, tal cual (cada uno con todas sus líneas). */
export function examCallouts(markdown: string): string[] {
  const out: string[] = [];
  let cur: string[] | null = null;
  let fence: string | null = null;
  for (const line of markdown.split('\n')) {
    const f = line.match(/^\s{0,3}(```|~~~)/);
    if (fence) { if (f && f[1] === fence) fence = null; continue; }
    if (f && !cur) { fence = f[1]; continue; }
    if (cur) {
      if (/^\s{0,3}>/.test(line)) { cur.push(line); continue; }
      out.push(cur.join('\n'));
      cur = null;
    }
    if (/^\s{0,3}>\s*\[!examen\]/i.test(line)) cur = [line];
  }
  if (cur) out.push(cur.join('\n'));
  return out;
}

/**
 * «Solo ★»: lo que hay que repasar el día antes del examen.
 * - Un ## con ★ entra entero.
 * - De los demás ## entran sus ### con ★ y sus recuadros [!EXAMEN], bajo el título del ##.
 * - Del texto antes del primer ## solo entran los recuadros [!EXAMEN].
 * Devuelve '' si la hoja no marca nada.
 */
export function starOnly(markdown: string): string {
  const parts: string[] = [];
  for (const s of sectionsOf(markdown)) {
    const head = s.heading ? s.raw : null;
    if (s.star) { parts.push(`${head}\n\n${s.body}`); continue; }
    const picked: string[] = [];
    // Los ### con ★ de este apartado, enteros.
    const subs = subsectionsOf(s.body);
    for (const sub of subs) if (sub.star) picked.push(sub.text);
    // Y los recuadros de examen que no estén ya dentro de un ### con ★.
    for (const sub of subs) if (!sub.star) picked.push(...examCallouts(sub.text));
    if (!picked.length) continue;
    parts.push(head ? `${head}\n\n${picked.join('\n\n')}` : picked.join('\n\n'));
  }
  return parts.join('\n\n').trim();
}

/** Parte el cuerpo de un ## por sus ###: el texto antes del primero va aparte, sin ★. */
function subsectionsOf(body: string): { text: string; star: boolean }[] {
  const out: { text: string[]; star: boolean }[] = [{ text: [], star: false }];
  let fence: string | null = null;
  for (const line of body.split('\n')) {
    const f = line.match(/^\s{0,3}(```|~~~)/);
    if (fence) { if (f && f[1] === fence) fence = null; }
    else if (f) fence = f[1];
    else if (/^###\s/.test(line)) out.push({ text: [], star: line.includes('★') });
    out[out.length - 1].text.push(line);
  }
  return out.map((s) => ({ text: s.text.join('\n').trim(), star: s.star })).filter((s) => s.text);
}
