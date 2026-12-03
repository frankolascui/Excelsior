import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sfx } from '../sfx';
import { askText } from './Dialog';
import { Icon, type IconName } from './Icon';

// Pizarra libre para escribir a mano, como un lienzo de Figma: no tiene bordes, se mueve y se amplía.
// Dedo, lápiz (con presión) o ratón. Lo escrito se guarda solo en este dispositivo (localStorage),
// una pizarra por hoja de apuntes o de ejercicios: no va a Supabase.

/** Coordenadas «del lienzo»: 1 = 1 px con el zoom al 100 %. */
interface Stroke { c: string; w: number; p: number[][] }
interface Label { x: number; y: number; t: string; c: string }
interface Board { strokes: Stroke[]; texts: Label[]; light: boolean; view?: View }
interface View { x: number; y: number; z: number }
type Tool = 'pen' | 'eraser' | 'hand' | 'text';

const INKS = [
  { id: 'tinta', label: 'Tiza' },
  { id: '#60a5fa', label: 'Azul' },
  { id: '#f87171', label: 'Rojo' },
  { id: '#4ade80', label: 'Verde' },
  { id: '#fbbf24', label: 'Amarillo' },
];
const WIDTHS = [{ w: 2, label: 'Fino' }, { w: 4, label: 'Medio' }, { w: 9, label: 'Grueso' }];
const TOOLS: { id: Tool; icon: IconName; label: string }[] = [
  { id: 'pen', icon: 'pen', label: 'Lápiz (P)' },
  { id: 'eraser', icon: 'eraser', label: 'Goma (E)' },
  { id: 'hand', icon: 'hand', label: 'Mover el lienzo (H o espacio)' },
  { id: 'text', icon: 'text', label: 'Texto (T)' },
];
const MAX_SAVE = 2_000_000; // caracteres: por encima no se guarda (el navegador tiene poco sitio)
const ZMIN = 0.2;
const ZMAX = 5;

/** Lee lo guardado. Acepta también el formato anterior (páginas con medidas relativas al ancho). */
function load(key: string): Board {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const s = JSON.parse(raw);
      if (Array.isArray(s.strokes)) return { strokes: s.strokes, texts: Array.isArray(s.texts) ? s.texts : [], light: !!s.light, view: s.view };
      if (Array.isArray(s.pages)) {
        const strokes: Stroke[] = [];
        (s.pages as Stroke[][]).forEach((pg, i) => pg.forEach((st) => strokes.push({ ...st, p: st.p.map(([x, y, pr]) => [x * 800, y * 800 + i * 1100, pr]) })));
        return { strokes, texts: [], light: !!s.light };
      }
    }
  } catch { /* sin almacenamiento o dato roto */ }
  return { strokes: [], texts: [], light: false };
}

const inkOf = (c: string, light: boolean) => (c === 'tinta' ? (light ? '#1f2937' : '#eef2ee') : c);

function paintStroke(ctx: CanvasRenderingContext2D, s: Stroke, light: boolean) {
  const pts = s.p;
  if (!pts.length) return;
  ctx.strokeStyle = ctx.fillStyle = inkOf(s.c, light);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0], pts[0][1], (s.w * (0.5 + pts[0][2])) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Curvas por los puntos medios: el trazo sale suave aunque el dedo vaya a saltos.
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = i > 1 ? [(pts[i - 2][0] + pts[i - 1][0]) / 2, (pts[i - 2][1] + pts[i - 1][1]) / 2] : [pts[0][0], pts[0][1]];
    const [x1, y1] = [(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2];
    ctx.lineWidth = s.w * (0.5 + pts[i][2]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(pts[i - 1][0], pts[i - 1][1], x1, y1);
    ctx.stroke();
  }
}

const FONT = "22px Caveat, 'Segoe Print', 'Comic Sans MS', cursive";
function paintText(ctx: CanvasRenderingContext2D, t: Label, light: boolean) {
  ctx.fillStyle = inkOf(t.c, light);
  ctx.font = FONT;
  ctx.textBaseline = 'top';
  t.t.split('\n').forEach((l, i) => ctx.fillText(l, t.x, t.y + i * 26));
}
function textBox(ctx: CanvasRenderingContext2D, t: Label) {
  ctx.font = FONT;
  const lines = t.t.split('\n');
  return { x: t.x, y: t.y, w: Math.max(...lines.map((l) => ctx.measureText(l).width), 10), h: lines.length * 26 };
}

