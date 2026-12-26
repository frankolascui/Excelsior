import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMode } from '../../mode';
import { sfx } from '../sfx';
import { askText } from './Dialog';
import { Icon, type IconName } from './Icon';

// Pizarra libre para escribir a mano, como un lienzo de Figma: no tiene bordes, se mueve y se amplía.
// Dedo, lápiz (con presión) o ratón. Una pizarra por hoja de apuntes o de ejercicios.
// Se guarda en este dispositivo y, con cuenta, en la nube (boardSync.ts): se ve en todos tus dispositivos.
import { getUserId } from '../../cloud';
import { readLocal, saveLocal, syncBoard, syncPendingBoards, type BoardStatus } from '../boardSync';
import { useBackClose } from '../../back';
import {
  emptyBoard, hitShape, hitStroke, isEmpty, moveItem, rebase, removeItem, sameDrawing, shapeBox, strokeBox, round, drawing,
  type BoardData as Board, type Box, type ItemRef, type Label, type Shape, type ShapeKind, type Stroke, type View,
} from '../study/board';

type Tool = 'select' | 'pen' | 'eraser' | 'hand' | 'text' | ShapeKind;

const INKS = [
  { id: 'tinta', label: 'Tiza' },
  { id: '#60a5fa', label: 'Azul' },
  { id: '#f87171', label: 'Rojo' },
  { id: '#4ade80', label: 'Verde' },
  { id: '#fbbf24', label: 'Amarillo' },
];
const WIDTHS = [{ w: 2, label: 'Fino' }, { w: 4, label: 'Medio' }, { w: 9, label: 'Grueso' }];
const TOOLS: { id: Tool; icon: IconName; label: string; key: string }[] = [
  { id: 'select', icon: 'cursor', label: 'Seleccionar y mover (V)', key: 'v' },
  { id: 'pen', icon: 'pen', label: 'Lápiz (P)', key: 'p' },
  { id: 'eraser', icon: 'eraser', label: 'Goma (E)', key: 'e' },
  { id: 'hand', icon: 'hand', label: 'Mover el lienzo (H o espacio)', key: 'h' },
  { id: 'text', icon: 'text', label: 'Texto (T)', key: 't' },
];
const SHAPES: { id: ShapeKind; icon: IconName; label: string; key: string }[] = [
  { id: 'line', icon: 'line', label: 'Línea (L)', key: 'l' },
  { id: 'arrow', icon: 'arrow', label: 'Flecha (A)', key: 'a' },
  { id: 'rect', icon: 'square', label: 'Rectángulo (R)', key: 'r' },
  { id: 'ellipse', icon: 'circle', label: 'Círculo o elipse (O)', key: 'o' },
];
const isShape = (t: Tool): t is ShapeKind => t === 'line' || t === 'arrow' || t === 'rect' || t === 'ellipse';
const ZMIN = 0.2;
const ZMAX = 5;
const STATUS: Record<BoardStatus, string> = {
  local: 'Solo en este dispositivo',
  saving: 'Guardando…',
  saved: 'En la nube',
  offline: 'Sin conexión: se subirá luego',
  missing: 'Solo en este dispositivo',
  big: 'Muy llena: no se guarda',
};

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

function paintShape(ctx: CanvasRenderingContext2D, f: Shape, light: boolean) {
  ctx.strokeStyle = inkOf(f.c, light);
  ctx.lineWidth = f.w;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (f.k === 'line' || f.k === 'arrow') {
    ctx.moveTo(f.a[0], f.a[1]);
    ctx.lineTo(f.b[0], f.b[1]);
    if (f.k === 'arrow') {
      const ang = Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]);
      const head = Math.max(10, f.w * 3.5);
      for (const d of [-0.45, 0.45]) {
        ctx.moveTo(f.b[0], f.b[1]);
        ctx.lineTo(f.b[0] - head * Math.cos(ang + d), f.b[1] - head * Math.sin(ang + d));
      }
    }
  } else {
    const b = shapeBox(f);
    if (f.k === 'rect') ctx.rect(b.x, b.y, b.w, b.h);
    else ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w / 2, 0.5), Math.max(b.h / 2, 0.5), 0, 0, Math.PI * 2);
  }
  ctx.stroke();
}

