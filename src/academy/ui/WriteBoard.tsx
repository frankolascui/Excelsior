import { useCallback, useEffect, useRef, useState } from 'react';
import { sfx } from '../sfx';
import { Icon } from './Icon';

// Pizarra para escribir a mano (dedo, lápiz o ratón). Los trazos se guardan solo en este
// dispositivo (localStorage), por hoja de ejercicios: no van a Supabase.

/** Un trazo: puntos [x, y, presión] con x e y divididos por el ancho, para que se vea igual a cualquier tamaño. */
interface Stroke { c: string; w: number; p: number[][] }
interface Saved { pages: Stroke[][]; light: boolean }

const INKS = [
  { id: 'tinta', label: 'Tiza' },
  { id: '#60a5fa', label: 'Azul' },
  { id: '#f87171', label: 'Rojo' },
  { id: '#4ade80', label: 'Verde' },
  { id: '#fbbf24', label: 'Amarillo' },
];
const WIDTHS = [{ w: 2, label: 'Fino' }, { w: 4, label: 'Medio' }, { w: 8, label: 'Grueso' }];
const MAX_SAVE = 1_500_000; // caracteres: por encima no se guarda (el navegador tiene poco sitio)

function load(key: string): Saved {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const s = JSON.parse(raw) as Saved;
      if (Array.isArray(s.pages) && s.pages.length) return s;
    }
  } catch { /* sin almacenamiento o dato roto */ }
  return { pages: [[]], light: false };
}

function inkOf(c: string, light: boolean) { return c === 'tinta' ? (light ? '#1f2937' : '#eef2ee') : c; }

function paint(ctx: CanvasRenderingContext2D, s: Stroke, W: number, light: boolean) {
  const pts = s.p;
  if (!pts.length) return;
  ctx.strokeStyle = ctx.fillStyle = inkOf(s.c, light);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0] * W, pts[0][1] * W, (s.w * (0.5 + pts[0][2])) / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Curvas por los puntos medios: el trazo sale suave aunque el dedo vaya a saltos.
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = i > 1 ? [(pts[i - 2][0] + pts[i - 1][0]) / 2, (pts[i - 2][1] + pts[i - 1][1]) / 2] : [pts[0][0], pts[0][1]];
    const [x1, y1] = [(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2];
    ctx.lineWidth = s.w * (0.5 + pts[i][2]);
    ctx.beginPath();
    ctx.moveTo(x0 * W, y0 * W);
    ctx.quadraticCurveTo(pts[i - 1][0] * W, pts[i - 1][1] * W, x1 * W, y1 * W);
    ctx.stroke();
  }
}

/**
 * La pizarra. `storageKey` separa lo escrito en cada hoja de ejercicios.
 * Varias páginas, goma que borra trazos enteros, deshacer y fondo oscuro o claro.
 */
