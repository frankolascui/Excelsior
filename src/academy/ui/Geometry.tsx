import { useEffect, useMemo, useRef, useState } from 'react';
import { compileFormula, dataOf, rowsOf, keyPoints, parseGeometry, prettyFormula, sliderOf, type GeoArg, type GeoCommand, type Geometry } from '../study/geometry';
import { Icon } from './Icon';
import { ZoomLayer } from './Zoom';

// JSXGraph pesa: se descarga solo la primera vez que una hoja tiene un bloque ```geometria.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
let loading: Promise<Any> | null = null;
function load() {
  return (loading ??= import('jsxgraph').then((m: Any) => {
    const JXG = m.default ?? m;
    // Todo el texto se pinta como texto SVG, nunca como HTML: una hoja no puede colar etiquetas.
    const walk = (o: Any) => {
      for (const k of Object.keys(o ?? {})) {
        if (k === 'display' && o[k] === 'html') o[k] = 'internal';
        else if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) walk(o[k]);
      }
    };
    walk(JXG.Options);
    return JXG;
  }));
}
let seq = 0;
type Box = [number, number, number, number];

function colorsOf(el: HTMLElement, light: boolean) {
  const v = getComputedStyle(el).getPropertyValue('--spine').trim();
  const accent = /^#[0-9a-f]{3,8}$/i.test(v) ? v : '#a855f7';
  // Colores de las funciones sin color, los de Desmos (algo más vivos sobre fondo oscuro).
  const pal = light ? ['#c74440', '#2d70b3', '#388c46', '#6042a6', '#fa7e19', '#000000'] : ['#ef6b62', '#5b9bea', '#57b65f', '#a483e8', '#f59a42', '#e6e6ef'];
  return light ? { fg: '#1f2937', accent: '#7c3aed', soft: '#6b7280', bg: '#ffffff', pal } : { fg: '#e6e6ef', accent, soft: '#9a9ab0', bg: '#111118', pal };
}

/** Puntos que el alumno ha arrastrado: nombre → [x, y]. Se conservan al cambiar de paso o de tamaño. */
export type Moved = Map<string, [number, number]>;
/** Estado vivo de una figura, compartido por el dibujo pequeño y el ampliado. */
interface Live {
  moved: Moved;
  /** Valor actual de cada deslizador. */
  vals: Map<string, number>;
  /** Funciones apagadas desde la leyenda. */
  off: Set<string>;
  draggable: boolean;
  onMove?: () => void;
}

const fmt = (n: number) => (Number.isFinite(n) ? (Math.abs(n) < 0.005 ? 0 : n).toLocaleString('es-ES', { maximumFractionDigits: 2 }) : '—');
/** Pendiente de f en x (derivada numérica centrada). */
const slope = (f: (x: number) => number, x: number) => { const h = 1e-4; return (f(x + h) - f(x - h)) / (2 * h); };

/** Crea en el tablero las órdenes de los pasos 0…upto-1. Devuelve los objetos creados por nombre. */
function build(board: Any, g: Geometry, upto: number, c: ReturnType<typeof colorsOf>, live: Live) {
  const o: Record<string, Any> = {};
  const sliders = new Set(g.commands.filter((k) => k.fn === 'deslizador').map((k) => k.id));
  const get = (name: string) => live.vals.get(name) ?? NaN;
  const val = (a: GeoArg) => (a.kind === 'ref' ? (sliders.has(a.name) ? () => get(a.name) : o[a.name]) : a.value);
  let nf = 0;
  for (const raw of g.commands) {
    if (raw.step >= upto) break;
    if (raw.fn === 'tabla') { buildTable(board, raw, o, c, live); continue; }
    if (raw.fn === 'deslizador') continue; // se mueve con la barra de encima del dibujo
    const cmd = raw.fn === 'funcion' ? { ...raw, color: raw.color ?? c.pal[nf++ % c.pal.length], hidden: raw.hidden || live.off.has(raw.id) } : raw;
    let args = cmd.args.map(val);
    const free = (cmd.fn === 'punto' && !cmd.fixed && cmd.args.every((a) => a.kind === 'num')) || (cmd.fn === 'sobre' && !cmd.fixed);
    if (free && live.moved.has(cmd.id)) args = cmd.fn === 'sobre' ? [args[0], ...live.moved.get(cmd.id)!] : live.moved.get(cmd.id)!;
    const ob = make(board, cmd, args, c, get);
    o[cmd.id] = ob;
    if (free && ob) {
      ob.setAttribute({ fixed: !live.draggable, highlight: live.draggable });
      if (live.draggable) ob.on('drag', () => { live.moved.set(cmd.id, [ob.X(), ob.Y()]); live.onMove?.(); });
    }
    if (ob && !cmd.hidden) measure(board, cmd, ob, c);
  }
  return o;
}

