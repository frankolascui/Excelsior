import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { formatClock } from './ui';

export type MiniReading = { ms: number; progress: number; phase: 'focus' | 'break' | 'distraction' };
const KEY = 'excelsior:mini-style';
export const MINI_STYLES = [
  { id: 'tarjetas', label: 'Tarjetas' },
  { id: 'anillo', label: 'Anillo' },
  { id: 'barra', label: 'Barra' },
] as const;
type StyleId = (typeof MINI_STYLES)[number]['id'];

function loadStyle(): StyleId {
  try {
    const v = localStorage.getItem(KEY);
    if (MINI_STYLES.some((s) => s.id === v)) return v as StyleId;
  } catch {
    /* ignorado */
  }
  return 'tarjetas';
}

/** Vista mínima: solo el temporizador. Toca la pantalla para ver los controles; Esc la cierra. */
export function MinimalTimer({ read, onClose, initialStyle }: { read: (t: number) => MiniReading; onClose: () => void; initialStyle?: StyleId }) {
  const [style, setStyle] = useState<StyleId>(initialStyle ?? loadStyle);
  const [, tick] = useState(0);
  const [bar, setBar] = useState(true);
  const hide = useRef(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  function reveal() {
    setBar(true);
    clearTimeout(hide.current);
    hide.current = window.setTimeout(() => setBar(false), 3500);
  }
  useEffect(() => {
    reveal();
    return () => clearTimeout(hide.current);
  }, []);
  function pick(id: StyleId) {
    setStyle(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* ignorado */
    }
  }
  async function full() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch {
      /* el navegador no lo permite */
    }
  }
  function close() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    onClose();
  }

  const r = read(Date.now());
  const clock = formatClock(r.ms);
  const p = Math.max(0, Math.min(1, r.progress));
  const C = 2 * Math.PI * 130;

  return createPortal(
    <div ref={root} className={`mini phase-${r.phase}`} onPointerMove={reveal} onPointerDown={reveal} role="timer" aria-label={`Quedan ${clock}`}>
      {style === 'tarjetas' && (
        <div className="mini-flip" aria-hidden="true">
          {clock.split(':').map((part, i, arr) => (
            <span key={i} className="mini-flip-group">
              <span key={part} className="mini-card mono">{part}</span>
              {i < arr.length - 1 && <span className="mini-flip-gap" />}
            </span>
          ))}
        </div>
      )}
      {style === 'anillo' && (
        <div className="mini-ring">
          <svg viewBox="0 0 280 280" aria-hidden="true">
            <circle cx="140" cy="140" r="130" className="mini-track" />
            <circle cx="140" cy="140" r="130" className="mini-fill" strokeDasharray={C} strokeDashoffset={C * (1 - p)} transform="rotate(-90 140 140)" />
          </svg>
          <span className="mini-ring-time mono">{clock}</span>
        </div>
      )}
      {style === 'barra' && (
        <div className="mini-bar-wrap">
          <span className="mini-bar-time mono">{clock}</span>
          <div className="mini-bar"><i style={{ width: `${p * 100}%` }} /></div>
        </div>
      )}
      <div className={`mini-ctl ${bar ? 'on' : ''}`}>
        <div className="segmented" role="radiogroup" aria-label="Estilo del temporizador">
          {MINI_STYLES.map((s) => (
            <button key={s.id} role="radio" aria-checked={style === s.id} className={style === s.id ? 'seg on' : 'seg'} onClick={() => pick(s.id)}>{s.label}</button>
          ))}
        </div>
        <button className="icon-btn" onClick={full} aria-label="Pantalla completa" title="Pantalla completa"><Icon name="maximize" /></button>
        <button className="icon-btn" onClick={close} aria-label="Cerrar vista mínima" title="Cerrar (Esc)"><Icon name="x" /></button>
      </div>
    </div>,
    document.body,
  );
}
