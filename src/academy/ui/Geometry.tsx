import { useEffect, useMemo, useRef, useState } from 'react';
import { parseGeometry, type GeoArg, type GeoCommand, type Geometry } from '../study/geometry';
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
  return light ? { fg: '#1f2937', accent: '#7c3aed', soft: '#6b7280' } : { fg: '#e6e6ef', accent, soft: '#9a9ab0' };
}

/** Crea en el tablero las órdenes de los pasos 0…upto-1. Devuelve los objetos creados por nombre. */
function build(board: Any, g: Geometry, upto: number, c: ReturnType<typeof colorsOf>) {
  const o: Record<string, Any> = {};
  const val = (a: GeoArg) => (a.kind === 'ref' ? o[a.name] : a.value);
  for (const cmd of g.commands) {
    if (cmd.step >= upto) break;
    o[cmd.id] = make(board, cmd, cmd.args.map(val), c);
  }
  return o;
}

function make(board: Any, k: GeoCommand, a: Any[], c: ReturnType<typeof colorsOf>): Any {
  const stroke = k.color ?? c.fg;
  const base = {
    strokeColor: stroke, strokeWidth: k.width ?? 2, dash: k.dashed ? 2 : 0, visible: !k.hidden, highlight: false, fixed: true,
    name: k.label ?? '', withLabel: !!k.label, label: { strokeColor: k.color ?? c.fg, fontSize: 15, display: 'internal' },
  };
  const point = { ...base, strokeColor: k.color ?? c.accent, fillColor: k.color ?? c.accent, size: 3, strokeWidth: 1, label: { ...base.label, offset: [6, 8] } };
  const hide = { visible: false, withLabel: false, fixed: true };
  switch (k.fn) {
    case 'punto': return board.create('point', a, { ...point, fixed: false, highlight: true });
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
      const radius = board.create('line', [a[0].center, a[1]], hide);
      return board.create('perpendicular', [radius, a[1]], base);
    }
    case 'circunscrita': return board.create('circumcircle', a, { ...base, fillOpacity: 0, center: hide });
    case 'inscrita': return board.create('incircle', a, { ...base, fillOpacity: 0, center: hide });
    case 'texto': return board.create('text', a, { strokeColor: k.color ?? c.fg, fontSize: 15, display: 'internal', fixed: true, highlight: false });
    case 'funcion': return board.create('functiongraph', a, { ...base, strokeWidth: k.width ?? 2.5 });
  }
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
  for (const k of g.commands) if (k.fn === 'funcion' && k.args.length === 3) { add((k.args[1] as { value: number }).value, 0); add((k.args[2] as { value: number }).value, 0); }
  if (!xs.length) return [-5, 5, 5, -5];
  let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (g.axes) { x0 = Math.min(x0, 0); x1 = Math.max(x1, 0); y0 = Math.min(y0, 0); y1 = Math.max(y1, 0); }
  const w = Math.max(x1 - x0, 1);
  const h = Math.max(y1 - y0, 1);
  const m = 0.14 * Math.max(w, h);
  return [x0 - m, y1 + m, x1 + m, y0 - m];
}

/** El tablero: dibuja los pasos que tocan dentro de `el`. */
function GeoBoard({ g, step, big }: { g: Geometry; step: number; big?: boolean }) {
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
      try { setBox(boxOf(Object.values(build(b, g, g.steps, colorsOf(node, g.light))), g)); } catch (e) { setFailed((e as Error).message); }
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
      if (board) JXG.JSXGraph.freeBoard(board);
      node.innerHTML = '';
      const c = colorsOf(node, g.light);
      board = JXG.JSXGraph.initBoard(node.id, {
        boundingbox: box, keepaspectratio: true, axis: g.axes, grid: g.grid, showCopyright: false, showNavigation: false,
        pan: { enabled: false }, zoom: { enabled: false }, defaultAxes: { x: { strokeColor: c.soft, ticks: { strokeColor: c.soft, label: { strokeColor: c.soft, display: 'internal' } } }, y: { strokeColor: c.soft, ticks: { strokeColor: c.soft, label: { strokeColor: c.soft, display: 'internal' } } } },
      });
      try { build(board, g, step, c); } catch (e) { setFailed((e as Error).message); }
    });
    draw();
    let w = el.current?.clientWidth ?? 0;
    const ro = new ResizeObserver(() => { const nw = el.current?.clientWidth ?? 0; if (Math.abs(nw - w) > 4) { w = nw; draw(); } });
    if (el.current) ro.observe(el.current);
    return () => { alive = false; ro.disconnect(); if (board && JXGref) JXGref.JSXGraph.freeBoard(board); };
  }, [box, step, g]);

  if (failed) return <p className="muted small">Dibujo con error: {failed}</p>;
  const ratio = box ? Math.min(1.1, Math.max(0.35, (box[1] - box[3]) / (box[2] - box[0]))) : 0.6;
  return <div ref={el} className={`geo-board${g.light ? ' claro' : ''}${big ? ' big' : ''}`} style={{ aspectRatio: `${1 / ratio}` }} />;
}

/**
 * Un bloque ```geometria: la figura la dibuja la app con JSXGraph a partir de las órdenes
 * (study/geometry.ts). Con «---» hay pasos ◀ ▶; los puntos libres se pueden arrastrar.
 * Si una orden está mal, se ve el texto y qué línea falla.
 */
export function GeometryFigure({ code }: { code: string }) {
  const parsed = useMemo(() => { try { return { g: parseGeometry(code) }; } catch (e) { return { error: (e as Error).message }; } }, [code]);
  const [step, setStep] = useState(1);
  const [zoom, setZoom] = useState(false);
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
        <button type="button" className="ghost small" onClick={() => setZoom(true)}><Icon name="eye" size={14} /> Ampliar</button>
      </div>
      <GeoBoard g={g} step={shown} />
      {zoom && <ZoomLayer label="Dibujo ampliado" onClose={() => setZoom(false)}><GeoBoard g={g} step={shown} big /></ZoomLayer>}
    </figure>
  );
}