/** Tabla estilo Desmos: cada fila es un punto del dibujo. De datos = se arrastra; de función = sigue la curva. */
export const tablePointKey = (id: string, i: number) => `${id}#${i}`;
function buildTable(board: Any, k: GeoCommand, o: Record<string, Any>, c: ReturnType<typeof colorsOf>, live: Live) {
  const look = { fixed: true, withLabel: false, size: 4, strokeWidth: 1.5, strokeColor: k.color ?? c.accent, fillColor: k.color ?? c.accent, highlight: false, showInfobox: false };
  if (k.args[0].kind === 'str') {
    const { xs, ys } = dataOf(k.args[0].value, (k.args[1] as { value: string }).value);
    xs.forEach((x, i) => {
      const key = tablePointKey(k.id, i);
      const [px, py] = live.moved.get(key) ?? [x, ys[i]];
      const p = board.create('point', [px, py], look);
      p.setAttribute({ fixed: !live.draggable, highlight: live.draggable });
      if (live.draggable) p.on('drag', () => { live.moved.set(key, [p.X(), p.Y()]); live.onMove?.(); });
      o[key] = p;
    });
  } else {
    const f = o[(k.args[0] as { name: string }).name]?.__f as ((x: number) => number) | undefined;
    if (!f) return;
    rowsOf(k).forEach((x, i) => { o[tablePointKey(k.id, i)] = board.create('point', [x, () => f(x)], look); });
  }
}

/** Medidas que se recalculan solas al mover los puntos (estilo GeoGebra). */
function measure(board: Any, k: GeoCommand, ob: Any, c: ReturnType<typeof colorsOf>) {
  const color = k.color ?? c.fg;
  const t = (x: () => number, y: () => number, text: () => string, anchorX = 'middle') =>
    board.create('text', [x, y, text], { strokeColor: color, fontSize: 14, display: 'internal', fixed: true, highlight: false, anchorX, anchorY: 'bottom', cssClass: 'geo-measure' });
  const name = k.label ?? (/^[A-Za-z]/.test(k.id) && !k.id.startsWith('_') ? k.id : '');
  const unit = () => { const [x0, , x1] = board.getBoundingBox(); return (x1 - x0) / 40; };
  if (k.coords && ob.elementClass === 1) {
    t(() => ob.X(), () => ob.Y() - 0.55, () => `(${fmt(ob.X())}, ${fmt(ob.Y())})`);
  }
  if (!k.measure) return;
  if (k.fn === 'segmento' || k.fn === 'vector') {
    const [p, q] = [ob.point1, ob.point2];
    t(() => p.X() + (q.X() - p.X()) * 0.3, () => p.Y() + (q.Y() - p.Y()) * 0.3 + 0.3, () => `${p.name && q.name ? p.name + q.name : name} = ${fmt(Math.hypot(q.X() - p.X(), q.Y() - p.Y()))}`);
  } else if (k.fn === 'circulo' || k.fn === 'circunscrita' || k.fn === 'inscrita') {
    t(() => ob.center.X(), () => ob.center.Y() + ob.Radius() + 0.15, () => `r = ${fmt(ob.Radius())}`);
  } else if (k.fn === 'angulo') {
    const v = ob.point2 ?? ob.center;
    t(() => v.X(), () => v.Y() + 1, () => `${fmt((ob.Value() * 180) / Math.PI)}°`);
  } else if (k.fn === 'poligono') {
    const vs = ob.vertices.slice(0, -1);
    t(() => vs.reduce((s: number, p: Any) => s + p.X(), 0) / vs.length, () => vs.reduce((s: number, p: Any) => s + p.Y(), 0) / vs.length,
      () => `Área = ${fmt(Math.abs(ob.Area()))}`);
  } else if (k.fn === 'tangente' && ob.__at) {
    const [px, f] = ob.__at as [() => number, (x: number) => number];
    // En la esquina de arriba a la izquierda, para no tapar el punto.
    const n = (board.__corner = (board.__corner ?? 0) + 1);
    t(() => board.getBoundingBox()[0] + unit() * 0.8, () => board.getBoundingBox()[1] - unit() * 2 * n, () => `pendiente en ${ob.__name || 'el punto'} = ${fmt(slope(f, px()))}`, 'left');
  } else if (k.fn === 'sobre' || k.fn === 'punto') {
    t(() => ob.X() + unit() * 0.8, () => ob.Y() - unit() * 1.8, () => `(${fmt(ob.X())}, ${fmt(ob.Y())})`, 'left');
  }
}