function itemBox(b: Board, ref: ItemRef, ctx: CanvasRenderingContext2D | null): Box | null {
  if (ref.kind === 'strokes') { const s = b.strokes[ref.i]; return s ? strokeBox(s) : null; }
  if (ref.kind === 'texts') { const t = b.texts[ref.i]; return t ? (ctx ? textBox(ctx, t) : { x: t.x, y: t.y, w: 100, h: 26 }) : null; }
  const f = b.shapes[ref.i];
  return f ? shapeBox(f) : null;
}

/** Rectángulo que abarca todo lo escrito (para «Centrar» y para la imagen PNG). */
function bounds(b: Board, ctx: CanvasRenderingContext2D | null) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const s of b.strokes) for (const [x, y] of s.p) { xs.push(x - s.w, x + s.w); ys.push(y - s.w, y + s.w); }
  for (const t of b.texts) { const r = ctx ? textBox(ctx, t) : { x: t.x, y: t.y, w: 100, h: 26 }; xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h); }
  for (const f of b.shapes) { const r = shapeBox(f); xs.push(r.x - f.w, r.x + r.w + f.w); ys.push(r.y - f.w, r.y + r.h + f.w); }
  if (!xs.length) return null;
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * La pizarra, en un panel a la derecha (pantalla completa en el móvil). `storageKey` separa cada hoja.
 * Mover: herramienta mano, espacio + arrastrar, rueda, o dos dedos. Ampliar: Ctrl + rueda, pellizco o los botones.
 */