/** Rectángulo que abarca todo lo escrito (para «Centrar»). */
function bounds(b: Board, ctx: CanvasRenderingContext2D | null) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const s of b.strokes) for (const [x, y] of s.p) { xs.push(x); ys.push(y); }
  for (const t of b.texts) { const r = ctx ? textBox(ctx, t) : { x: t.x, y: t.y, w: 100, h: 26 }; xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h); }
  if (!xs.length) return null;
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * La pizarra, en un panel a la derecha (pantalla completa en el móvil). `storageKey` separa cada hoja.
 * Mover: herramienta mano, espacio + arrastrar, rueda, o dos dedos. Ampliar: Ctrl + rueda, pellizco o los botones.
 */
export function WriteBoard({ storageKey, onClose, title }: { storageKey: string; onClose: () => void; title?: string }) {
  const [data, setData] = useState<Board>(() => load(storageKey));
  const [view, setView] = useState<View>(() => data.view ?? { x: 40, y: 40, z: 1 });
  const [tool, setTool] = useState<Tool>('pen');
  const [ink, setInk] = useState('tinta');
  const [width, setWidth] = useState(4);
  const [past, setPast] = useState<Board[]>([]);
  const [future, setFuture] = useState<Board[]>([]);
  const [tooBig, setTooBig] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>());
  const gesture = useRef<{ mode: 'pan' | 'pinch'; sx: number; sy: number; view: View; dist?: number } | null>(null);
  const penSeen = useRef(false);
  const space = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;

  // El resto de la página deja sitio al panel (en pantallas anchas).
  useEffect(() => {
    document.documentElement.classList.add('wb-open');
    return () => document.documentElement.classList.remove('wb-open');
  }, []);

  // Guardar en este dispositivo (un poco después de cada cambio).
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = JSON.stringify({ ...data, view });
        if (raw.length > MAX_SAVE) { setTooBig(true); return; }
        setTooBig(false);
        localStorage.setItem(storageKey, raw);
      } catch { /* sin almacenamiento: la pizarra sigue funcionando mientras esté abierta */ }
    }, 400);
    return () => clearTimeout(t);
  }, [data, view, storageKey]);

  const redraw = useCallback(() => {
    const cv = canvas.current;
    const box = wrap.current;
    if (!cv || !box) return;
    const W = box.clientWidth;
    const H = box.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // Cuadrícula de puntos, como en Figma: ayuda a ver que el lienzo se mueve.
    const v = viewRef.current;
    const gap = 32 * v.z;
    if (gap > 9) {
      ctx.fillStyle = data.light ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)';
      const ox = ((v.x % gap) + gap) % gap;
      const oy = ((v.y % gap) + gap) % gap;
      for (let x = ox; x < W; x += gap) for (let y = oy; y < H; y += gap) ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    ctx.setTransform(dpr * v.z, 0, 0, dpr * v.z, dpr * v.x, dpr * v.y);
    for (const s of data.strokes) paintStroke(ctx, s, data.light);
    for (const t of data.texts) paintText(ctx, t, data.light);
    if (live.current) paintStroke(ctx, live.current, data.light);
  }, [data]);

  useEffect(() => { redraw(); }, [redraw, view]);
  useEffect(() => {
    const ro = new ResizeObserver(redraw);
    if (wrap.current) ro.observe(wrap.current);
    // La letra a mano puede llegar después: se vuelve a pintar cuando está.
    document.fonts?.ready.then(redraw).catch(() => {});
    return () => ro.disconnect();
  }, [redraw]);

  const commit = (next: Board) => {
    setPast((p) => [...p.slice(-60), data]);
    setFuture([]);
    setData(next);
  };
  function undo() {
    if (!past.length) return;
    setFuture((f) => [data, ...f]);
    setData(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
  }
  function redo() {
    if (!future.length) return;
    setPast((p) => [...p, data]);
    setData(future[0]);
    setFuture((f) => f.slice(1));
  }

  const zoomAt = (sx: number, sy: number, z: number) => setView((v) => {
    const nz = Math.min(ZMAX, Math.max(ZMIN, z));
    return { z: nz, x: sx - ((sx - v.x) * nz) / v.z, y: sy - ((sy - v.y) * nz) / v.z };
  });
  const center = () => {
    const box = wrap.current;
    const b = bounds(data, canvas.current?.getContext('2d') ?? null);
    if (!box) return;
    if (!b) { setView({ x: 40, y: 40, z: 1 }); return; }
    const W = box.clientWidth;
    const H = box.clientHeight;
    const z = Math.min(2, Math.max(ZMIN, Math.min((W - 60) / Math.max(b.x1 - b.x0, 1), (H - 60) / Math.max(b.y1 - b.y0, 1))));
    setView({ z, x: (W - (b.x1 - b.x0) * z) / 2 - b.x0 * z, y: (H - (b.y1 - b.y0) * z) / 2 - b.y0 * z });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.('input, textarea, [contenteditable]');
      if (typing) return;
      if (e.key === 'Escape') onClose();
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (e.key === ' ') { space.current = true; if (wrap.current) wrap.current.dataset.space = '1'; e.preventDefault(); }
      else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'p') setTool('pen'); else if (k === 'e') setTool('eraser'); else if (k === 'h') setTool('hand'); else if (k === 't') setTool('text');
      }
    };
    const onUp = (e: KeyboardEvent) => { if (e.key === ' ') { space.current = false; if (wrap.current) delete wrap.current.dataset.space; } };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onUp); };
  });

  // La rueda mueve el lienzo; con Ctrl (o el pellizco del trackpad) amplía, como en Figma.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - r.left, e.clientY - r.top, viewRef.current.z * Math.exp(-e.deltaY * 0.01));
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /** De la pantalla al lienzo. */
  const toWorld = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    const v = viewRef.current;
    return [(e.clientX - r.left - v.x) / v.z, (e.clientY - r.top - v.y) / v.z];
  };
  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  /** Borra los trazos y textos que pasan cerca del punto. */
  function eraseAt(x: number, y: number) {
    const rad = 12 / viewRef.current.z;
    const ctx = canvas.current?.getContext('2d') ?? null;
    const strokes = data.strokes.filter((s) => !s.p.some((q) => Math.hypot(q[0] - x, q[1] - y) < rad + s.w / 2));
    const texts = data.texts.filter((t) => {
      const b = ctx ? textBox(ctx, t) : { x: t.x, y: t.y, w: 60, h: 26 };
      return !(x >= b.x - rad && x <= b.x + b.w + rad && y >= b.y - rad && y <= b.y + b.h + rad);
    });
    if (strokes.length !== data.strokes.length || texts.length !== data.texts.length) commit({ ...data, strokes, texts });
  }

  async function placeText(x: number, y: number) {
    const ctx = canvas.current?.getContext('2d') ?? null;
    const hit = data.texts.findIndex((t) => { const b = ctx ? textBox(ctx, t) : { x: t.x, y: t.y, w: 60, h: 26 }; return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; });
    const t = await askText({ title: hit >= 0 ? 'Cambiar texto' : 'Texto en la pizarra', label: 'Texto', initial: hit >= 0 ? data.texts[hit].t : '' });
    if (t === null) return;
    const texts = [...data.texts];
    if (hit >= 0) { if (t.trim()) texts[hit] = { ...texts[hit], t }; else texts.splice(hit, 1); }
    else if (t.trim()) texts.push({ x, y: y - 13, t: t.slice(0, 500), c: ink });
    commit({ ...data, texts });
    setTool('pen');
  }

  function down(e: React.PointerEvent) {
    if (e.pointerType === 'mouse' && e.button === 2) return;
    try { canvas.current?.setPointerCapture(e.pointerId); } catch { /* evento sintético */ }
    if (e.pointerType === 'pen') penSeen.current = true;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    const [sx, sy] = local(e);
    // Dos dedos: mover y ampliar. Se cancela el trazo que se estaba haciendo.
    if (pointers.current.size === 2) {
      live.current = null;
      const [a, b] = [...pointers.current.values()];
      gesture.current = { mode: 'pinch', sx: (a.x + b.x) / 2, sy: (a.y + b.y) / 2, view: viewRef.current, dist: Math.hypot(a.x - b.x, a.y - b.y) };
      redraw();
      return;
    }
    // Con lápiz, el dedo mueve el lienzo (así la mano apoyada no pinta).
    const panning = tool === 'hand' || space.current || e.button === 1 || (e.pointerType === 'touch' && penSeen.current);
    if (panning) { gesture.current = { mode: 'pan', sx: e.clientX, sy: e.clientY, view: viewRef.current }; return; }
    const [x, y] = toWorld(e);
    if (tool === 'text') { placeText(x, y); return; }
    if (tool === 'eraser' || e.buttons === 32) { eraseAt(x, y); return; }
    const pr = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    live.current = { c: ink, w: width, p: [[Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pr * 100) / 100]] };
    void sx; void sy;
    redraw();
  }
  function move(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    const g = gesture.current;
    if (g?.mode === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const r = canvas.current!.getBoundingClientRect();
      const nz = Math.min(ZMAX, Math.max(ZMIN, g.view.z * (Math.hypot(a.x - b.x, a.y - b.y) / (g.dist || 1))));
      const cx = g.sx - r.left;
      const cy = g.sy - r.top;
      setView({ z: nz, x: cx - ((cx - g.view.x) * nz) / g.view.z + (mx - g.sx), y: cy - ((cy - g.view.y) * nz) / g.view.z + (my - g.sy) });
      return;
    }
    if (g?.mode === 'pan') { setView({ ...g.view, x: g.view.x + e.clientX - g.sx, y: g.view.y + e.clientY - g.sy }); return; }
    if (!e.buttons) return;
    const [x, y] = toWorld(e);
    if (tool === 'eraser' || e.buttons === 32) { eraseAt(x, y); return; }
    const s = live.current;
    if (!s) return;
    const last = s.p[s.p.length - 1];
    if (Math.hypot(x - last[0], y - last[1]) < 1.2 / viewRef.current.z) return;
    const pr = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    s.p.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pr * 100) / 100]);
    redraw();
  }
  function up(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2 && gesture.current?.mode === 'pinch') gesture.current = null;
    if (!pointers.current.size) gesture.current = null;
    const s = live.current;
    live.current = null;
    if (s) commit({ ...data, strokes: [...data.strokes, s] });
  }

  const empty = !data.strokes.length && !data.texts.length;
  const panel = (
    <div className={`write-board${data.light ? ' claro' : ''}`} role="dialog" aria-label="Pizarra para escribir">
      <div className="wb-tools">
        {title && <span className="wb-title">{title}</span>}
        <div className="wb-group" role="radiogroup" aria-label="Herramienta">
          {TOOLS.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={tool === t.id} aria-label={t.label} title={t.label}
              className="wb-btn" onClick={() => { setTool(t.id); sfx.tick(); }}><Icon name={t.icon} size={16} /></button>
          ))}
        </div>
        <div className="wb-group" role="radiogroup" aria-label="Color">
          {INKS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={ink === k.id} aria-label={k.label} title={k.label}
              className="wb-ink" style={{ '--ink': inkOf(k.id, data.light) } as React.CSSProperties}
              onClick={() => { setInk(k.id); if (tool === 'eraser' || tool === 'hand') setTool('pen'); sfx.tick(); }} />
          ))}
        </div>
        <div className="wb-group" role="radiogroup" aria-label="Grosor">
          {WIDTHS.map((x) => (
            <button key={x.w} type="button" role="radio" aria-checked={width === x.w} aria-label={x.label} title={x.label}
              className="wb-width" onClick={() => { setWidth(x.w); if (tool !== 'pen') setTool('pen'); sfx.tick(); }}>
              <span style={{ width: Math.min(x.w + 3, 12), height: Math.min(x.w + 3, 12) }} />
            </button>
          ))}
        </div>
        <div className="wb-group">
          <button type="button" className="wb-btn" onClick={undo} disabled={!past.length} aria-label="Deshacer" title="Deshacer (Ctrl+Z)"><Icon name="undo" size={16} /></button>
          <button type="button" className="wb-btn" onClick={redo} disabled={!future.length} aria-label="Rehacer" title="Rehacer (Ctrl+Y)"><Icon name="redo" size={16} /></button>
        </div>
        <div className="wb-group wb-zoom">
          <button type="button" className="wb-btn" aria-label="Alejar" title="Alejar" onClick={() => { const r = wrap.current!; zoomAt(r.clientWidth / 2, r.clientHeight / 2, view.z / 1.25); }}>−</button>
          <button type="button" className="wb-btn wb-pct" title="Centrar lo escrito" aria-label="Centrar lo escrito" onClick={center}>{Math.round(view.z * 100)} %</button>
          <button type="button" className="wb-btn" aria-label="Acercar" title="Acercar" onClick={() => { const r = wrap.current!; zoomAt(r.clientWidth / 2, r.clientHeight / 2, view.z * 1.25); }}>+</button>
        </div>
        <span className="wb-end">
          <button type="button" className="wb-btn wb-text-btn" onClick={() => { setData((d) => ({ ...d, light: !d.light })); sfx.tick(); }}>{data.light ? 'Oscuro' : 'Claro'}</button>
          <button type="button" className="wb-btn" disabled={empty} aria-label="Borrar todo" title="Borrar todo" onClick={() => { commit({ ...data, strokes: [], texts: [] }); sfx.remove(); }}><Icon name="trash" size={16} /></button>
          <button type="button" className="wb-btn wb-close" aria-label="Cerrar pizarra" title="Cerrar (Esc)" onClick={onClose}><Icon name="close" size={16} /></button>
        </span>
      </div>
      <div ref={wrap} className={`wb-paper tool-${tool}`}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        {empty && <p className="wb-empty muted small">Escribe con el dedo, el lápiz o el ratón. Mueve el lienzo con dos dedos, la mano o la rueda; amplía con pellizco o Ctrl + rueda.</p>}
      </div>
      {tooBig && <p className="muted small wb-note">La pizarra está muy llena y ya no se guarda en este dispositivo. Borra algo.</p>}
    </div>
  );
  return createPortal(<div className="acad wb-host">{panel}</div>, document.body);
}
