// Bloques ```pizarra: esquemas con trazo a mano (cajas, círculos, flechas, textos), que la app
// dibuja con rough.js. Aquí solo se LEEN las órdenes y se calculan las posiciones: lógica pura,
// sin ejecutar nada de la hoja. Se prueba en sketch.test.ts.
//
//   boca = caja(0, 0, 4, 2, "Boca")
//   esto = caja(0, 4, 4, 2, "Estómago") color=rojo relleno
//   flecha(boca, esto, "bolo")
//   ---                         ← cada «---» empieza un paso nuevo
//   texto(6, 5, "Ácido + pepsina")
//
// Las medidas van en cuadros: x hacia la derecha, y hacia ABAJO (como se lee una hoja).

export type SketchFn = 'caja' | 'circulo' | 'elipse' | 'rombo' | 'texto' | 'linea' | 'flecha' | 'trazo';

export interface Shape { kind: 'caja' | 'circulo' | 'elipse' | 'rombo'; cx: number; cy: number; hw: number; hh: number }

export interface SketchItem {
  id: string;
  fn: SketchFn;
  /** Figuras cerradas: centro y medias medidas. */
  shape?: Shape;
  /** Líneas, flechas y trazos: los puntos ya calculados (las flechas entre figuras salen del borde). */
  points?: [number, number][];
  /** Texto dentro de la figura, junto a la flecha o suelto. «\n» parte la línea. */
  text?: string;
  /** Para texto suelto: dónde va. */
  at?: [number, number];
  color?: string;
  fill?: 'hachure' | 'solid';
  dashed?: boolean;
  width?: number;
  step: number;
  line: number;
}

export interface Sketch { items: SketchItem[]; steps: number; light: boolean; box: { x: number; y: number; w: number; h: number } }

export const SKETCH_COLORS: Record<string, string> = {
  rojo: '#ef4444', azul: '#3b82f6', verde: '#22c55e', naranja: '#f97316', morado: '#a855f7',
  rosa: '#ec4899', gris: '#9ca3af', negro: '#111111', blanco: '#ffffff', dorado: '#fbbf24', amarillo: '#facc15', cian: '#06b6d4',
};

const FNS: SketchFn[] = ['caja', 'circulo', 'elipse', 'rombo', 'texto', 'linea', 'flecha', 'trazo'];

export class SketchError extends Error {
  constructor(public line: number, msg: string) { super(`Línea ${line}: ${msg}`); }
}

const deaccent = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

