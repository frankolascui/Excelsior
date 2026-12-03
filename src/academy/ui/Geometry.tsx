import { useEffect, useMemo, useRef, useState } from 'react';
import { compileFormula, parseGeometry, sliderOf, type GeoArg, type GeoCommand, type Geometry } from '../study/geometry';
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

/** Puntos que el alumno ha arrastrado: nombre → [x, y]. Se conservan al cambiar de paso o de tamaño. */
export type Moved = Map<string, [number, number]>;
/** Estado vivo de una figura, compartido por el dibujo pequeño y el ampliado. */
interface Live {
  moved: Moved;
  /** Valor actual de cada deslizador. */
  vals: Map<string, number>;
  draggable: boolean;
  onMove?: () => void;
}

const fmt = (n: number) => (Number.isFinite(n) ? n.toLocaleString('es-ES', { maximumFractionDigits: 2 }) : '—');
/** Pendiente de f en x (derivada numérica centrada). */
const slope = (f: (x: number) => number, x: number) => { const h = 1e-4; return (f(x + h) - f(x - h)) / (2 * h); };

/** Crea en el tablero las órdenes de los pasos 0…upto-1. Devuelve los objetos creados por nombre. */
function build(board: Any, g: Geometry, upto: number, c: ReturnType<typeof colorsOf>, live: Live) {
  const o: Record<string, Any> = {};
  const sliders = new Set(g.commands.filter((k) => k.fn === 'deslizador').map((k) => k.id));
  const get = (name: string) => live.vals.get(name) ?? NaN;
  const val = (a: GeoArg) => (a.kind === 'ref' ? (sliders.has(a.name) ? () => get(a.name) : o[a.name]) : a.value);
  for (const cmd of g.commands) {
    if (cmd.step >= upto) break;
    if (cmd.fn === 'deslizador') continue; // se mueve con la barra de encima del dibujo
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

/** Medidas que se recalculan solas al mover los puntos (estilo GeoGebra). */
function measure(board: Any, k: GeoCommand, ob: Any, c: ReturnType<typeof colorsOf>) {
  const color = k.color ?? c.fg;
  const t = (x: () => number, y: () => number, text: () => string, anchorX = 'middle') =>
    board.create('text', [x, y, text], { strokeColor: color, fontSize: 14, display: 'internal', fixed: true, highlight: false, anchorX, anchorY: 'bottom', cssClass: 'geo-measure' });
  const name = k.label ?? (/^[A-Za-z]/.test(k.id) && !k.id.startsWith('_') ? k.id : '');
  const unit = () => { const [x0, , x1] = board.getBoundingBox(); return (x1 - x0) / 40; };
  if (k.coords && ob.elementClass === 1) {
    t(() => ob.X() + unit() * 0.8, () => ob.Y() - unit() * 1.8, () => `(${fmt(ob.X())}, ${fmt(ob.Y())})`, 'left');
  }
  if (!k.measure) return;
  if (k.fn === 'segmento' || k.fn === 'vector') {
    const [p, q] = [ob.point1, ob.point2];
    t(() => p.X() + (q.X() - p.X()) * 0.3, () => p.Y() + (q.Y() - p.Y()) * 0.3 + unit() * 0.6, () => `${p.name && q.name ? p.name + q.name : name} = ${fmt(Math.hypot(q.X() - p.X(), q.Y() - p.Y()))}`);
  } else if (k.fn === 'circulo' || k.fn === 'circunscrita' || k.fn === 'inscrita') {
    t(() => ob.center.X(), () => ob.center.Y() + ob.Radius() + unit() * 0.4, () => `r = ${fmt(ob.Radius())}`);
  } else if (k.fn === 'angulo') {
    const v = ob.point2 ?? ob.center;
    t(() => v.X(), () => v.Y() + unit() * 2.5, () => `${fmt((ob.Value() * 180) / Math.PI)}°`);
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
interface BoardApi { update: () => void; zoom: (inward: boolean) => void; fit: () => void }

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
      const axis = (horizontal: boolean) => ({
        strokeColor: c.soft, strokeOpacity: 0.8, highlight: false, lastArrow: { size: 6 },
        ticks: {
          strokeColor: c.soft, strokeOpacity: 0.6, majorHeight: 8, minorTicks: 0, insertTicks: true, minTicksDistance: 40,
          label: { strokeColor: c.soft, display: 'internal', fontSize: 12, offset: horizontal ? [-4, -12] : [8, 0], anchorX: horizontal ? 'middle' : 'left', anchorY: 'middle' },
        },
      });
      board = JXG.JSXGraph.initBoard(node.id, {
        boundingbox: view ?? box, keepaspectratio: true, axis: g.axes, showCopyright: false, showNavigation: false,
        // Mover la vista arrastrando el fondo; acercar con la rueda + Mayús, con dos dedos o con los botones.
        pan: { enabled: true, needShift: false, needTwoFingers: true },
        zoom: { enabled: true, wheel: true, needShift: true, pinch: true, min: 0.05, max: 40 },
        defaultAxes: { x: axis(true), y: axis(false) },
      });
      // Cuadrícula de cuadros (iguales en x e y), muy suave, para que no compita con el dibujo.
      if (g.grid) board.create('grid', [], { forceSquare: 'min', majorStep: 'auto', minorElements: 0, strokeColor: c.soft, strokeOpacity: g.light ? 0.22 : 0.16, strokeWidth: 1, highlight: false });
      try { build(board, g, step, c, { ...live, draggable: true }); } catch (e) { setFailed((e as Error).message); }
      const start = board.getBoundingBox() as Box;
      board.on('boundingbox', () => {
        const now = board.getBoundingBox() as Box;
        const w0 = start[2] - start[0];
        onView?.(now.some((v, i) => Math.abs(v - start[i]) > w0 * 0.01));
      });
      api?.({
        update: () => board?.update(),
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
            <output className="geo-slider-val">{fmt(v)}</output>
          </label>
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
  const boards = useRef(new Map<string, BoardApi>()).current;
  const live = useMemo<Live>(() => {
    const vals = new Map<string, number>();
    if ('g' in parsed && parsed.g) for (const k of parsed.g.commands) if (k.fn === 'deslizador') vals.set(k.id, sliderOf(k).value);
    return { moved: new Map(), vals, draggable: true, onMove: () => setDirty(true) };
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
    setDirty(false); setViewMoved(false); setVersion((v) => v + 1);
  };
  const reg = (name: string) => (a: BoardApi | null) => { if (a) boards.set(name, a); else boards.delete(name); };
  const small = () => boards.get('small');
  const interactive = g.commands.some((k) => (k.fn === 'punto' && !k.fixed && k.args.every((a) => a.kind === 'num')) || k.fn === 'sobre');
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
          {viewMoved && <button type="button" className="ghost small icon-only" aria-label="Encuadrar" title="Encuadrar" onClick={() => small()?.fit()}><Icon name="target" size={14} /></button>}
          {dirty && <button type="button" className="ghost small icon-only" aria-label="Restaurar" title="Restaurar los datos de la hoja" onClick={restore}><Icon name="undo" size={14} /></button>}
          <button type="button" className="ghost small icon-only" aria-label="Ampliar" title="Ampliar" onClick={() => setZoom(true)}><Icon name="eye" size={14} /></button>
        </span>
      </div>
      <Sliders g={g} upto={shown} live={live} onChange={() => { setDirty(true); boards.forEach((b) => b.update()); }} />
      <GeoBoard g={g} step={shown} live={live} version={version} onView={setViewMoved} api={reg('small')} />
      {(interactive || hasSliders) && (
        <figcaption className="muted small geo-hint">
          {interactive ? 'Arrastra los puntos: lo demás se recalcula.' : 'Mueve los deslizadores y mira qué cambia.'}
        </figcaption>
      )}
      {zoom && (
        <ZoomLayer still label="Dibujo ampliado" onClose={() => { setZoom(false); setVersion((v) => v + 1); }}>
          <div className="geo-zoom">
            <Sliders g={g} upto={shown} live={live} onChange={() => { setDirty(true); boards.forEach((b) => b.update()); }} />
            <GeoBoard g={g} step={shown} big live={live} version={version} api={reg('big')} />
          </div>
        </ZoomLayer>
      )}
    </figure>
  );
}