function make(board: Any, k: GeoCommand, a: Any[], c: ReturnType<typeof colorsOf>, get: (name: string) => number): Any {
  const stroke = k.color ?? c.fg;
  const base = {
    strokeColor: stroke, strokeWidth: k.width ?? 2, dash: k.dashed ? 2 : 0, visible: !k.hidden, highlight: false, fixed: true,
    name: k.label ?? '', withLabel: !!k.label, label: { strokeColor: k.color ?? c.fg, fontSize: 15, display: 'internal' },
  };
  const point = { ...base, strokeColor: k.color ?? c.accent, fillColor: k.color ?? c.accent, size: 3, strokeWidth: 1, label: { ...base.label, offset: [6, 8] } };
  const hide = { visible: false, withLabel: false, fixed: true };
  switch (k.fn) {
    case 'punto': return board.create('point', a, point);
    case 'segmento': return board.create('segment', a, base);
    case 'recta': return board.create('line', a, base);
    case 'semirrecta': return board.create('line', a, { ...base, straightFirst: false });
    case 'vector': return board.create('arrow', a, base);
    case 'circulo': return board.create('circle', a, { ...base, fillOpacity: 0 });
    case 'arco': return board.create('arc', a, { ...base, fillOpacity: 0 });
    case 'semicircunferencia': return board.create('semicircle', a, { ...base, fillOpacity: 0 });
    case 'poligono': return board.create('polygon', a, {
      ...base, fillColor: k.color ?? c.accent, fillOpacity: 0.12, vertices: { visible: false }, borders: { strokeColor: stroke, strokeWidth: k.width ?? 2, dash: k.dashed ? 2 : 0, highlight: false },
    });
    case 'medio': return board.create('midpoint', a, point);
    case 'mediatriz': {
      const seg = board.create('segment', a, hide);
      const mid = board.create('midpoint', a, hide);
      return board.create('perpendicular', [seg, mid], base);
    }
    case 'perpendicular': return board.create('perpendicular', a, base);
    case 'paralela': return board.create('parallel', a, base);
    case 'bisectriz': return board.create('bisector', a, base);
    case 'interseccion': return board.create('intersection', [a[0], a[1], a[2] ?? 0], point);
    case 'angulo': return board.create('angle', a, { ...base, radius: 0.8, fillColor: k.color ?? c.accent, fillOpacity: 0.25, name: k.label ?? '' });
    case 'tangente': {
      if (a[0]?.__f) {
        // Recta tangente a una función en el punto P: pasa por (x, f(x)) con la pendiente de la derivada.
        const f = a[0].__f as (x: number) => number;
        const px = () => a[1].X();
        const line = board.create('line', [[() => px(), () => f(px())], [() => px() + 1, () => f(px()) + slope(f, px())]], base);
        line.__at = [px, f];
        line.__name = a[1].name ?? '';
        return line;
      }
      const radius = board.create('line', [a[0].center, a[1]], hide);
      return board.create('perpendicular', [radius, a[1]], base);
    }
    case 'circunscrita': return board.create('circumcircle', a, { ...base, fillOpacity: 0, center: hide });
    case 'inscrita': return board.create('incircle', a, { ...base, fillOpacity: 0, center: hide });
    case 'texto': return board.create('text', a, { strokeColor: k.color ?? c.fg, fontSize: 15, display: 'internal', fixed: true, highlight: false });
    case 'funcion': {
      const raw = compileFormula(String(a[0]), new Set(collectNames(String(a[0]))));
      const f = (x: number) => raw(x, get);
      const ob = board.create('functiongraph', [f, ...a.slice(1)], { ...base, strokeWidth: k.width ?? 2.5 });
      ob.__f = f;
      if (k.args.length === 3) { ob.__x0 = Number(a[1]); ob.__x1 = Number(a[2]); }
      return ob;
    }
    case 'sobre': {
      const on = a[0];
      const x0 = Number(a[1]);
      const y0 = on?.__f ? on.__f(x0) : Number(a[2] ?? 0);
      return board.create('glider', [x0, Number.isFinite(y0) ? y0 : 0, on], { ...point, size: 4 });
    }
    case 'deslizador': return null;
  }
}

/** Nombres que aparecen en una fórmula (los deslizadores ya se comprobaron al leer la hoja). */
function collectNames(src: string) {
  return (src.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []);
}

