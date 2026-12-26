// El dibujo del Daimon: una máscara de teatro griego hecha de luz. Cada rasgo sale de un dato (ver daimon.ts).
import { useId, type ReactNode } from 'react';
import type { DuelStat } from './types';
import { HOUR, NATURE, type DaimonLook, type Hour } from './daimon';
import './daimon.css';

/** [luz, color, fondo] según tu hora. */
export const HOUR_LIGHT: Record<Hour, [string, string, string]> = {
  alba: ['#fff0dc', '#ff9d8a', '#c2417c'], cenit: ['#fffbe0', '#ffc93d', '#d9741a'], ocaso: ['#ffe3c4', '#ff6a3d', '#7a2590'], noche: ['#e8f0ff', '#8593ff', '#3b22a8'],
};

interface Shape { mask: string; shade: string; carve: string; top: number; side: number; chin: number; /** x, y y tamaño de los 7 ojos: del más antiguo a esta semana (el central). */ eyes: [number, number, number][] }
const SHAPE: Record<DuelStat, Shape> = {
  foco: {
    mask: 'M120 14 C138 46 158 76 156 110 C154 146 136 176 120 202 C104 176 86 146 84 110 C82 76 102 46 120 14Z',
    shade: 'M120 14 C138 46 158 76 156 110 C154 146 136 176 120 202 C130 160 140 128 138 104 C136 74 130 44 120 14Z',
    carve: 'M98 84 C104 72 112 66 120 64 C128 66 136 72 142 84 M94 122 C102 138 110 146 120 150 C130 146 138 138 146 122',
    top: 16, side: 37, chin: 196,
    eyes: [[120, 178, 0.42], [120, 40, 0.42], [120, 160, 0.52], [120, 56, 0.52], [120, 138, 0.62], [120, 77, 0.62], [120, 107, 1.25]],
  },
  habitos: {
    mask: 'M120 44 A64 64 0 1 1 119.9 44Z',
    shade: 'M120 44 A64 64 0 0 1 120 172 C146 152 156 130 156 108 C156 84 146 62 120 44Z',
    carve: 'M120 82 A26 26 0 1 1 119.9 82 M120 54 A54 54 0 1 1 119.9 54',
    top: 44, side: 64, chin: 172,
    eyes: [[85, 88, 0.56], [155, 88, 0.56], [85, 128, 0.56], [155, 128, 0.56], [120, 148, 0.56], [120, 68, 0.56], [120, 108, 1.05]],
  },
  misiones: {
    mask: 'M72 46 C88 34 104 42 120 40 C136 42 152 34 168 46 C176 84 172 124 154 152 C144 168 132 178 120 184 C108 178 96 168 86 152 C68 124 64 84 72 46Z',
    shade: 'M120 40 C136 42 152 34 168 46 C176 84 172 124 154 152 C144 168 132 178 120 184 C140 150 150 118 148 90 C146 66 136 50 120 40Z',
    carve: 'M80 82 C92 72 104 74 112 84 M160 82 C148 72 136 74 128 84 M120 92 V122 M112 126 C117 130 123 130 128 126',
    top: 42, side: 50, chin: 180,
    eyes: [[36, 146, 0.6], [204, 146, 0.6], [90, 122, 0.42], [150, 122, 0.42], [96, 98, 0.8], [144, 98, 0.8], [120, 62, 0.85]],
  },
};

const CRACKS = ['M150 48 L138 68 L146 82 L134 98', 'M92 60 L104 76 L96 90 L106 104', 'M146 150 L134 138 L138 124 L128 116', 'M96 146 L108 136 L102 122', 'M120 176 L114 160 L124 148 L116 136', 'M112 46 L118 60 L110 70'];