function splitArgs(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote = false;
  for (const ch of s) {
    if (ch === '"') quote = !quote;
    if (ch === ',' && !quote) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

type Arg = { kind: 'num'; value: number } | { kind: 'ref'; name: string } | { kind: 'str'; value: string };

/**
 * Punto del borde de una figura en la dirección (dx, dy) desde su centro.
 * Sirve para que las flechas empiecen y acaben en el borde y no en el centro.
 */
export function edgePoint(s: Shape, dx: number, dy: number): [number, number] {
  const len = Math.hypot(dx, dy);
  if (!len) return [s.cx, s.cy];
  const ux = dx / len;
  const uy = dy / len;
  let t: number;
  if (s.kind === 'caja') t = Math.min(ux ? s.hw / Math.abs(ux) : Infinity, uy ? s.hh / Math.abs(uy) : Infinity);
  else if (s.kind === 'rombo') t = 1 / (Math.abs(ux) / s.hw + Math.abs(uy) / s.hh);
  else t = 1 / Math.sqrt((ux / s.hw) ** 2 + (uy / s.hh) ** 2);
  return [s.cx + ux * t, s.cy + uy * t];
}

export function parseSketch(code: string): Sketch {
  const items: SketchItem[] = [];
  const shapes = new Map<string, Shape>();
  const names = new Set<string>();
  let step = 0;
  let light = false;
  let auto = 0;
  code.split('\n').forEach((raw, i) => {
    const line = i + 1;
    // Comentarios con // o # (fuera de comillas basta con mirar si hay comillas antes).
    const text = raw.replace(/\s*(?:\/\/|#)(?=(?:[^"]*"[^"]*")*[^"]*$).*$/, '').trim();
    if (!text) return;
    if (/^-{3,}$/.test(text)) { if (items.some((c) => c.step === step)) step++; return; }
    if (deaccent(text).toLowerCase() === 'claro') { light = true; return; }
    const head = text.match(/^(?:([A-Za-z][A-Za-z0-9_]{0,23})\s*=\s*)?([A-Za-zÁÉÍÓÚáéíóúñ]+)\s*\(/);
    let close = -1;
    if (head) {
      let quote = false;
      for (let j = head[0].length; j < text.length; j++) {
        if (text[j] === '"') quote = !quote;
        if (!quote && text[j] === ')') { close = j; break; }
      }
    }
    if (!head || close < 0) throw new SketchError(line, `no entiendo «${text}». Se escribe como  a = caja(0, 0, 4, 2, "Texto")`);
    const fn = deaccent(head[2]).toLowerCase() as SketchFn;
    if (!FNS.includes(fn)) throw new SketchError(line, `«${head[2]}» no es una orden conocida (${FNS.join(', ')})`);
    const id = head[1] ?? `_${++auto}`;
    if (names.has(id)) throw new SketchError(line, `«${id}» ya existe`);
    const args: Arg[] = splitArgs(text.slice(head[0].length, close)).map((p) => {
      if (/^".*"$/.test(p)) return { kind: 'str', value: p.slice(1, -1).replace(/\\n/g, '\n').slice(0, 120) };
      const n = Number(p);
      if (p !== '' && Number.isFinite(n)) return { kind: 'num', value: n };
      if (!shapes.has(p)) throw new SketchError(line, `«${p}» no es un número ni una figura definida antes`);
      return { kind: 'ref', name: p };
    });
    const nums = args.filter((a) => a.kind === 'num').map((a) => (a as { value: number }).value);
    const refs = args.filter((a) => a.kind === 'ref').map((a) => shapes.get((a as { name: string }).name)!);
    const strs = args.filter((a) => a.kind === 'str').map((a) => (a as { value: string }).value);
    const want = (ok: boolean, how: string) => { if (!ok) throw new SketchError(line, `${fn} se escribe ${how}`); };
    const item: SketchItem = { id, fn, step, line };
    if (strs.length) item.text = strs[0];
    if (fn === 'caja' || fn === 'elipse' || fn === 'rombo') {
      want(nums.length === 4 && !refs.length && strs.length <= 1, `${fn}(x, y, ancho, alto, "texto")`);
      const [x, y, w, h] = nums;
      want(w > 0 && h > 0, 'con ancho y alto mayores que 0');
      item.shape = { kind: fn, cx: x + w / 2, cy: y + h / 2, hw: w / 2, hh: h / 2 };
    } else if (fn === 'circulo') {
      want(nums.length === 3 && !refs.length && strs.length <= 1 && nums[2] > 0, 'circulo(x del centro, y del centro, radio, "texto")');
      item.shape = { kind: 'circulo', cx: nums[0], cy: nums[1], hw: nums[2], hh: nums[2] };
    } else if (fn === 'texto') {
      want(nums.length === 2 && !refs.length && strs.length === 1, 'texto(x, y, "texto")');
      item.at = [nums[0], nums[1]];
    } else if (fn === 'linea' || fn === 'flecha') {
      if (refs.length === 2 && !nums.length) {
        const [a, b] = refs;
        item.points = [edgePoint(a, b.cx - a.cx, b.cy - a.cy), edgePoint(b, a.cx - b.cx, a.cy - b.cy)];
      } else {
        want(nums.length === 4 && !refs.length, `${fn}(figura1, figura2, "texto") o ${fn}(x1, y1, x2, y2, "texto")`);
        item.points = [[nums[0], nums[1]], [nums[2], nums[3]]];
      }
      want(strs.length <= 1, 'con un solo texto');
    } else {
      want(nums.length >= 4 && nums.length % 2 === 0 && nums.length <= 80 && !refs.length && !strs.length, 'trazo(x1, y1, x2, y2, x3, y3…)');
      item.points = [];
      for (let k = 0; k < nums.length; k += 2) item.points.push([nums[k], nums[k + 1]]);
    }
    for (const v of item.points?.flat() ?? []) want(Math.abs(v) <= 500, 'con medidas entre -500 y 500');
    if (item.shape) want(Math.abs(item.shape.cx) <= 500 && Math.abs(item.shape.cy) <= 500 && item.shape.hw <= 250 && item.shape.hh <= 250, 'con medidas entre -500 y 500');
    // Opciones detrás: color=rojo  relleno  relleno=solido  discontinua  grosor=3
    const opts = text.slice(close + 1).trim().match(/[a-zA-Záéíóú]+(?:=(?:"[^"]*"|\S+))?/g) ?? [];
    for (const o of opts) {
      const [k0, v0] = o.split(/=(.*)/s);
      const k = deaccent(k0).toLowerCase();
      const v = v0?.replace(/^"|"$/g, '');
      if (k === 'color' && v) {
        const c = SKETCH_COLORS[deaccent(v).toLowerCase()] ?? (/^#[0-9a-f]{3,8}$/i.test(v) ? v : null);
        if (!c) throw new SketchError(line, `color «${v}» no conocido (${Object.keys(SKETCH_COLORS).join(', ')} o #rrggbb)`);
        item.color = c;
      } else if (k === 'relleno') item.fill = v && deaccent(v).toLowerCase() === 'solido' ? 'solid' : 'hachure';
      else if (k === 'discontinua' || k === 'discontinuo') item.dashed = true;
      else if (k === 'grosor' && v && Number.isFinite(Number(v))) item.width = Math.min(8, Math.max(0.5, Number(v)));
      else throw new SketchError(line, `opción «${o}» no conocida (color=…, relleno, relleno=solido, discontinua, grosor=…)`);
    }
    names.add(id);
    if (item.shape) shapes.set(id, item.shape);
    items.push(item);
  });
  if (!items.length) throw new SketchError(1, 'la pizarra está vacía');
  return { items, steps: Math.max(...items.map((c) => c.step)) + 1, light, box: boxOf(items) };
}

/** Rectángulo que abarca todo (con todos los pasos, para que el dibujo no salte al avanzar) y un margen. */
function boxOf(items: SketchItem[]): Sketch['box'] {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const it of items) {
    if (it.shape) { xs.push(it.shape.cx - it.shape.hw, it.shape.cx + it.shape.hw); ys.push(it.shape.cy - it.shape.hh, it.shape.cy + it.shape.hh); }
    for (const [x, y] of it.points ?? []) { xs.push(x); ys.push(y); }
    if (it.at && it.text) {
      // El texto suelto ocupa más o menos medio cuadro por letra, centrado en su punto.
      const longest = Math.max(...it.text.split('\n').map((l) => l.length));
      const lines = it.text.split('\n').length;
      xs.push(it.at[0] - longest * 0.25, it.at[0] + longest * 0.25);
      ys.push(it.at[1] - lines * 0.35, it.at[1] + lines * 0.35);
    }
  }
  const pad = 0.8;
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
}
