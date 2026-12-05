// Datos de la pizarra (sin React ni Supabase): formato, figuras, selección y unión de dos copias.

/** Coordenadas «del lienzo»: 1 = 1 px con el zoom al 100 %. p = [x, y, presión]. */
export interface Stroke { c: string; w: number; p: number[][] }
export interface Label { x: number; y: number; t: string; c: string }
export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse';
/** Figura de a a b (para rect y elipse, a y b son esquinas opuestas). */
export interface Shape { k: ShapeKind; a: [number, number]; b: [number, number]; c: string; w: number }
export interface BoardData { strokes: Stroke[]; texts: Label[]; shapes: Shape[] }
export interface View { x: number; y: number; z: number }

/** Lo que se guarda en el navegador: el dibujo, la vista y el estado con la nube. */
export interface LocalBoard extends BoardData {
  view?: View;
  /** Cuenta dueña de la copia. */
  uid?: string;
  /** updated_at de la nube con el que coincide esta copia. */
  ver?: string;
  /** Hay cambios aquí que aún no están en la nube. */
  dirty?: boolean;
}

export type ItemRef = { kind: 'strokes' | 'texts' | 'shapes'; i: number };
export interface Box { x: number; y: number; w: number; h: number }

export const emptyBoard = (): BoardData => ({ strokes: [], texts: [], shapes: [] });
export const isEmpty = (b: BoardData) => !b.strokes.length && !b.texts.length && !b.shapes.length;

const KINDS: ShapeKind[] = ['line', 'arrow', 'rect', 'ellipse'];
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const pt = (v: unknown): v is [number, number] => Array.isArray(v) && num(v[0]) && num(v[1]);

/** Lee cualquier copia (de la nube, del navegador o del formato antiguo por páginas) sin fallar. */
export function normalize(raw: unknown): LocalBoard {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: LocalBoard = emptyBoard();
  if (Array.isArray(s.strokes)) {
    out.strokes = (s.strokes as Stroke[]).filter((x) => x && typeof x.c === 'string' && num(x.w) && Array.isArray(x.p));
  } else if (Array.isArray(s.pages)) {
    // Formato antiguo: páginas con medidas relativas al ancho.
    (s.pages as Stroke[][]).forEach((pg, i) => pg.forEach((st) => out.strokes.push({ ...st, p: st.p.map(([x, y, pr]) => [x * 800, y * 800 + i * 1100, pr]) })));
  }
  if (Array.isArray(s.texts)) out.texts = (s.texts as Label[]).filter((t) => t && num(t.x) && num(t.y) && typeof t.t === 'string');
  if (Array.isArray(s.shapes)) out.shapes = (s.shapes as Shape[]).filter((f) => f && KINDS.includes(f.k) && pt(f.a) && pt(f.b) && typeof f.c === 'string');
  const v = s.view as View | undefined;
  if (v && num(v.x) && num(v.y) && num(v.z) && v.z > 0) out.view = { x: v.x, y: v.y, z: v.z };
  if (typeof s.uid === 'string') out.uid = s.uid;
  if (typeof s.ver === 'string') out.ver = s.ver;
  if (s.dirty === true) out.dirty = true;
  return out;
}

/** Solo el dibujo (lo que va a la nube). */
export const drawing = (b: BoardData): BoardData => ({ strokes: b.strokes, texts: b.texts, shapes: b.shapes });

/**
 * Une dos copias que cambiaron por separado (p. ej. PC sin conexión y móvil).
 * No se pierde nada: queda todo lo de las dos. Lo borrado en una sola copia puede volver.
 */
export function mergeBoards(a: BoardData, b: BoardData): BoardData {
  const join = <T>(x: T[], y: T[]) => {
    const seen = new Set(x.map((v) => JSON.stringify(v)));
    return [...x, ...y.filter((v) => !seen.has(JSON.stringify(v)))];
  };
  return { strokes: join(a.strokes, b.strokes), texts: join(a.texts, b.texts), shapes: join(a.shapes, b.shapes) };
}

/**
 * Lleva a `theirs` los cambios hechos en pantalla desde `base` (lo añadido y lo quitado).
 * Sirve cuando llega la copia de la nube mientras se sigue dibujando.
 */
