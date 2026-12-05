// Bloques ```lamina: una imagen de la hoja con chinchetas numeradas (Anatomía, mapas, circuitos…).
// Se escriben a mano; solo se LEEN aquí (lógica pura, probada en lamina.test.ts).
//
//   imagen: corazon.png
//   titulo: El corazón
//   1 | 32, 41 | Aorta | Sale del ventrículo izquierdo
//   2 | 60, 20 | Vena cava superior
//
// Las coordenadas son porcentajes de la imagen: x de 0 (izquierda) a 100 (derecha), y de 0 (arriba) a 100 (abajo).

export interface Pin { n: number; x: number; y: number; label: string; note?: string }
export interface Lamina { image: string; title?: string; pins: Pin[] }

export class LaminaError extends Error {
  constructor(public line: number, msg: string) { super(`Línea ${line}: ${msg}`); }
}

export function parseLamina(code: string): Lamina {
  let image = '';
  let title: string | undefined;
  const pins: Pin[] = [];
  code.split('\n').forEach((raw, i) => {
    const line = i + 1;
    const text = raw.trim();
    if (!text || text.startsWith('#') || text.startsWith('//')) return;
    const kv = text.match(/^(imagen|titulo|título)\s*:\s*(.+)$/i);
    if (kv) {
      if (/^imagen$/i.test(kv[1])) image = kv[2].trim(); else title = kv[2].trim().slice(0, 80);
      return;
    }
    const parts = text.split('|').map((p) => p.trim());
    if (parts.length < 3) throw new LaminaError(line, `no entiendo «${text}». Una chincheta se escribe  1 | 32, 41 | Aorta`);
    const n = Number(parts[0]);
    const [x, y] = parts[1].split(/[,\s]+/).filter(Boolean).map(Number);
    if (!Number.isInteger(n) || n < 1) throw new LaminaError(line, 'el número de la chincheta es un entero desde 1');
    if (![x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 100)) throw new LaminaError(line, 'x e y van de 0 a 100 (porcentaje de la imagen)');
    if (!parts[2]) throw new LaminaError(line, 'falta el nombre de la chincheta');
    if (pins.some((p) => p.n === n)) throw new LaminaError(line, `la chincheta ${n} ya existe`);
    pins.push({ n, x, y, label: parts[2].slice(0, 80), note: parts[3] ? parts.slice(3).join(' | ').slice(0, 240) : undefined });
  });
  if (!image) throw new LaminaError(1, 'falta la imagen:  imagen: corazon.png');
  if (!pins.length) throw new LaminaError(1, 'la lámina no tiene chinchetas');
  if (pins.length > 60) throw new LaminaError(1, 'máximo 60 chinchetas por lámina');
  return { image, title, pins: pins.sort((a, b) => a.n - b.n) };
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

/** ¿Vale la respuesta? Ignora mayúsculas y tildes y perdona una errata (dos en nombres largos). */
export function sameAnswer(answer: string, label: string): boolean {
  const a = norm(answer);
  const b = norm(label);
  if (!a || !b) return false;
  if (a === b) return true;
  return distance(a, b) <= (b.length > 9 ? 2 : b.length > 4 ? 1 : 0);
}

/** Tarjetas de lámina: UNA tarjeta con todas las chinchetas numeradas; si son más de 10, se reparten en varias iguales. */
export const PIN_LANG = 'laminapin';
export const PINS_PER_CARD = 10;
type PinXY = Pick<Pin, 'n' | 'x' | 'y'>;

export function pinSpec(pageId: string, image: string, pins: readonly PinXY[]): string {
  return [`pagina: ${pageId}`, `imagen: ${image}`, ...pins.map((p) => `pin: ${p.n} | ${p.x}, ${p.y}`)].join('\n');
}

/** Reparte las chinchetas en grupos de 10 como máximo, lo más iguales posible (13 → 7 y 6). */
export function pinGroups(pins: readonly Pin[]): Pin[][] {
  const k = Math.max(1, Math.ceil(pins.length / PINS_PER_CARD));
  const size = Math.ceil(pins.length / k);
  return Array.from({ length: k }, (_, i) => pins.slice(i * size, (i + 1) * size)).filter((g) => g.length);
}

export function pinCards(pageId: string, image: string, pins: readonly Pin[]): { front: string; back: string; spec: string }[] {
  return pinGroups(pins).map((g, i, all) => {
    const spec = pinSpec(pageId, image, g);
    return {
      spec,
      front: `¿Cómo se llama cada parte numerada?${all.length > 1 ? ` (${i + 1}/${all.length})` : ''}\n\n\`\`\`${PIN_LANG}\n${spec}\n\`\`\``,
      back: g.map((p) => `${p.n}. **${p.label}**${p.note ? ` — ${p.note}` : ''}`).join('\n'),
    };
  });
}

export function parsePinCard(code: string): { pageId: string; image: string; pins: PinXY[] } | null {
  const get = (k: string) => code.match(new RegExp(`^${k}:\\s*(.+)$`, 'm'))?.[1].trim();
  const pageId = get('pagina');
  const image = get('imagen');
  if (!pageId || !/^[0-9a-f-]{8,40}$/i.test(pageId) || !image) return null;
  const pins: PinXY[] = [];
  for (const m of code.matchAll(/^pin:\s*(\d+)\s*\|\s*([\d.]+)\s*,\s*([\d.]+)\s*$/gm)) {
    const [n, x, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (![x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 100)) return null;
    pins.push({ n, x, y });
  }
  // Formato antiguo (una chincheta por tarjeta): pin: x, y
  const old = code.match(/^pin:\s*([\d.]+)\s*,\s*([\d.]+)\s*$/m);
  if (!pins.length && old && [old[1], old[2]].every((v) => Number(v) >= 0 && Number(v) <= 100)) pins.push({ n: 1, x: Number(old[1]), y: Number(old[2]) });
  return pins.length ? { pageId, image, pins } : null;
}
