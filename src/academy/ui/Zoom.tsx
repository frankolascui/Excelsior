import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { useBackClose } from '../../back';

interface T { s: number; x: number; y: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Un dibujo o imagen a pantalla completa, con zoom: rueda del ratón, pellizco en el móvil y doble toque;
 * se arrastra con el dedo o el ratón. Se cierra con Esc, con ✕ o tocando fuera. Sin librerías:
 * solo `transform` y eventos de puntero.
 */
export function ZoomLayer({ children, label, onClose, still }: {
  children: React.ReactNode; label: string; onClose: () => void;
  /** El contenido gestiona su propio zoom y arrastre (un tablero interactivo): la capa solo se abre y se cierra. */
  still?: boolean;
}) {
  const [t, setT] = useState<T>({ s: 1, x: 0, y: 0 });
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);
  const lastTap = useRef(0);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', key); document.body.style.overflow = prev; };
  }, [onClose]);

  /** Acerca o aleja manteniendo quieto el punto (cx, cy) de la pantalla. */
  const zoomAt = (cx: number, cy: number, f: number) => setT((o) => {
    const s = clamp(o.s * f, 1, 8);
    if (s === 1) return { s: 1, x: 0, y: 0 };
    const px = cx - innerWidth / 2;
    const py = cy - innerHeight / 2;
    return { s, x: px - ((px - o.x) * s) / o.s, y: py - ((py - o.y) * s) / o.s };
  });

  function down(e: React.PointerEvent) {
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* puntero ya suelto */ }
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved.current = false;
  }
  function move(e: React.PointerEvent) {
    const p = pts.current;
    const before = p.get(e.pointerId);
    if (!before) return;
    const now = { x: e.clientX, y: e.clientY };
    if (p.size === 1) {
      const dx = now.x - before.x;
      const dy = now.y - before.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved.current = true;
      setT((o) => (o.s > 1 ? { ...o, x: o.x + dx, y: o.y + dy } : o));
    } else if (p.size === 2) {
      const other = [...p.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(before.x - other.x, before.y - other.y);
      const d1 = Math.hypot(now.x - other.x, now.y - other.y);
      if (d0 > 0) zoomAt((now.x + other.x) / 2, (now.y + other.y) / 2, d1 / d0);
      moved.current = true;
    }
    p.set(e.pointerId, now);
  }
  function up(e: React.PointerEvent) {
    const wasSingle = pts.current.size === 1;
    pts.current.delete(e.pointerId);
    if (!wasSingle || moved.current) return;
    // Doble toque: acerca (o vuelve al tamaño normal).
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      if (t.s > 1) setT({ s: 1, x: 0, y: 0 }); else zoomAt(e.clientX, e.clientY, 2.5);
      return;
    }
    lastTap.current = now;
    // Un toque fuera del dibujo cierra.
    if (!(e.target as HTMLElement).closest('.zoom-content')) setTimeout(() => { if (lastTap.current === now) onClose(); }, 300);
  }

  useBackClose(true, onClose);
  return createPortal(
    <div className="acad-zoom" role="dialog" aria-modal="true" aria-label={label}
      {...(still
        ? { onClick: (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest('.zoom-content')) onClose(); } }
        : {
          onWheel: (e: React.WheelEvent) => zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)),
          onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: (e: React.PointerEvent) => pts.current.delete(e.pointerId),
        })}>
      <div className="zoom-stage" style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})` }}>
        <div className="zoom-content">{children}</div>
      </div>
      <button type="button" className="zoom-close" aria-label="Cerrar" title="Cerrar (Esc)"
        onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={onClose}>
        <Icon name="close" size={22} />
      </button>
      <p className="zoom-hint">{still ? 'Arrastra el fondo para moverte · Mayús + rueda o pellizco para acercar · Esc para cerrar' : 'Rueda o pellizco para acercar · doble toque · Esc para cerrar'}</p>
    </div>,
    document.body,
  );
}