/** Encuadre: todo lo dibujado con un margen, para no tener que escribir coordenadas de ventana. */
function boxOf(objs: Any[], g: Geometry): Box {
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (x: number, y: number) => { if (Number.isFinite(x) && Number.isFinite(y)) { xs.push(x); ys.push(y); } };
  for (const ob of objs) {
    if (!ob) continue;
    const t = ob.elementClass;
    if (t === 1 /* punto */ || ob.elType === 'text') add(ob.X(), ob.Y());
    if (ob.elType === 'circle') { const r = ob.Radius(); add(ob.center.X() - r, ob.center.Y() - r); add(ob.center.X() + r, ob.center.Y() + r); }
  }
  for (const ob of objs) {
    // Funciones con intervalo: se encuadra su recorrido (sin dejar que una asíntota estire el dibujo).
    if (!ob?.__f || !Number.isFinite(ob.__x0) || !Number.isFinite(ob.__x1)) continue;
    const ys2: number[] = [];
    for (let i = 0; i <= 40; i++) { const x = ob.__x0 + ((ob.__x1 - ob.__x0) * i) / 40; const y = ob.__f(x); add(x, NaN); if (Number.isFinite(y)) ys2.push(y); }
    ys2.sort((p, q) => p - q);
    if (ys2.length) { add(ob.__x0, ys2[Math.floor(ys2.length * 0.05)]); add(ob.__x1, ys2[Math.ceil(ys2.length * 0.95) - 1]); }
  }
  if (!xs.length) return [-5, 5, 5, -5];
  let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (g.axes) { x0 = Math.min(x0, 0); x1 = Math.max(x1, 0); y0 = Math.min(y0, 0); y1 = Math.max(y1, 0); }
  const w = Math.max(x1 - x0, 1);
  const h = Math.max(y1 - y0, 1);
  const m = 0.14 * Math.max(w, h);
  return [x0 - m, y1 + m, x1 + m, y0 - m];
}

/** Lo que la figura puede pedirle a su tablero: acercar, alejar, encuadrar y redibujar al mover un deslizador. */
interface BoardApi { setPoint: (key: string, x: number, y: number) => void; update: () => void; zoom: (inward: boolean) => void; fit: () => void; show: (id: string, on: boolean) => void }