/** Lo que deja cada boss vencido. Se dibuja respecto a la coronilla (t), el lado (s) y la barbilla (c). */
const MARK: Record<string, { back?: boolean; draw: (a: Shape, light: [string, string, string]) => ReactNode }> = {
  hidra: { back: true, draw: (a) => <g fill="none" stroke="#2f9d7a" strokeWidth="9" strokeLinecap="round">{[-1, 1].map((k) => <g key={k}><path d={`M${120 + k * 14} ${a.chin - 14} C${120 + k * 50} ${a.chin + 26} ${120 + k * 92} ${a.chin + 4} ${120 + k * 84} ${a.chin - 30}`} /><path d={`M${120 + k * 84} ${a.chin - 30} l${k * 9} -9`} stroke="#59d3a6" strokeWidth="12" /></g>)}</g> },
  medusa: { back: true, draw: (a) => <g fill="none" stroke="#5fae3a" strokeWidth="6" strokeLinecap="round">{[-34, -18, 0, 18, 34].map((x, i) => <path key={x} d={`M${120 + x} ${a.top + 18} c${x / 3 - 8} -12 ${x / 3 + 10} -20 ${x / 2.4} -${32 + (i % 2) * 9}`} />)}</g> },
  minotauro: { back: true, draw: (a) => <g fill="#e9dcc4" stroke="#3a2614" strokeWidth="3" strokeLinejoin="round">{[-1, 1].map((k) => <path key={k} d={`M${120 + k * (a.side - 14)} ${a.top + 40} C${120 + k * (a.side + 26)} ${a.top + 32} ${120 + k * (a.side + 38)} ${a.top + 6} ${120 + k * (a.side + 26)} ${a.top - 16} C${120 + k * (a.side + 20)} ${a.top + 6} ${120 + k * (a.side + 6)} ${a.top + 14} ${120 + k * (a.side - 24)} ${a.top + 20}Z`} />)}</g> },
  cerbero: { draw: (a) => <g fill="#aeb6c6" stroke="#20242e" strokeWidth="2.4" strokeLinejoin="round"><path d={`M82 ${a.chin + 4} Q120 ${a.chin + 26} 158 ${a.chin + 4} L156 ${a.chin + 16} Q120 ${a.chin + 38} 84 ${a.chin + 16}Z`} fill="#4b3140" />{[-26, 0, 26].map((x) => <path key={x} d={`M${113 + x} ${a.chin + 23 - Math.abs(x) / 4} l7 16 l7 -16Z`} />)}</g> },
  caronte: { draw: (a) => <g><path d={`M120 ${a.chin} V${a.chin + 26}`} stroke="#c9a24a" strokeWidth="2.4" /><circle cx="120" cy={a.chin + 36} r="11" fill="#f2c14e" stroke="#6e4204" strokeWidth="3" /><path d={`M116 ${a.chin + 36} h8`} stroke="#6e4204" strokeWidth="3" /></g> },
  hades: { back: true, draw: (a) => <path d={`M82 ${a.top + 32} L76 ${a.top - 16} L98 ${a.top + 6} L120 ${a.top - 28} L142 ${a.top + 6} L164 ${a.top - 16} L158 ${a.top + 32}Z`} fill="#171225" stroke="#8d6bff" strokeWidth="3" strokeLinejoin="round" /> },
  esfinge: { back: true, draw: (a) => <g stroke="#17365c" strokeWidth="2.4" strokeLinejoin="round">{[-1, 1].map((k) => <g key={k}><path d={`M${120 + k * (a.side - 16)} ${a.top + 26} L${120 + k * (a.side + 26)} ${a.chin - 26} L${120 + k * (a.side - 10)} ${a.chin - 8}Z`} fill="#e3b04b" />{[0.3, 0.55, 0.8].map((f) => <path key={f} d={`M${120 + k * (a.side - 14)} ${a.top + 26 + f * (a.chin - a.top - 40)} l${k * 40 * f} ${-4}`} stroke="#2f6fb5" strokeWidth="5" />)}</g>)}</g> },
  quimera: { back: true, draw: (a) => <path d={`M86 ${a.chin - 30} C76 ${a.chin + 12} 98 ${a.chin + 14} 100 ${a.chin + 42} C112 ${a.chin + 26} 114 ${a.chin + 32} 122 ${a.chin + 58} C128 ${a.chin + 30} 136 ${a.chin + 30} 144 ${a.chin + 38} C142 ${a.chin + 12} 166 ${a.chin + 10} 154 ${a.chin - 30}Z`} fill="#ff6a24" opacity=".92" /> },
  talos: { draw: (a) => <g fill="#c98b45" stroke="#4b2d0f" strokeWidth="2">{[-1, 1].map((k) => <g key={k}><circle cx={120 + k * (a.side - 9)} cy="108" r="6" /><circle cx={120 + k * (a.side - 15)} cy="86" r="4" /><circle cx={120 + k * (a.side - 15)} cy="130" r="4" /></g>)}</g> },
  polifemo: { draw: (a) => { const [x, y, z] = a.eyes[6]; return <circle cx={x} cy={y} r={22 * z} fill="none" stroke="#d9483b" strokeWidth="4" strokeDasharray="7 4" />; } },
  sirenas: { back: true, draw: (a) => <g fill="#3fb7c9" stroke="#0e4a5c" strokeWidth="2.6" strokeLinejoin="round" opacity=".95">{[-1, 1].map((k) => <path key={k} d={`M${120 + k * (a.side - 8)} 84 L${120 + k * (a.side + 38)} 66 L${120 + k * (a.side + 24)} 92 L${120 + k * (a.side + 42)} 108 L${120 + k * (a.side + 20)} 116 L${120 + k * (a.side + 26)} 138 L${120 + k * (a.side - 12)} 128Z`} />)}</g> },
  escila: { back: true, draw: (a) => <g fill="none" stroke="#7a4fd0" strokeWidth="8" strokeLinecap="round">{[-1, 1].map((k) => <path key={k} d={`M${120 + k * 10} ${a.chin - 10} C${120 + k * 20} ${a.chin + 30} ${120 + k * 64} ${a.chin + 24} ${120 + k * 58} ${a.chin + 48} c${-k * 4} 9 ${-k * 16} 6 ${-k * 13} -4`} />)}</g> },
  caos: { draw: (a) => <g className="dm-orbit"><circle cx={120 + a.side + 34} cy={a.top + 30} r="10" fill="#07030f" stroke="#c36bff" strokeWidth="3" /><circle cx={120 - a.side - 30} cy={a.top + 52} r="6" fill="#07030f" stroke="#c36bff" strokeWidth="2.4" /></g> },
  cronos: { back: true, draw: (a) => <g fill="none" strokeLinecap="round"><path d={`M46 ${a.chin + 26} L190 ${a.top - 4}`} stroke="#6b4a2a" strokeWidth="7" /><path d={`M190 ${a.top - 4} C166 ${a.top - 30} 120 ${a.top - 30} 92 ${a.top - 2} C124 ${a.top - 16} 160 ${a.top - 12} 184 ${a.top + 6}Z`} fill="#cfd8e6" stroke="#2c3443" strokeWidth="3" /></g> },
  tifon: { back: true, draw: (a) => <g fill="#fff3a6" stroke="#c98a10" strokeWidth="2.4" strokeLinejoin="round">{[-1, 1].map((k) => <path key={k} d={`M${120 + k * (a.side + 8)} ${a.top + 6} l${k * 24} -20 l${-k * 4} 18 l${k * 16} -2 l${-k * 28} 36 l${k * 4} -20 l${-k * 14} 4Z`} />)}</g> },
};
const SHOWN_MARKS = 5;

