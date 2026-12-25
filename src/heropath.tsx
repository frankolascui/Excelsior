// Camino del héroe: los 10 avatares como un sendero que sube la montaña hasta la cima (Excelsior: «siempre más alto»).
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useFold } from './fold';
import type { GameState } from './types';
import { AVATARS, avatarInfo, avatarRequirements, requirementStatus } from './avatars';
import { AvatarPortrait, initialOf } from './portrait';
import { DEFAULT_GUIDE } from './tutorial';
import { Birds, Clouds, Mist, ShootingStars } from './sky-fx';
import { Icon } from './icons';
import { InfoTip } from './infotip';
import { RitualCTA } from './ritual';
import { ReflectionGate } from './duel-ui';
import { reflection } from './duel';
import { Warrior } from './warrior-art';

const W = 1000;
const H = 470;
// Paradas del sendero, de abajo a la izquierda a la cima.
const STOPS: [number, number][] = [
  [70, 380], [175, 318], [295, 352], [405, 278], [505, 306], [598, 228], [700, 250], [780, 170], [868, 128], [938, 58],
];

/** Curva suave (Catmull-Rom → Bézier) que pasa por los puntos. */
function smooth(points: [number, number][]): string {
  if (points.length < 2) return '';
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

// Sierras del fondo: valles y picos alternos. Cada pico lleva su cara en sombra y su nieve pegada a las laderas.
type Pt = [number, number];
const FAR: Pt[] = [[0, 300], [120, 210], [210, 260], [330, 150], [450, 230], [560, 120], [680, 190], [795, 84], [838, 122], [908, 40], [1000, 110]];
const MID: Pt[] = [[0, 385], [70, 312], [165, 345], [262, 262], [368, 326], [470, 246], [585, 292], [690, 204], [775, 232], [862, 142], [1000, 205]];
const NEAR: Pt[] = [[0, 420], [90, 340], [200, 380], [320, 300], [430, 340], [540, 260], [660, 300], [760, 210], [880, 170], [1000, 140]];
const ridge = (p: Pt[]) => `M${p.map((q) => q.join(' ')).join(' L')} L${W} ${H} L0 ${H} Z`;
const along = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const peaks = (p: Pt[]) => p.flatMap((q, i) => (i > 0 && i < p.length - 1 && q[1] < p[i - 1][1] && q[1] < p[i + 1][1] ? [{ l: p[i - 1], top: q, r: p[i + 1] }] : []));
/** Cara en sombra: de la cumbre al valle de la derecha, con el filo quebrado hacia dentro. */
const shade = (p: Pt[]) => peaks(p).map(({ top, r }) => {
  const h = r[1] - top[1];
  return `M${top} L${r} L${top[0] + 14} ${r[1] + h * 0.35} L${top[0] - 9} ${top[1] + h * 0.72} L${top[0] + 7} ${top[1] + h * 0.38} Z`;
}).join(' ');
const snow = (p: Pt[], t = 0.3) => peaks(p).map(({ l, top, r }) => {
  const d = Math.min(l[1], r[1]) - top[1]; // misma altura de nieve en las dos laderas
  const a = along(top, l, (d * t) / (l[1] - top[1]));
  const b = along(top, r, (d * t) / (r[1] - top[1]));
  const at = (u: number, dy: number) => `${a[0] + (b[0] - a[0]) * u} ${a[1] + dy * d}`;
  return `M${top} L${b} L${at(0.74, -0.07)} L${at(0.56, 0.08)} L${at(0.4, -0.05)} L${at(0.22, 0.06)} L${a} Z`;
}).join(' ');

type NodeState = 'past' | 'current' | 'next' | 'locked';

export function HeroPath({ state, now }: { state: GameState; now: number }) {
  const fold = useFold('hero-path');
  const info = avatarInfo(state, now);
  const [selected, setSelected] = useState(info.next ? info.index + 1 : info.index);
  const scroller = useRef<HTMLDivElement>(null);

  // En pantallas estrechas el mapa se desplaza: se centra en el avatar actual.
  useEffect(() => {
    const el = scroller.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = (STOPS[info.index][0] / W) * el.scrollWidth - el.clientWidth / 2;
  }, [info.index]);

  const stateOf = (i: number): NodeState => (i < info.index ? 'past' : i === info.index ? 'current' : i === info.index + 1 ? 'next' : 'locked');
  // Tramo recorrido: hasta el avatar actual y, de ahí, la parte proporcional al progreso hacia el siguiente.
  const walked: [number, number][] = STOPS.slice(0, info.index + 1);
  if (info.next) {
    const [a, b] = [STOPS[info.index], STOPS[info.index + 1]];
    walked.push([a[0] + (b[0] - a[0]) * info.progress, a[1] + (b[1] - a[1]) * info.progress]);
  }

  // Tu Reflejo cierra el paso, a medio camino del siguiente título.
  const rival = reflection(state, now);
  const gate = info.next && rival.forms > 0 && !rival.beyond ? along(STOPS[rival.index - 1], STOPS[rival.index], 0.5) : null;

  const a = AVATARS[selected];
  const st = stateOf(selected);
  const reqs = avatarRequirements(state, a).map((r) => requirementStatus(state, r, now));
  const select = (i: number) => setSelected(i);
  const onKey = (i: number) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i); }
    if (e.key === 'ArrowRight' && i < AVATARS.length - 1) select(i + 1);
    if (e.key === 'ArrowLeft' && i > 0) select(i - 1);
  };

  return (
    <section className={`panel hero-path${fold.cls}`} aria-labelledby="path-h" data-tour="ladder">
      <header className="panel-head">
        <div className="with-info">
          <h3 id="path-h">Camino del héroe</h3>
          <InfoTip label="Cómo se sube de avatar"><p>Requisitos iguales para todos. Al cumplirlos, {DEFAULT_GUIDE} te espera para el ritual y ganas un aro más épico.</p></InfoTip>
        </div>
        <span className="count mono">{info.index + 1}/{AVATARS.length}</span>{fold.button}</header>
      <div className="path-scroll" ref={scroller}>
        <svg className="path-map" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Camino del héroe: 10 avatares hasta la cima">
          <defs>
            <linearGradient id="pm-sky" x1="0" y1="0" x2="0" y2="1">
              <stop className="ps-1" offset="0%" stopColor="color-mix(in srgb, var(--c3) 22%, #07070c)" /><stop className="ps-m" offset="50%" stopColor="color-mix(in srgb, var(--c3) 11%, #07070c)" /><stop className="ps-2" offset="100%" stopColor="#07070c" />
            </linearGradient>
            <linearGradient id="pm-far" x1="0" y1="0" x2="0" y2="1">
              <stop className="pf-1" offset="0%" stopColor="color-mix(in srgb, var(--c3) 30%, #14141f)" /><stop className="pf-2" offset="100%" stopColor="#0d0d16" />
            </linearGradient>
            <linearGradient id="pm-midg" x1="0" y1="0" x2="0" y2="1">
              <stop className="pg-1" offset="0%" stopColor="#14141f" /><stop className="pg-2" offset="75%" stopColor="#0d0d16" />
            </linearGradient>
            <radialGradient id="pm-ray" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="190">
              <stop offset="15%" stopColor="#fff" stopOpacity="0.55" /><stop offset="100%" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="pm-near" x1="0" y1="0" x2="0" y2="1">
              <stop className="pn-1" offset="0%" stopColor="color-mix(in srgb, var(--c2) 18%, #191924)" /><stop className="pn-2" offset="100%" stopColor="#0a0a10" />
            </linearGradient>
            <linearGradient id="pm-walk" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--c3)" /><stop offset="50%" stopColor="var(--c1)" /><stop offset="100%" stopColor="var(--c2)" />
            </linearGradient>
            <radialGradient id="pm-summit">
              <stop offset="0%" stopColor="#fff6c8" stopOpacity="0.9" /><stop offset="100%" stopColor="var(--c1)" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="pm-moon-halo">
              <stop className="mh-1" offset="0%" stopColor="#fff8e6" stopOpacity="0.28" /><stop offset="100%" stopColor="#fff8e6" stopOpacity="0" />
            </radialGradient>
            <mask id="pm-moon-cut">
              <circle cx={120} cy={74} r={20} fill="#fff" />
              <circle cx={130} cy={67} r={17} fill="#000" />
            </mask>
          </defs>
          <rect width={W} height={H} fill="url(#pm-sky)" />
          {Array.from({ length: 70 }, (_, i) => (
            <circle key={i} className={i % 9 === 0 ? 'pm-star big' : 'pm-star'} cx={(i * 263 + (i % 3) * 41) % W} cy={(i * 97) % 230} r={i % 9 === 0 ? 2 : i % 5 ? 0.9 : 1.5} style={{ animationDelay: `${(i % 11) * 0.37}s`, animationDuration: `${2.4 + (i % 5) * 0.7}s` }} />
          ))}
          <circle cx={120} cy={74} r={70} fill="url(#pm-moon-halo)" className="pm-moon-halo" />
          <circle cx={120} cy={74} r={20} className="pm-moon" mask="url(#pm-moon-cut)" />
          <ShootingStars gid="pm-shoot" W={W} H={H} n={3} len={90} />
          <g className="pm-rays" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <path key={i} d="M0 0 L-9 -190 L9 -190 Z" transform={`rotate(${i * 36})`} />
            ))}
          </g>
          <circle cx={938} cy={58} r={120} fill="url(#pm-summit)" className="pm-summit" />
          <Clouds W={W} rows={[{ y: 128, s: 1.5, dur: 110, o: 0.07 }, { y: 178, s: 1, dur: 80, o: 0.06 }, { y: 96, s: 0.8, dur: 140, o: 0.05 }]} />
          <path d={ridge(FAR)} fill="url(#pm-far)" />
          <path className="pm-shade" d={shade(FAR)} />
          <path className="pm-snow" d={snow(FAR)} />
          <Birds W={W} y={150} n={3} dur={40} delay={3} />
          <Birds W={W} y={235} n={2} dur={52} delay={24} s={0.8} />
          <Clouds W={W} rows={[{ y: 236, s: 2.2, dur: 150, o: 0.06 }, { y: 200, s: 1.2, dur: 95, o: 0.05 }]} />
          <Mist gid="pm-mist-far" W={W} bands={[{ y: 285, h: 26, o: 0.09 }]} />
          <path className="pm-mid" d={ridge(MID)} fill="url(#pm-midg)" />
          <path className="pm-shade mid" d={shade(MID)} />
          <Mist gid="pm-mist-mid" W={W} bands={[{ y: 352, h: 34, o: 0.05 }]} />
          <path d={ridge(NEAR)} fill="url(#pm-near)" />
          <path className="pm-shade near" d={shade(NEAR)} />
          <Mist gid="pm-mist" W={W} bands={[{ y: 430, h: 46, o: 0.12 }, { y: 360, h: 30, o: 0.07 }]} />
          <g className="pm-motes" aria-hidden="true">
            {Array.from({ length: 9 }, (_, i) => (
              <circle key={i} cx={60 + ((i * 113) % 900)} cy={455} r={i % 3 ? 1.4 : 2} style={{ animationDuration: `${7 + (i % 4) * 1.8}s`, animationDelay: `${-i * 1.3}s` }} />
            ))}
          </g>

          <path className="pm-trail" d={smooth(STOPS)} />
          <path className="pm-walked" d={smooth(walked)} stroke="url(#pm-walk)" pathLength={1} />
          {/* Luz que sube por el tramo recorrido y una chispa que lo recorre hasta donde estás */}
          <path className="pm-flow" d={smooth(walked)} pathLength={1} />
          {walked.length > 1 && (
            <circle className="pm-spark" r={6}>
              <animateMotion dur="3.6s" repeatCount="indefinite" path={smooth(walked)} keyPoints="0;1;1" keyTimes="0;0.8;1" calcMode="linear" />
            </circle>
          )}
          {info.next && (
            <path className="pm-next" d={smooth([walked[walked.length - 1], STOPS[info.index + 1]])} />
          )}

          {gate && (
            <g className="path-gate" transform={`translate(${gate[0] - 30} ${gate[1] - 58})`} onClick={() => select(rival.index)} aria-hidden="true">
              <Warrior tier={rival.index} photo={state.profile?.photo} label={initialOf(state.profile?.name)} spectral flip size={60} />
            </g>
          )}
          {AVATARS.map((av, i) => {
            const s = stateOf(i);
            const [x, y] = STOPS[i];
            const big = s === 'current';
            const size = big ? 104 : s === 'next' ? 84 : 70;
            const ready = s === 'next' && info.ready;
            return (
              <g
                key={av.id} className={`path-node ${s}${ready ? ' ready' : ''}${selected === i ? ' sel' : ''}`} role="button" tabIndex={0}
                aria-label={`${av.name}: ${s === 'past' ? 'superado' : s === 'current' ? 'tu avatar actual' : ready ? 'ritual disponible' : 'bloqueado'}`}
                aria-pressed={selected === i} onClick={() => select(i)} onKeyDown={onKey(i)}
              >
                {(selected === i || ready) && <circle className="node-halo" cx={x} cy={y} r={size / 2 + 8} />}
                <g className="node-float" style={{ animationDelay: `${-i * 0.37}s` }}>
                  <svg x={x - size / 2} y={y - size / 2} width={size} height={size} viewBox="0 0 200 200" overflow="visible">
                    <AvatarPortrait tier={i} photo={s === 'current' ? state.profile?.photo : undefined} label={s === 'current' ? initialOf(state.profile?.name) : undefined} icon={s === 'current' ? undefined : av.icon} size={200} dim={s === 'locked'} title={av.name} />
                  </svg>
                </g>
                {s === 'locked' && <Icon name="lock" x={x + size / 2 - 17} y={y + size / 2 - 22} size={18} className="node-lock" />}
                {i === AVATARS.length - 1
                  ? <text x={x - size / 2 - 8} y={y + 6} className="node-name" textAnchor="end">{av.name}</text>
                  : <text x={x} y={y + size / 2 + 20} className="node-name" textAnchor="middle">{av.name}</text>}
              </g>
            );
          })}
        </svg>
      </div>

      <div className={`path-detail ${st}`} aria-live="polite">
        <div className="path-detail-head">
          <span className="path-detail-icon" aria-hidden="true"><Icon name={a.icon} /></span>
          <div>
            <h4 className="path-detail-name">{a.name}</h4>
            <p className="rung-motto">«{a.motto}»</p>
          </div>
          <span className="path-detail-state small-text">
            {st === 'past' ? 'Superado' : st === 'current' ? 'Tu avatar actual' : st === 'next' ? (info.ready ? 'Ritual disponible' : `${reqs.filter((r) => r.met).length}/${reqs.length} requisitos`) : 'Más adelante'}
          </span>
        </div>
        {reqs.length === 0 ? <p className="muted small-text">Punto de partida.</p> : (
          <ul className="path-reqs">
            {reqs.map((r, j) => (
              <li key={j} className={r.met ? 'met' : ''}>
                <span className="path-req-label"><Icon name={r.met ? 'check' : 'target'} className={r.met ? 'req-ico met' : 'req-ico'} /> {r.label}</span>
                <span className="path-req-bar" aria-hidden="true"><span style={{ width: `${Math.floor(r.progress * 100)}%` }} /></span>
              </li>
            ))}
          </ul>
        )}
        {selected === rival.index && info.next && <ReflectionGate state={state} now={now} />}
        {st === 'next' && info.ready && <RitualCTA state={state} now={now} />}
      </div>
    </section>
  );
}
