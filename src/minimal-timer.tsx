import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { formatClock } from './ui';

export type MiniReading = { ms: number; progress: number; phase: 'focus' | 'break' | 'distraction'; /** true si el tiempo sube (sesión libre) */ up?: boolean };

/** Horas y minutos para las tarjetas. Cuenta atrás: se redondea hacia arriba (no marca 00 con segundos por delante). */
export function splitMinutes(ms: number, up = false): { h: number; m: number } {
  const secs = Math.max(0, Math.floor(ms / 1000));
  const total = up ? Math.floor(secs / 60) : Math.ceil(secs / 60);
  return { h: Math.floor(total / 60), m: total % 60 };
}

/** Tarjeta de reloj de tarjetas: la mitad de arriba cae y deja ver el número nuevo. Solo se mueve al cambiar. */
function FlipCard({ value }: { value: string }) {
  const [st, setSt] = useState({ cur: value, prev: value, n: 0 });
  if (value !== st.cur) setSt({ cur: value, prev: st.cur, n: st.n + 1 });
  const half = (v: string, pos: 'top' | 'bot', extra = '', key?: string) => (
    <div key={key} className={`fc-half fc-${pos} ${extra}`}><span className="fc-txt mono">{v}</span></div>
  );
  return (
    <div className="fc" aria-hidden="true">
      <span className="fc-size mono">00</span>
      {half(st.cur, 'top')}
      {half(st.n ? st.prev : st.cur, 'bot')}
      {st.n > 0 && half(st.prev, 'top', 'fc-flap-top', `t${st.n}`)}
      {st.n > 0 && half(st.cur, 'bot', 'fc-flap-bot', `b${st.n}`)}
    </div>
  );
}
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
  const parts = splitMinutes(r.ms, r.up);
  const p = Math.max(0, Math.min(1, r.progress));
  const C = 2 * Math.PI * 130;

  return createPortal(
    <div ref={root} className={`mini phase-${r.phase}`} onPointerMove={reveal} onPointerDown={reveal} role="timer" aria-label={`${r.up ? "Van" : "Quedan"} ${parts.h > 0 ? `${parts.h} h ` : ""}${parts.m} min`}>
      {style === 'tarjetas' && (
        <div className={`mini-flip${parts.h > 0 ? " two" : ""}`} aria-hidden="true">
          {parts.h > 0 && <FlipCard value={String(parts.h).padStart(2, "0")} />}
          <FlipCard value={String(parts.m).padStart(2, '0')} />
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