function Eye({ x, y, k, open, light, i }: { x: number; y: number; k: number; open: boolean; light: [string, string, string]; i: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      {open ? (
        <g className="dm-eye" style={{ animationDelay: `${-i * 1.7}s` }}>
          <path d="M-20 0 Q0 -17 20 0 Q0 17 -20 0Z" fill="#140a22" stroke="#140a22" strokeWidth="4" strokeLinejoin="round" />
          <circle r="9.5" fill={light[1]} /><circle r="5.4" fill={light[0]} /><ellipse rx="2" ry="8" fill="#140a22" /><circle cx="-4" cy="-4" r="2" fill="#fff" />
        </g>
      ) : <path d="M-17 -1 Q0 11 17 -1 M-9 7 l-3 5 M0 9 v6 M9 7 l3 5" fill="none" stroke="#3a2a4c" strokeWidth="3.6" strokeLinecap="round" opacity=".75" />}
    </g>
  );
}

/** Lo que gira o brilla detrás según tu hora. */
function Halo({ hour, light }: { hour: Hour; light: [string, string, string] }) {
  if (hour === 'noche') return <path d="M150 14 A98 98 0 1 0 214 132 A82 82 0 1 1 150 14Z" fill={light[1]} opacity=".55" />;
  if (hour === 'ocaso') return <g fill="none" stroke={light[1]}>{[74, 88, 102].map((r, i) => <path key={r} d={`M${120 - r} 116 A${r} ${r} 0 0 1 ${120 + r} 116`} strokeWidth={9 - i * 3} opacity={0.75 - i * 0.18} />)}</g>;
  const n = hour === 'cenit' ? 16 : 9;
  return <g fill={light[1]} opacity=".7">{Array.from({ length: n }, (_, i) => <path key={i} d={`M-5 -74 L0 -${i % 2 ? 92 : 108} L5 -74Z`} transform={`translate(120 108) rotate(${hour === 'cenit' ? (i * 360) / n : -88 + i * 22})`} />)}</g>;
}