/** El tablero: dibuja los pasos que tocan dentro de `el`. */
function GeoBoard({ g, step, big, live, version, onView, api }: {
  g: Geometry; step: number; big?: boolean; live: Live; version: number; onView?: (changed: boolean) => void; api?: (a: BoardApi | null) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  // 1. El encuadre se calcula con TODOS los pasos, para que la figura no salte al avanzar.
  useEffect(() => {
    let alive = true;
    load().then((JXG) => {
      const node = el.current;
      if (!alive || !node) return;
      node.id ||= `geo-${++seq}`;
      const b = JXG.JSXGraph.initBoard(node.id, { boundingbox: [-5, 5, 5, -5], keepaspectratio: true, axis: false, showCopyright: false, showNavigation: false });
      try { setBox(boxOf(Object.values(build(b, g, g.steps, colorsOf(node, g.light), { ...live, draggable: false })), g)); } catch (e) { setFailed((e as Error).message); }
      JXG.JSXGraph.freeBoard(b);
    }).catch((e) => alive && setFailed((e as Error).message));
    return () => { alive = false; };
  }, [g]);

  // 2. Se dibuja con ese encuadre los pasos visibles (y otra vez si cambia el tamaño).
  useEffect(() => {
    if (!box) return;
    let board: Any = null;
    let JXGref: Any = null;
    let alive = true;
    const draw = () => load().then((JXG) => {
      const node = el.current;
      if (!alive || !node) return;
      JXGref = JXG;
      const view = board?.getBoundingBox();
      if (board) JXG.JSXGraph.freeBoard(board);
      node.innerHTML = '';
      const c = colorsOf(node, g.light);
      // Ejes al estilo Desmos: línea firme sin flechas, números en las marcas grandes con un halo del color del fondo.
      const axis = (horizontal: boolean) => ({
        strokeColor: c.fg, strokeOpacity: 0.75, strokeWidth: 1.4, highlight: false, lastArrow: false, firstArrow: false,
        ticks: {
          strokeColor: c.fg, strokeOpacity: 0.5, majorHeight: 6, minorTicks: 0, insertTicks: true, minTicksDistance: 36, drawZero: false,
          label: { strokeColor: c.soft, display: 'internal', fontSize: 12, cssClass: 'geo-tick', highlightCssClass: 'geo-tick',
            offset: horizontal ? [0, -10] : [-8, 0], anchorX: horizontal ? 'middle' : 'right', anchorY: horizontal ? 'top' : 'middle' },
        },
      });
      board = JXG.JSXGraph.initBoard(node.id, {
        boundingbox: view ?? box, keepaspectratio: true, axis: g.axes, showCopyright: false, showNavigation: false,
        // Acercar y alejar con los botones − + (o Mayús + rueda, o dos dedos); arrastrando el fondo se mueve la vista.
        pan: { enabled: true, needShift: false, needTwoFingers: true },
        zoom: { enabled: true, wheel: true, needShift: true, pinch: true, min: 0.05, max: 40 },
        defaultAxes: { x: axis(true), y: axis(false) },
      });
      // Cuadrícula como la de Desmos: líneas principales suaves y, entre ellas, otras más finas todavía.
      if (g.grid) {
        board.create('grid', [], {
          forceSquare: 'min', majorStep: 'auto', minorElements: 'auto', highlight: false, strokeColor: c.fg,
          major: { face: 'line', strokeOpacity: g.light ? 0.2 : 0.16, strokeWidth: 1 },
          minor: { face: 'line', strokeOpacity: g.light ? 0.08 : 0.06, strokeWidth: 1 },
        });
      }
      let objs: Record<string, Any> = {};
      try { objs = build(board, g, step, c, { ...live, draggable: true }); } catch (e) { setFailed((e as Error).message); }
      const fns = Object.entries(objs).filter(([, ob]) => ob?.__f).map(([id, ob]) => ({ id, ob }));

      // Puntos clave (cortes, máximos, mínimos), grises como en Desmos: al pasar por encima o tocarlos dicen sus coordenadas.
      let keys: Any[] = [];
      const KIND: Record<string, string> = { raiz: 'corte con X', 'corte-y': 'corte con Y', max: 'máximo', min: 'mínimo', interseccion: 'corte' };
      const refreshKeys = () => {
        if (!fns.length) return;
        board.suspendUpdate();
        if (keys.length) board.removeObject(keys);
        keys = [];
        const [bx0, , bx1] = board.getBoundingBox();
        const on = fns.filter(({ id }) => !live.off.has(id));
        const lo = Math.max(bx0, ...on.map(({ ob }) => (Number.isFinite(ob.__x0) ? ob.__x0 : -Infinity)));
        const hi = Math.min(bx1, ...on.map(({ ob }) => (Number.isFinite(ob.__x1) ? ob.__x1 : Infinity)));
        if (on.length && hi > lo) {
          // Los puntos de la hoja (V, P…) mandan: no se tapan con un punto clave en el mismo sitio.
          const own = Object.values(objs).filter((ob: Any) => ob?.elementClass === 1 && ob.visProp?.visible !== false);
          const near = (x: number, y: number) => own.some((ob: Any) => Math.abs(ob.X() - x) * board.unitX < 8 && Math.abs(ob.Y() - y) * board.unitY < 8);
          for (const p of keyPoints(on.map(({ ob }) => ob.__f), lo, hi).filter((p) => !near(p.x, p.y)).slice(0, 30)) {
            const pt = board.create('point', [p.x, p.y], {
              name: `${KIND[p.kind]} (${fmt(p.x)}, ${fmt(p.y)})`, withLabel: false, fixed: true, size: 3, strokeWidth: 1.5,
              strokeColor: c.soft, fillColor: c.bg, highlightStrokeColor: c.fg, highlightFillColor: c.soft, showInfobox: false,
              label: { strokeColor: c.fg, fontSize: 13, display: 'internal', offset: [8, 10], cssClass: 'geo-tick', highlightCssClass: 'geo-tick' },
            });
            let pinned = false;
            pt.on('over', () => pt.setAttribute({ withLabel: true }));
            pt.on('out', () => { if (!pinned) pt.setAttribute({ withLabel: false }); });
            pt.on('down', () => { pinned = !pinned; pt.setAttribute({ withLabel: pinned }); });
            keys.push(pt);
          }
        }
        board.unsuspendUpdate();
      };
      refreshKeys();
      let keyTimer: ReturnType<typeof setTimeout> | null = null;
      const laterKeys = () => { if (keyTimer) clearTimeout(keyTimer); keyTimer = setTimeout(() => { if (alive) refreshKeys(); }, 160); };

      // Recorrer la curva con el ratón (como en Desmos): un punto sigue la función más cercana y dice (x, y).
      if (fns.length) {
        const trace = board.create('point', [0, 0], {
          visible: false, fixed: true, size: 4, strokeWidth: 2, withLabel: true, name: '', showInfobox: false, highlight: false,
          label: { fontSize: 13, display: 'internal', offset: [10, 12], cssClass: 'geo-tick', highlightCssClass: 'geo-tick' },
        });
        const hover = (e: PointerEvent) => {
          if (e.buttons) return; // arrastrando: es mover la vista o un punto
          const [x, y] = board.getUsrCoordsOfMouse(e);
          let best: { y: number; ob: Any; d: number } | null = null;
          for (const { id, ob } of fns) {
            if (live.off.has(id) || (Number.isFinite(ob.__x0) && (x < ob.__x0 || x > ob.__x1))) continue;
            const fy = ob.__f(x);
            const d = Math.abs(fy - y) * board.unitY;
            if (Number.isFinite(fy) && d < 14 && (!best || d < best.d)) best = { y: fy, ob, d };
          }
          if (!best) { if (trace.visProp.visible) { trace.setAttribute({ visible: false }); board.update(); } return; }
          const col = best.ob.visProp.strokecolor;
          trace.setAttribute({ visible: true, strokeColor: col, fillColor: c.bg, name: `(${fmt(x)}, ${fmt(best.y)})`, label: { strokeColor: col } });
          trace.setPosition(JXG.COORDS_BY_USER, [x, best.y]);
          board.update();
        };
        const leave = () => { if (trace.visProp.visible) { trace.setAttribute({ visible: false }); board.update(); } };
        node.addEventListener('pointermove', hover);
        node.addEventListener('pointerleave', leave);
      }
      const start = board.getBoundingBox() as Box;
      board.on('boundingbox', () => {
        laterKeys();
        const now = board.getBoundingBox() as Box;
        const w0 = start[2] - start[0];
        onView?.(now.some((v, i) => Math.abs(v - start[i]) > w0 * 0.01));
      });
      api?.({
        setPoint: (key, x, y) => { const ob = objs[key]; if (ob) { ob.setPosition(JXG.COORDS_BY_USER, [x, y]); board.update(); } },
        update: () => { board?.update(); laterKeys(); },
        show: (id, on) => { const ob = objs[id]; if (ob) { ob.setAttribute({ visible: on }); if (ob.label) ob.label.setAttribute({ visible: on }); } refreshKeys(); },
        zoom: (inward) => (inward ? board.zoomIn() : board.zoomOut()),
        fit: () => { board.setBoundingBox(start, false); onView?.(false); },
      });
    });
    draw();
    let w = el.current?.clientWidth ?? 0;
    const ro = new ResizeObserver(() => { const nw = el.current?.clientWidth ?? 0; if (Math.abs(nw - w) > 4) { w = nw; draw(); } });
    if (el.current) ro.observe(el.current);
    return () => { alive = false; ro.disconnect(); api?.(null); if (board && JXGref) JXGref.JSXGraph.freeBoard(board); };
  }, [box, step, g, version]);

  if (failed) return <p className="muted small">Dibujo con error: {failed}</p>;
  const ratio = box ? Math.min(1.1, Math.max(0.35, (box[1] - box[3]) / (box[2] - box[0]))) : 0.6;
  return <div ref={el} className={`geo-board${g.light ? ' claro' : ''}${big ? ' big' : ''}`} style={{ aspectRatio: `${1 / ratio}` }} />;
}

/** Barras de los deslizadores: al moverlas, todo lo que depende de ellos se redibuja al momento. */
function Sliders({ g, upto, live, onChange }: { g: Geometry; upto: number; live: Live; onChange: () => void }) {
  const [, force] = useState(0);
  const list = g.commands.filter((k) => k.fn === 'deslizador' && k.step < upto).map(sliderOf);
  if (!list.length) return null;
  return (
    <div className="geo-sliders">
      {list.map((s) => {
        const v = live.vals.get(s.id) ?? s.value;
        return (
          <label key={s.id} className="geo-slider">
            <span className="geo-slider-name">{s.label}</span>
            <input type="range" min={s.min} max={s.max} step={s.step} value={v} aria-label={`Deslizador ${s.label}`}
              onChange={(e) => { live.vals.set(s.id, Number(e.target.value)); force((n) => n + 1); onChange(); }} />
            <input className="geo-slider-num" type="number" step={s.step} min={s.min} max={s.max} value={Number.isFinite(v) ? Math.round(v * 1000) / 1000 : ''} aria-label={`Valor de ${s.label}`}
              onChange={(e) => { const n = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(n)) { live.vals.set(s.id, Math.min(s.max, Math.max(s.min, n))); force((k) => k + 1); onChange(); } }} />
          </label>
        );
      })}
    </div>
  );
}

