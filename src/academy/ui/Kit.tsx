// Piezas de interfaz reutilizables: ventana (Modal), menú «⋯» (Menu) y zona para soltar archivos (DropZone).
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { sfx } from '../sfx';
import { Icon, type IconName } from './Icon';
import { useBackClose } from '../../back';

/** Ventana centrada con fondo oscurecido. Se cierra con Esc o pulsando fuera. */
export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useBackClose(true, onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog modal" role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Cerrar" title="Cerrar" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <div className="dialog-actions">{footer}</div>}
      </div>
    </div>
  );
}

export interface MenuItem { icon: IconName; label: string; onSelect: () => unknown; danger?: boolean; disabled?: boolean }

/** Botón «⋯» que despliega las acciones de una fila. Así cada fila tiene un botón en vez de cuatro. */
/**
 * Dónde poner una lista desplegable junto a su botón. Va con position: fixed (en un portal), así ningún panel la recorta.
 * Se abre hacia abajo si cabe; si no, hacia donde haya más sitio, con scroll si aun así no cabe entera.
 */
export function floatingPlace(anchor: HTMLElement, need: number, align: 'left' | 'right' = 'right'): CSSProperties {
  const r = anchor.getBoundingClientRect();
  const bar = document.querySelector('.nav');
  const navTop = bar && getComputedStyle(bar).top === 'auto' ? bar.getBoundingClientRect().top : innerHeight;
  const gap = 6;
  const below = Math.min(innerHeight, navTop) - 8 - r.bottom - gap;
  const above = r.top - 8 - gap;
  const down = below >= need || below >= above;
  const s: CSSProperties = {
    position: 'fixed', zIndex: 95, overflowY: 'auto',
    maxHeight: Math.max(120, down ? below : above),
    top: down ? r.bottom + gap : 'auto', bottom: down ? 'auto' : innerHeight - r.top + gap,
  };
  if (align === 'left') { s.left = Math.max(8, r.left); s.right = 'auto'; }
  else { s.right = Math.max(8, innerWidth - r.right); s.left = 'auto'; }
  return s;
}

/**
 * Lista desplegable flotante: se pinta en un portal (no la corta ningún panel con overflow),
 * se coloca junto al botón y se cierra al pulsar fuera, con Esc, al hacer scroll fuera de ella o al cambiar el tamaño.
 */
export function FloatingList({ anchor, need, align, onClose, className, children }: {
  anchor: RefObject<HTMLElement | null>; need: number; align?: 'left' | 'right'; onClose: () => void; className?: string; children: ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ position: 'fixed', visibility: 'hidden' });
  useLayoutEffect(() => { if (anchor.current) setStyle(floatingPlace(anchor.current, need, align)); }, [anchor, need, align]);
  useEffect(() => {
    const inside = (t: EventTarget | null) => t instanceof Node && (!!list.current?.contains(t) || !!anchor.current?.contains(t));
    const onDown = (e: MouseEvent) => { if (!inside(e.target)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onScroll = (e: Event) => { if (!(e.target instanceof Node && list.current?.contains(e.target))) onClose(); };
    addEventListener('mousedown', onDown);
    addEventListener('keydown', onKey);
    addEventListener('scroll', onScroll, true);
    addEventListener('resize', onClose);
    return () => {
      removeEventListener('mousedown', onDown); removeEventListener('keydown', onKey);
      removeEventListener('scroll', onScroll, true); removeEventListener('resize', onClose);
    };
  }, [anchor, onClose]);
  return createPortal(
    <div className="acad acad-pop">
      <ul ref={list} className={className ? `menu-list ${className}` : 'menu-list'} role="menu" style={style}>{children}</ul>
    </div>,
    document.body,
  );
}

export function Menu({ items, label = 'Más opciones' }: { items: MenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(() => setOpen(false)).current;
  return (
    <div className="menu" ref={ref}>
      <button type="button" className="icon-btn" aria-label={label} title={label} aria-expanded={open}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(!open); sfx.tick(); }}>
        <Icon name="more" />
      </button>
      {open && (
        <FloatingList anchor={ref} need={items.length * 42 + 14} onClose={close}>
          {items.map((it) => (
            <li key={it.label}>
              <button type="button" role="menuitem" className={it.danger ? 'danger' : undefined} disabled={it.disabled}
                onClick={(e) => { e.stopPropagation(); setOpen(false); it.onSelect(); }}>
                <Icon name={it.icon} size={16} /> {it.label}
              </button>
            </li>
          ))}
        </FloatingList>
      )}
    </div>
  );
}

/** Zona para soltar archivos (o pulsar para elegirlos). */
export function DropZone({ accept, multiple, hint, onFiles }: { accept: string; multiple?: boolean; hint: string; onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false);
  return (
    <label
      className={over ? 'drop over' : 'drop'}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; if (f.length) onFiles(f); }}
    >
      <span className="drop-icon"><Icon name="upload" size={22} /></span>
      <strong>Suelta aquí el archivo</strong>
      <span className="muted small">o pulsa para elegirlo · {hint}</span>
      <input type="file" accept={accept} multiple={multiple} hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
    </label>
  );
}

/** Interruptor con texto (en lugar de una casilla). */
export function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => { onChange(e.target.checked); sfx.tick(); }} />
      <span className="toggle-track" aria-hidden="true"><span /></span>
      <span>{children}</span>
    </label>
  );
}