export function WriteBoard({ storageKey, onClose }: { storageKey: string; onClose: () => void }) {
  const [data, setData] = useState<Saved>(() => load(storageKey));
  const [page, setPage] = useState(0);
  const [ink, setInk] = useState('tinta');
  const [width, setWidth] = useState(4);
  const [eraser, setEraser] = useState(false);
  const [undo, setUndo] = useState<Stroke[][][]>([]);
  const [tooBig, setTooBig] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);
  const strokes = data.pages[Math.min(page, data.pages.length - 1)] ?? [];

  // Guardar en este dispositivo (un poco después de cada cambio).
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = JSON.stringify(data);
        if (raw.length > MAX_SAVE) { setTooBig(true); return; }
        setTooBig(false);
        localStorage.setItem(storageKey, raw);
      } catch { /* sin almacenamiento: la pizarra sigue funcionando mientras esté abierta */ }
    }, 400);
    return () => clearTimeout(t);
  }, [data, storageKey]);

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
    for (const s of strokes) paint(ctx, s, W, data.light);
    if (live.current) paint(ctx, live.current, W, data.light);
  }, [strokes, data.light]);

  useEffect(() => {
    redraw();
    const ro = new ResizeObserver(redraw);
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [redraw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const setStrokes = (next: Stroke[]) => {
    setUndo((u) => [...u.slice(-49), data.pages]);
    setData((d) => ({ ...d, pages: d.pages.map((p, i) => (i === page ? next : p)) }));
  };
  function doUndo() {
    setUndo((u) => {
      if (!u.length) return u;
      const prev = u[u.length - 1];
      setData((d) => ({ ...d, pages: prev }));
      setPage((p) => Math.min(p, prev.length - 1));
      return u.slice(0, -1);
    });
  }

  const point = (e: React.PointerEvent): number[] => {
    const r = canvas.current!.getBoundingClientRect();
    const W = r.width || 1;
    const pr = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    return [Math.round(((e.clientX - r.left) / W) * 10000) / 10000, Math.round(((e.clientY - r.top) / W) * 10000) / 10000, Math.round(pr * 100) / 100];
  };
  /** Borra los trazos que pasan cerca del punto. */
  function eraseAt(p: number[]) {
    const W = canvas.current?.getBoundingClientRect().width || 1;
    const rad = 14 / W;
    const keep = strokes.filter((s) => !s.p.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < rad));
    if (keep.length !== strokes.length) setStrokes(keep);
  }

  function down(e: React.PointerEvent) {
    if (e.button > 0 && e.pointerType === 'mouse') return;
    try { canvas.current?.setPointerCapture(e.pointerId); } catch { /* evento sintético */ }
    const p = point(e);
    // La goma también sale con el botón de borrar del lápiz.
    if (eraser || e.buttons === 32) { eraseAt(p); live.current = null; return; }
    live.current = { c: ink, w: width, p: [p] };
    redraw();
  }
  function move(e: React.PointerEvent) {
    if (!e.buttons) return;
    const p = point(e);
    if (eraser || e.buttons === 32) { eraseAt(p); return; }
    const s = live.current;
    if (!s) return;
    const last = s.p[s.p.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.0015) return;
    s.p.push(p);
    redraw();
  }
  function up() {
    const s = live.current;
    live.current = null;
    if (s) setStrokes([...strokes, s]);
  }

  const goTo = (i: number) => { setPage(i); sfx.page(); };
  const addPage = () => {
    setUndo((u) => [...u.slice(-49), data.pages]);
    setData((d) => ({ ...d, pages: [...d.pages, []] }));
    setPage(data.pages.length);
    sfx.place();
  };

  return (
    <div className={`write-board${data.light ? ' claro' : ''}`} role="dialog" aria-label="Pizarra para escribir">
      <div className="wb-tools">
        <div className="wb-group" role="radiogroup" aria-label="Color">
          {INKS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={!eraser && ink === k.id} aria-label={k.label} title={k.label}
              className="wb-ink" style={{ '--ink': inkOf(k.id, data.light) } as React.CSSProperties}
              onClick={() => { setInk(k.id); setEraser(false); sfx.tick(); }} />
          ))}
        </div>
        <div className="wb-group" role="radiogroup" aria-label="Grosor">
          {WIDTHS.map((x) => (
            <button key={x.w} type="button" role="radio" aria-checked={!eraser && width === x.w} aria-label={x.label} title={x.label}
              className="wb-width" onClick={() => { setWidth(x.w); setEraser(false); sfx.tick(); }}>
              <span style={{ width: x.w + 3, height: x.w + 3 }} />
            </button>
          ))}
        </div>
        <button type="button" className={`ghost small${eraser ? ' on' : ''}`} aria-pressed={eraser} onClick={() => { setEraser((v) => !v); sfx.tick(); }}>Goma</button>
        <button type="button" className="ghost small" onClick={doUndo} disabled={!undo.length} aria-label="Deshacer"><Icon name="undo" size={14} /></button>
        <span className="wb-pages">
          <button type="button" className="ghost small" aria-label="Página anterior" disabled={page <= 0} onClick={() => goTo(page - 1)}>◀</button>
          <span className="steps-n">{page + 1}/{data.pages.length}</span>
          <button type="button" className="ghost small" aria-label="Página siguiente" disabled={page >= data.pages.length - 1} onClick={() => goTo(page + 1)}>▶</button>
          <button type="button" className="ghost small" aria-label="Página nueva" onClick={addPage}><Icon name="plus" size={14} /></button>
        </span>
        <button type="button" className="ghost small" onClick={() => { setData((d) => ({ ...d, light: !d.light })); sfx.tick(); }}>{data.light ? 'Fondo oscuro' : 'Fondo claro'}</button>
        <button type="button" className="ghost small" disabled={!strokes.length} onClick={() => { setStrokes([]); sfx.remove(); }}><Icon name="trash" size={14} /> Borrar página</button>
        <button type="button" className="ghost small wb-close" aria-label="Cerrar pizarra" onClick={onClose}><Icon name="close" size={16} /></button>
      </div>
      <div ref={wrap} className="wb-paper">
        <canvas ref={canvas} className={eraser ? 'erasing' : ''} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => e.buttons && up()} />
      </div>
      {tooBig && <p className="muted small wb-note">La pizarra está muy llena y ya no se guarda en este dispositivo. Borra alguna página.</p>}
    </div>
  );
}