/** Lista de funciones como la de Desmos: color, nombre y fórmula bonita. Tocar una la esconde o la vuelve a enseñar. */
function Legend({ g, upto, live, light, onToggle }: { g: Geometry; upto: number; live: Live; light: boolean; onToggle: (id: string, on: boolean) => void }) {
  const [, force] = useState(0);
  const el = useRef<HTMLDivElement>(null);
  const all = g.commands.filter((k) => k.fn === 'funcion');
  const fns = all.filter((k) => k.step < upto && !k.hidden);
  if (!fns.length) return null;
  const pal = colorsOf(el.current ?? document.body, light).pal;
  return (
    <div className="geo-legend" ref={el}>
      {fns.map((k) => {
        const i = all.indexOf(k);
        const on = !live.off.has(k.id);
        const name = k.label && /\(x\)$/.test(k.label) ? k.label : k.label ? `${k.label}(x)` : /^[a-z]$/i.test(k.id) ? `${k.id}(x)` : 'y';
        return (
          <button key={k.id} type="button" className={`geo-fn${on ? '' : ' off'}`} aria-pressed={on} title={on ? 'Esconder' : 'Enseñar'}
            onClick={() => { if (on) live.off.add(k.id); else live.off.delete(k.id); force((n) => n + 1); onToggle(k.id, !on); }}>
            <span className="geo-fn-dot" style={{ background: on ? k.color ?? pal[i % pal.length] : 'transparent', borderColor: k.color ?? pal[i % pal.length] }} />
            <span className="geo-fn-text">{name} = {prettyFormula(String((k.args[0] as { value: string }).value))}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Tablas de valores al estilo Desmos, unidas al dibujo: arrastra un punto y cambia la fila; escribe en una celda y se mueve el punto. */
function ValueTables({ g, upto, live, boards, onEdit }: { g: Geometry; upto: number; live: Live; boards: Map<string, BoardApi>; onEdit: () => void }) {
  const tabs = g.commands.filter((k) => k.fn === 'tabla' && k.step < upto && !k.hidden);
  const pts = g.commands.filter((k) => k.fn === 'punto' && k.coords && !k.fixed && k.step < upto && k.args.every((a) => a.kind === 'num'));
  if (!tabs.length && !pts.length) return null;
  const vars = new Set(g.commands.filter((k) => k.fn === 'deslizador').map((k) => k.id));
  /** Celda que se escribe: Enter o salir de la celda la aplica. */
  const Cell = ({ value, label, onSet }: { value: number; label: string; onSet: (v: number) => void }) => (
    <input className="geo-cell" inputMode="decimal" aria-label={label} defaultValue={fmt(value).replace(/\./g, '')} key={value.toFixed(4)}
      onBlur={(e) => { const v = Number(e.target.value.replace(/\s/g, '').replace(',', '.')); if (e.target.value.trim() !== '' && Number.isFinite(v)) onSet(v); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
  return (
    <div className="geo-tables">
      {pts.length > 0 && (
        <div className="geo-pts">
          {pts.map((k) => {
            const cur = live.moved.get(k.id) ?? [(k.args[0] as { value: number }).value, (k.args[1] as { value: number }).value];
            const set = (x: number, y: number) => { live.moved.set(k.id, [x, y]); boards.forEach((b) => b.setPoint(k.id, x, y)); onEdit(); };
            return (
              <span key={k.id} className="geo-pt"><b>{k.label ?? k.id}</b> (
                <Cell value={cur[0]} label={`x de ${k.id}`} onSet={(v) => set(v, cur[1])} />,
                <Cell value={cur[1]} label={`y de ${k.id}`} onSet={(v) => set(cur[0], v)} />)</span>
            );
          })}
        </div>
      )}
      {tabs.map((k) => {
        // Las tablas van en horizontal (x arriba, y debajo): ocupan 2 filas aunque tengan 30 puntos.
        if (k.args[0].kind === 'str') {
          const { xs, ys } = dataOf(k.args[0].value, (k.args[1] as { value: string }).value);
          const rows = xs.map((x, i) => live.moved.get(tablePointKey(k.id, i)) ?? [x, ys[i]]);
          const edit = (i: number, col: 0 | 1, v: number) => {
            const cur = live.moved.get(tablePointKey(k.id, i)) ?? [xs[i], ys[i]];
            const next: [number, number] = col === 0 ? [v, cur[1]] : [cur[0], v];
            live.moved.set(tablePointKey(k.id, i), next);
            boards.forEach((b) => b.setPoint(tablePointKey(k.id, i), next[0], next[1]));
            onEdit();
          };
          return (
            <div key={k.id} className="geo-table-wrap">
              <table className="geo-table h" aria-label={k.label ?? 'Tabla de valores'}>
                <tbody>
                  {([0, 1] as const).map((col) => (
                    <tr key={col}>
                      <th scope="row">{col ? 'y' : 'x'}</th>
                      {rows.map((r, i) => <td key={i}><Cell value={r[col]} label={`${col ? 'y' : 'x'}, punto ${i + 1}`} onSet={(v) => edit(i, col, v)} /></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        const fk = g.commands.find((c) => c.id === (k.args[0] as { name: string }).name);
        if (!fk) return null;
        const src = String((fk.args[0] as { value: string }).value);
        let f: (x: number) => number;
        try { const raw = compileFormula(src, vars); f = (x) => raw(x, (n) => live.vals.get(n) ?? NaN); } catch { return null; }
        const name = fk.label && /\(x\)$/.test(fk.label) ? fk.label : /^[a-z]$/i.test(fk.id) ? `${fk.id}(x)` : 'y';
        const xs = rowsOf(k);
        return (
          <div key={k.id} className="geo-table-wrap">
            <table className="geo-table h" aria-label={`Tabla de ${name}`}>
              <tbody>
                <tr><th scope="row">x</th>{xs.map((x) => <td key={x}>{fmt(x)}</td>)}</tr>
                <tr><th scope="row">{name}</th>{xs.map((x) => <td key={x}>{fmt(f(x))}</td>)}</tr>
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Un bloque ```geometria: la figura la dibuja la app con JSXGraph a partir de las órdenes
 * (study/geometry.ts). Con «---» hay pasos ◀ ▶. Como en GeoGebra: los puntos libres se arrastran y todo lo que
 * depende de ellos (cortes, mediatrices, tangentes, medidas) se recalcula; los deslizadores cambian las fórmulas;
 * la vista se mueve arrastrando el fondo y se acerca con + −. «Restaurar» vuelve a los datos de la hoja.
 * Si una orden está mal, se ve el texto y qué línea falla.
 */
export function GeometryFigure({ code }: { code: string }) {
  const parsed = useMemo(() => { try { return { g: parseGeometry(code) }; } catch (e) { return { error: (e as Error).message }; } }, [code]);
  const [step, setStep] = useState(1);
  const [zoom, setZoom] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [viewMoved, setViewMoved] = useState(false);
  const [version, setVersion] = useState(0);
  const [, setRev] = useState(0);
  const boards = useRef(new Map<string, BoardApi>()).current;
  const live = useMemo<Live>(() => {
    const vals = new Map<string, number>();
    if ('g' in parsed && parsed.g) for (const k of parsed.g.commands) if (k.fn === 'deslizador') vals.set(k.id, sliderOf(k).value);
    return { moved: new Map(), vals, off: new Set(), draggable: true, onMove: () => { setDirty(true); setRev((n) => n + 1); } };
  }, [parsed]);
  if (!('g' in parsed) || !parsed.g) {
    return (
      <figure className="diagram diagram-error">
        <pre className="esquema"><code>{code}</code></pre>
        <figcaption className="muted small">Dibujo con error. {parsed.error}</figcaption>
      </figure>
    );
  }
  const g = parsed.g;
  const shown = g.steps > 1 ? step : g.steps;
  const restore = () => {
    live.moved.clear();
    for (const k of g.commands) if (k.fn === 'deslizador') live.vals.set(k.id, sliderOf(k).value);
    setDirty(false); setViewMoved(false); setVersion((v) => v + 1); setRev((n) => n + 1);
  };
  const reg = (name: string) => (a: BoardApi | null) => { if (a) boards.set(name, a); else boards.delete(name); };
  const small = () => boards.get('small');
  const interactive = g.commands.some((k) => (k.fn === 'punto' && !k.fixed && k.args.every((a) => a.kind === 'num')) || k.fn === 'sobre' || (k.fn === 'tabla' && k.args[0].kind === 'str'));
  const hasSliders = g.commands.some((k) => k.fn === 'deslizador');
  return (
    <figure className="svg-figure geo-figure">
      <div className="figure-tools">
        {g.steps > 1 && (
          <span className="fig-steps">
            <button type="button" className="ghost small" aria-label="Paso anterior" disabled={step <= 1} onClick={() => setStep((s) => s - 1)}>◀</button>
            <span className="steps-n">Paso {step}/{g.steps}</span>
            <button type="button" className="ghost small" aria-label="Paso siguiente" disabled={step >= g.steps} onClick={() => setStep((s) => s + 1)}>▶</button>
          </span>
        )}
        <span className="fig-steps">
          <button type="button" className="ghost small icon-only" aria-label="Alejar" title="Alejar" onClick={() => small()?.zoom(false)}><Icon name="minus" size={14} /></button>
          <button type="button" className="ghost small icon-only" aria-label="Acercar" title="Acercar" onClick={() => small()?.zoom(true)}><Icon name="plus" size={14} /></button>
          {viewMoved && <button type="button" className="ghost small" aria-label="Encuadrar" title="Volver a la vista de la hoja" onClick={() => small()?.fit()}><Icon name="target" size={14} /> Encuadrar</button>}
        </span>
        {dirty && <button type="button" className="ghost small" aria-label="Restaurar" title="Restaurar los datos de la hoja" onClick={restore}><Icon name="undo" size={14} /> Restaurar</button>}
        <button type="button" className="ghost small" aria-label="Ampliar" onClick={() => setZoom(true)}><Icon name="eye" size={14} /> Ampliar</button>
      </div>
      <Sliders g={g} upto={shown} live={live} onChange={() => { setDirty(true); setRev((n) => n + 1); boards.forEach((b) => b.update()); }} />
      <GeoBoard g={g} step={shown} live={live} version={version} onView={setViewMoved} api={reg('small')} />
      <ValueTables g={g} upto={shown} live={live} boards={boards} onEdit={() => { setDirty(true); setRev((n) => n + 1); }} />
      <Legend g={g} upto={shown} live={live} light={g.light} onToggle={(id, on) => boards.forEach((b) => b.show(id, on))} />
      {(interactive || hasSliders) && (
        <figcaption className="muted small geo-hint">
          {interactive ? 'Arrastra los puntos: lo demás se recalcula.' : 'Mueve los deslizadores y mira qué cambia.'}
        </figcaption>
      )}
      {zoom && (
        <ZoomLayer still label="Dibujo ampliado" onClose={() => { setZoom(false); setVersion((v) => v + 1); }}>
          <div className="geo-zoom">
            <Sliders g={g} upto={shown} live={live} onChange={() => { setDirty(true); setRev((n) => n + 1); boards.forEach((b) => b.update()); }} />
            <GeoBoard g={g} step={shown} big live={live} version={version} api={reg('big')} />
          </div>
        </ZoomLayer>
      )}
    </figure>
  );
}