export function DaimonArt({ look, faded = false, size = 160, title }: { look: DaimonLook; faded?: boolean; size?: number; title?: string }) {
  const id = useId().replace(/:/g, '');
  const a = SHAPE[look.nature];
  const light = HOUR_LIGHT[look.hour];
  const marks = look.marks.filter((m) => MARK[m]).slice(-SHOWN_MARKS);
  const s = { stroke: '#1d1228', strokeWidth: 3.4, strokeLinejoin: 'round' as const };
  return (
    <svg className={`daimon${faded ? ' faded' : ''}`} viewBox="0 -20 240 280" width={size} height={(size * 280) / 240} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fffaf0" /><stop offset=".55" stopColor="#e6d8cf" /><stop offset="1" stopColor="#a18fae" /></linearGradient>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={light[1]} /><stop offset=".55" stopColor={light[2]} /><stop offset="1" stopColor={light[2]} stopOpacity="0" /></linearGradient>
        <radialGradient id={`${id}g`}><stop offset="0" stopColor={light[1]} stopOpacity=".6" /><stop offset="1" stopColor={light[1]} stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx="120" cy="108" r="118" fill={`url(#${id}g)`} />
      <g className="dm-halo"><Halo hour={look.hour} light={light} /></g>
      <g className="dm-float">
        <g className="dm-tail">
          <path d={`M88 128 C72 182 104 200 90 232 C112 226 118 236 122 256 C130 232 142 236 154 228 C140 198 170 180 152 128Z`} fill={`url(#${id}t)`} />
          <path d="M106 150 C98 190 116 200 112 230 M136 150 C142 186 126 200 132 226" fill="none" stroke={light[0]} strokeWidth="3" strokeLinecap="round" opacity=".55" />
        </g>
        {marks.filter((m) => MARK[m].back).map((m) => <g key={m}>{MARK[m].draw(a, light)}</g>)}
        {look.nature === 'habitos' && <g className="dm-ring" fill="none" stroke={light[1]}><ellipse cx="120" cy="108" rx="98" ry="25" strokeWidth="6" strokeDasharray="70 16 30 12" transform="rotate(-16 120 108)" /></g>}
        {look.nature === 'misiones' && [-1, 1].map((k) => (
          <g key={k} className={k < 0 ? 'dm-hand l' : 'dm-hand'} fill={`url(#${id}f)`} {...s} strokeWidth={3}>
            <g transform={k < 0 ? 'translate(240 0) scale(-1 1)' : undefined}>
              <path d="M184 158 C180 142 184 130 190 124 L186 98 C186 91 194 91 195 98 L199 119 L201 90 C202 83 210 83 210 91 L209 119 L215 96 C217 89 225 91 223 98 L218 124 L225 114 C229 109 235 114 231 120 L220 150 C216 166 190 172 184 158Z" />
            </g>
          </g>
        ))}
        <path d={a.mask} fill={`url(#${id}f)`} {...s} />
        <path d={a.shade} fill="#6b4f8a" opacity=".3" />
        <path d={a.carve} fill="none" stroke="#4a355e" strokeWidth="3" strokeLinecap="round" opacity=".6" />
        {CRACKS.slice(0, look.cracks).map((d, i) => (i < look.gold
          ? <g key={i} fill="none" strokeLinejoin="round" strokeLinecap="round"><path d={d} stroke="#7a4a08" strokeWidth="6.5" /><path d={d} stroke="#ffd75e" strokeWidth="4" className="dm-gold" /></g>
          : <path key={i} d={d} fill="none" stroke="#1d1228" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />))}
        {look.eyes.map((open, i) => { const [x, y, k] = a.eyes[i]; return <Eye key={i} x={x} y={y} k={k} open={open} light={light} i={i} />; })}
        {marks.filter((m) => !MARK[m].back).map((m) => <g key={m}>{MARK[m].draw(a, light)}</g>)}
      </g>
    </svg>
  );
}

export const daimonTitle = (name: string, l: DaimonLook) => `${name}, ${NATURE[l.nature].name} ${HOUR[l.hour].name}, con ${l.eyes.filter(Boolean).length} de 7 ojos abiertos`;