export function WriteBoard({ storageKey, onClose, title }: { storageKey: string; onClose: () => void; title?: string }) {
  useBackClose(true, onClose);
  // Una copia de otra cuenta en este navegador no se enseña ni se sube.
  const [first] = useState(() => { const b = readLocal(storageKey); const uid = getUserId(); return b.uid && uid && b.uid !== uid ? { ...emptyBoard(), view: b.view } : b; });
  const [data, setData] = useState<Board>(() => drawing(first));
  const [view, setView] = useState<View>(() => first.view ?? { x: 40, y: 40, z: 1 });
  const [status, setStatus] = useState<BoardStatus>('local');
  const [sel, setSel] = useState<ItemRef | null>(null);
  const [tool, setTool] = useState<Tool>('pen');
  const [ink, setInk] = useState('tinta');
  const [width, setWidth] = useState(4);
  const [past, setPast] = useState<Board[]>([]);
  const [future, setFuture] = useState<Board[]>([]);
  const [tooBig, setTooBig] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);
  const liveShape = useRef<Shape | null>(null);
  const drag = useRef<{ ref: ItemRef; x: number; y: number; base: Board; moved: boolean } | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>());
  const gesture = useRef<{ mode: 'pan' | 'pinch'; sx: number; sy: number; view: View; dist?: number } | null>(null);
  const penSeen = useRef(false);
  const space = useRef(false);
  const light = useMode() === 'light'; // la pizarra sigue el modo de la app (Ajustes → Apariencia)
  const viewRef = useRef(view);
  viewRef.current = view;

  // El resto de la página deja sitio al panel (en pantallas anchas).
  useEffect(() => {
    document.documentElement.classList.add('wb-open');
    return () => document.documentElement.classList.remove('wb-open');
  }, []);

  // Nube: se trae al abrir y al volver a la app; se sube un poco después de cada cambio y al cerrar.
  const sync = useCallback(async () => {
    const base = dataRef.current;
    if (!saveLocal(storageKey, base, viewRef.current)) { setTooBig(true); return; }
    setStatus((s) => (s === 'saved' || s === 'offline' ? 'saving' : s));
    const r = await syncBoard(storageKey);
    setStatus(r.status);
    const cur = dataRef.current;
    const next = rebase(base, cur, r.board);
    // Si se está arrastrando algo, el arrastre sigue sobre la copia nueva.
    const d = drag.current;
    if (d) d.base = rebase(base, d.base, r.board);
    if (!sameDrawing(next, cur)) {
      // Llegó algo de otro dispositivo: el historial de deshacer ya no vale.
      setData(next);
      setPast([]);
      setFuture([]);
      if (!d) setSel(null);
    }
    // Sin conexión: se reintenta en un rato.
    clearTimeout(retryTimer.current);
    if (r.status === 'offline' && alive.current) retryTimer.current = setTimeout(() => { void syncRef.current(); }, 30_000);
  }, [storageKey]);
  const syncRef = useRef(sync);
  syncRef.current = sync;
  const pushTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const alive = useRef(true);
  useEffect(() => {
    void sync();
    void syncPendingBoards(); // las demás pizarras de este dispositivo que aún no están en la nube
    const onVisible = () => { if (document.visibilityState === 'visible') void sync(); else { clearTimeout(pushTimer.current); void sync(); } };
    const onOnline = () => { void sync(); };
    alive.current = true;
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      alive.current = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      clearTimeout(pushTimer.current);
      clearTimeout(retryTimer.current);
      void sync(); // al cerrar: guarda y sube lo último
    };
  }, [sync]);

  // Guardar en este dispositivo (un poco después de cada cambio) y subir a la nube después.
  useEffect(() => {
    const t = setTimeout(() => {
      const before = readLocal(storageKey);
      const ok = saveLocal(storageKey, data, view);
      setTooBig(!ok);
      if (ok && !sameDrawing(before, data)) {
        clearTimeout(pushTimer.current);
        pushTimer.current = setTimeout(() => { void sync(); }, 2500);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [data, view, storageKey, sync]);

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
      ctx.fillStyle = light ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)';
      const ox = ((v.x % gap) + gap) % gap;
      const oy = ((v.y % gap) + gap) % gap;
      for (let x = ox; x < W; x += gap) for (let y = oy; y < H; y += gap) ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    ctx.setTransform(dpr * v.z, 0, 0, dpr * v.z, dpr * v.x, dpr * v.y);
    for (const s of data.strokes) paintStroke(ctx, s, light);
    for (const f of data.shapes) paintShape(ctx, f, light);
    for (const t of data.texts) paintText(ctx, t, light);
    if (live.current) paintStroke(ctx, live.current, light);
    if (liveShape.current) paintShape(ctx, liveShape.current, light);
    const hb = sel && itemBox(data, sel, ctx);
    if (hb) {
      ctx.save();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 1.5 / v.z;
      ctx.setLineDash([6 / v.z, 4 / v.z]);
      const pad = 6 / v.z;
      ctx.strokeRect(hb.x - pad, hb.y - pad, hb.w + pad * 2, hb.h + pad * 2);
      ctx.restore();
    }
  }, [data, light, sel]);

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
    setSel(null);
    setFuture((f) => [data, ...f]);
    setData(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
  }
  function redo() {
    if (!future.length) return;
    setSel(null);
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
      if (e.key === 'Escape') { if (sel) setSel(null); else onClose(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); removeSelected(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      else if (e.key === ' ') { space.current = true; if (wrap.current) wrap.current.dataset.space = '1'; e.preventDefault(); }
      else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        const hit = [...TOOLS, ...SHAPES].find((x) => x.key === k);
        if (hit) { setTool(hit.id); if (hit.id !== 'select') setSel(null); }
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
    const strokes = data.strokes.filter((s) => !hitStroke(s, x, y, rad));
    const shapes = data.shapes.filter((f) => !hitShape(f, x, y, rad));
    const texts = data.texts.filter((t) => {
      const b = ctx ? textBox(ctx, t) : { x: t.x, y: t.y, w: 60, h: 26 };
      return !(x >= b.x - rad && x <= b.x + b.w + rad && y >= b.y - rad && y <= b.y + b.h + rad);
    });
    if (strokes.length !== data.strokes.length || texts.length !== data.texts.length || shapes.length !== data.shapes.length) commit({ ...data, strokes, texts, shapes });
  }

  /** Lo que hay bajo el punto (lo de encima primero). */
  function itemAt(x: number, y: number): ItemRef | null {
    const rad = 8 / viewRef.current.z;
    const ctx = canvas.current?.getContext('2d') ?? null;
    for (let i = data.texts.length - 1; i >= 0; i--) {
      const b = ctx ? textBox(ctx, data.texts[i]) : { x: data.texts[i].x, y: data.texts[i].y, w: 60, h: 26 };
      if (x >= b.x - rad && x <= b.x + b.w + rad && y >= b.y - rad && y <= b.y + b.h + rad) return { kind: 'texts', i };
    }
    for (let i = data.shapes.length - 1; i >= 0; i--) if (hitShape(data.shapes[i], x, y, rad)) return { kind: 'shapes', i };
    for (let i = data.strokes.length - 1; i >= 0; i--) if (hitStroke(data.strokes[i], x, y, rad)) return { kind: 'strokes', i };
    return null;
  }
  function removeSelected() {
    if (!sel) return;
    commit(removeItem(data, sel));
    setSel(null);
    sfx.remove();
  }

  /** Descarga lo dibujado como imagen PNG (con el fondo de la pizarra). */
  function exportPng() {
    const ctx0 = canvas.current?.getContext('2d') ?? null;
    const b = bounds(data, ctx0);
    if (!b) return;
    const pad = 32;
    const scale = Math.min(2, 8000 / Math.max(b.x1 - b.x0 + pad * 2, b.y1 - b.y0 + pad * 2));
    const cv = document.createElement('canvas');
    cv.width = Math.ceil((b.x1 - b.x0 + pad * 2) * scale);
    cv.height = Math.ceil((b.y1 - b.y0 + pad * 2) * scale);
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = light ? '#fbfaf5' : '#141a17';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(scale, 0, 0, scale, (pad - b.x0) * scale, (pad - b.y0) * scale);
    for (const s of data.strokes) paintStroke(ctx, s, light);
    for (const f of data.shapes) paintShape(ctx, f, light);
    for (const t of data.texts) paintText(ctx, t, light);
    cv.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(title || 'pizarra').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'pizarra'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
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
    if (tool === 'select') {
      const hit = itemAt(x, y);
      setSel(hit);
      drag.current = hit ? { ref: hit, x, y, base: data, moved: false } : null;
      return;
    }
    if (isShape(tool)) {
      liveShape.current = { k: tool, a: [round(x), round(y)], b: [round(x), round(y)], c: ink, w: width };
      redraw();
      return;
    }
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
    const d = drag.current;
    if (d) {
      d.moved = true;
      setData(moveItem(d.base, d.ref, x - d.x, y - d.y));
      return;
    }
    const f = liveShape.current;
    if (f) {
      f.b = [round(x), round(y)];
      // Mayúsculas: cuadrado, círculo o línea recta a 45°.
      if (e.shiftKey) {
        const dx = x - f.a[0];
        const dy = y - f.a[1];
        if (f.k === 'rect' || f.k === 'ellipse') { const m = Math.max(Math.abs(dx), Math.abs(dy)); f.b = [round(f.a[0] + Math.sign(dx || 1) * m), round(f.a[1] + Math.sign(dy || 1) * m)]; }
        else { const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); const r = Math.hypot(dx, dy); f.b = [round(f.a[0] + r * Math.cos(ang)), round(f.a[1] + r * Math.sin(ang))]; }
      }
      redraw();
      return;
    }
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
    const d = drag.current;
    drag.current = null;
    if (d?.moved) { setPast((p) => [...p.slice(-60), d.base]); setFuture([]); }
    const f = liveShape.current;
    liveShape.current = null;
    if (f) {
      if (Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) > 3 / viewRef.current.z) commit({ ...data, shapes: [...data.shapes, f] });
      else redraw();
    }
    const s = live.current;
    live.current = null;
    if (s) commit({ ...data, strokes: [...data.strokes, s] });
  }

  const empty = isEmpty(data);
  const panel = (
    <div className={`write-board${light ? ' claro' : ''}`} role="dialog" aria-label="Pizarra para escribir">
      <div className="wb-tools">
        <span className="wb-title">{title && <span className="wb-name">{title}</span>}<span className={`wb-status st-${status}`}>{STATUS[tooBig ? 'big' : status]}</span></span>
        <div className="wb-group" role="radiogroup" aria-label="Herramienta">
          {TOOLS.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={tool === t.id} aria-label={t.label} title={t.label}
              className="wb-btn" onClick={() => { setTool(t.id); if (t.id !== 'select') setSel(null); sfx.tick(); }}><Icon name={t.icon} size={16} /></button>
          ))}
        </div>
        <div className="wb-group" role="radiogroup" aria-label="Formas">
          {SHAPES.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={tool === t.id} aria-label={t.label} title={`${t.label} · Mayús: recta`}
              className="wb-btn" onClick={() => { setTool(t.id); setSel(null); sfx.tick(); }}><Icon name={t.icon} size={16} /></button>
          ))}
        </div>
        <div className="wb-group" role="radiogroup" aria-label="Color">
          {INKS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={ink === k.id} aria-label={k.label} title={k.label}
              className="wb-ink" style={{ '--ink': inkOf(k.id, light) } as React.CSSProperties}
              onClick={() => {
                setInk(k.id);
                if (sel?.kind === 'shapes' || sel?.kind === 'strokes' || sel?.kind === 'texts') commit({ ...data, [sel.kind]: (data[sel.kind] as { c: string }[]).map((x, i) => (i === sel.i ? { ...x, c: k.id } : x)) } as Board);
                else if (tool === 'eraser' || tool === 'hand' || tool === 'select') setTool('pen');
                sfx.tick();
              }} />
          ))}
        </div>
        <div className="wb-group" role="radiogroup" aria-label="Grosor">
          {WIDTHS.map((x) => (
            <button key={x.w} type="button" role="radio" aria-checked={width === x.w} aria-label={x.label} title={x.label}
              className="wb-width" onClick={() => { setWidth(x.w); if (tool !== 'pen' && !isShape(tool)) setTool('pen'); sfx.tick(); }}>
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
          {sel && <button type="button" className="wb-btn" aria-label="Borrar lo seleccionado" title="Borrar lo seleccionado (Supr)" onClick={removeSelected}><Icon name="eraser" size={16} /></button>}
          <button type="button" className="wb-btn" disabled={empty} aria-label="Descargar imagen PNG" title="Descargar imagen PNG" onClick={exportPng}><Icon name="download" size={16} /></button>
          <button type="button" className="wb-btn" disabled={empty} aria-label="Borrar todo" title="Borrar todo" onClick={() => { commit({ ...data, strokes: [], texts: [], shapes: [] }); setSel(null); sfx.remove(); }}><Icon name="trash" size={16} /></button>
          <button type="button" className="wb-btn wb-close" aria-label="Cerrar pizarra" title="Cerrar (Esc)" onClick={onClose}><Icon name="close" size={16} /></button>
        </span>
      </div>
      <div ref={wrap} className={`wb-paper tool-${tool}`}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        {empty && <p className="wb-empty muted small">Escribe con el dedo, el lápiz o el ratón. Mueve el lienzo con dos dedos, la mano o la rueda; amplía con pellizco o Ctrl + rueda.</p>}
      </div>
      {tooBig && <p className="muted small wb-note">La pizarra está muy llena y ya no se guarda. Borra algo.</p>}
      {status === 'missing' && !tooBig && <p className="muted small wb-note">Para verla en todos tus dispositivos falta ejecutar supabase/12-pizarras.sql en Supabase.</p>}
    </div>
  );
  return createPortal(<div className="acad wb-host">{panel}</div>, document.body);
}