export function rebase(base: BoardData, mine: BoardData, theirs: BoardData): BoardData {
  const pick = <T>(b: T[], m: T[], t: T[]) => {
    const bk = new Set(b.map((v) => JSON.stringify(v)));
    const mk = new Set(m.map((v) => JSON.stringify(v)));
    const removed = new Set([...bk].filter((k) => !mk.has(k)));
    const kept = t.filter((v) => !removed.has(JSON.stringify(v)));
    const tk = new Set(kept.map((v) => JSON.stringify(v)));
    return [...kept, ...m.filter((v) => { const k = JSON.stringify(v); return !bk.has(k) && !tk.has(k); })];
  };
  return { strokes: pick(base.strokes, mine.strokes, theirs.strokes), texts: pick(base.texts, mine.texts, theirs.texts), shapes: pick(base.shapes, mine.shapes, theirs.shapes) };
}

export const sameDrawing = (a: BoardData, b: BoardData) => JSON.stringify(drawing(a)) === JSON.stringify(drawing(b));

// ---------- Figuras ----------

export function shapeBox(f: Shape): Box {
  const x = Math.min(f.a[0], f.b[0]);
  const y = Math.min(f.a[1], f.b[1]);
  return { x, y, w: Math.abs(f.b[0] - f.a[0]), h: Math.abs(f.b[1] - f.a[1]) };
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** ¿El punto toca el borde de la figura? (las figuras no tienen relleno). */
export function hitShape(f: Shape, x: number, y: number, rad: number): boolean {
  const r = rad + f.w / 2;
  if (f.k === 'line' || f.k === 'arrow') return distToSegment(x, y, f.a[0], f.a[1], f.b[0], f.b[1]) < r;
  const b = shapeBox(f);
  if (f.k === 'rect') {
    const [x0, y0, x1, y1] = [b.x, b.y, b.x + b.w, b.y + b.h];
    return [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]].some(([a, c, d, e]) => distToSegment(x, y, a, c, d, e) < r);
  }
  // Elipse: distancia aproximada al borde.
  const rx = b.w / 2;
  const ry = b.h / 2;
  const cx = b.x + rx;
  const cy = b.y + ry;
  if (rx < 1 || ry < 1) return distToSegment(x, y, b.x, b.y, b.x + b.w, b.y + b.h) < r;
  const ang = Math.atan2((y - cy) / ry, (x - cx) / rx);
  return Math.hypot(x - (cx + rx * Math.cos(ang)), y - (cy + ry * Math.sin(ang))) < r;
}

export function hitStroke(s: Stroke, x: number, y: number, rad: number): boolean {
  const r = rad + s.w / 2;
  if (s.p.length === 1) return Math.hypot(s.p[0][0] - x, s.p[0][1] - y) < r;
  for (let i = 1; i < s.p.length; i++) if (distToSegment(x, y, s.p[i - 1][0], s.p[i - 1][1], s.p[i][0], s.p[i][1]) < r) return true;
  return false;
}

export function strokeBox(s: Stroke): Box {
  const xs = s.p.map((q) => q[0]);
  const ys = s.p.map((q) => q[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Mueve un elemento dx, dy en el lienzo. */
export function moveItem(b: BoardData, ref: ItemRef, dx: number, dy: number): BoardData {
  if (ref.kind === 'strokes') {
    return { ...b, strokes: b.strokes.map((s, i) => (i === ref.i ? { ...s, p: s.p.map(([x, y, p]) => [round(x + dx), round(y + dy), p]) } : s)) };
  }
  if (ref.kind === 'texts') return { ...b, texts: b.texts.map((t, i) => (i === ref.i ? { ...t, x: round(t.x + dx), y: round(t.y + dy) } : t)) };
  return {
    ...b,
    shapes: b.shapes.map((f, i) => (i === ref.i ? { ...f, a: [round(f.a[0] + dx), round(f.a[1] + dy)], b: [round(f.b[0] + dx), round(f.b[1] + dy)] } : f)),
  };
}

export function removeItem(b: BoardData, ref: ItemRef): BoardData {
  return { ...b, [ref.kind]: (b[ref.kind] as unknown[]).filter((_, i) => i !== ref.i) } as BoardData;
}

export const round = (v: number) => Math.round(v * 10) / 10;
