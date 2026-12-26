// Escenarios de batalla: cielo con luz viva, silueta del lugar, suelo agrietado, ascuas y rayos.
// El coliseo es el de los duelos; cada saga de bosses pelea en el suyo. Todo es SVG y CSS: sin imágenes que cargar.
import { useId, type CSSProperties } from 'react';
import './battle.css';

export type Place = 'coliseo' | 'heroe' | 'inframundo' | 'ingenio' | 'odisea' | 'primordial';

const W = 1200;
const H = 420;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Reparto fijo «al azar», para que la escena no cambie en cada pintado. */
const rnd = (i: number, k = 1) => ((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1 + 1) % 1;

/** Un piso de arcos con su público: cabezas en sombra y alguna antorcha. */
function Tier({ y, h, bow, arches, cls }: { y: number; h: number; bow: number; arches: number; cls: string }) {
  const step = W / arches;
  const top = (x: number) => y + bow * Math.sin((Math.PI * x) / W) * -1;
  return (
    <g className={cls}>
      <path className="bb-wall" d={`M0 ${y} Q${W / 2} ${y - bow * 1.9} ${W} ${y} V${H} H0Z`} />
      <path className="bb-edge" d={`M0 ${y} Q${W / 2} ${y - bow * 1.9} ${W} ${y}`} />
      {/* el público salta en tres grupos: moverlos uno a uno costaría mucho en el móvil */}
      {[0, 1, 2].map((g) => (
        <g key={g} className="bb-head" style={{ animationDelay: `${-g * 0.6}s` }}>
          {range(Math.floor(arches * 3.4)).filter((i) => i % 3 === g).map((i) => {
            const x = (i + 0.5) * (W / (arches * 3.4));
            return <circle key={i} cx={x} cy={top(x) - 1 - rnd(i, h) * 5} r={5 + rnd(i, 3) * 2.4} />;
          })}
        </g>
      ))}
      {range(arches).map((i) => {
        const x = (i + 0.5) * step;
        const w = step * 0.52;
        const t = top(x) + 22;
        return <path key={i} className="bb-hole" d={`M${x - w / 2} ${t + h} V${t + w / 2} a${w / 2} ${w / 2} 0 0 1 ${w} 0 V${t + h}Z`} />;
      })}
    </g>
  );
}

function Torch({ x, y, s = 1, delay = 0 }: { x: number; y: number; s?: number; delay?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle className="bb-glow" r="46" cy="-14" style={{ animationDelay: `${delay}s` }} />
      <path className="bb-dark" d="M-11 0 H11 L6 12 H3 V60 H-3 V12 H-6Z" />
      <path className="bb-fire" d="M0 2 C-15 -2 -11 -20 -2 -40 C2 -26 13 -22 11 -8 C10 0 5 2 0 2Z" style={{ animationDelay: `${delay}s` }} />
      <path className="bb-fire hot" d="M0 1 C-7 -2 -5 -12 0 -22 C4 -13 6 -10 5 -4 C4 0 2 1 0 1Z" style={{ animationDelay: `${delay - 0.3}s` }} />
    </g>
  );
}

const Banner = ({ x, y, side, h = 120 }: { x: number; y: number; side: 'me' | 'rival'; h?: number }) => (
  <g className={`bb-banner ${side}`} transform={`translate(${x} ${y})`}>
    <path className="bb-dark" d="M-27 -6 H27 V0 H-27Z" />
    <path className="bb-cloth" d={`M-22 0 H22 V${h} L0 ${h - 20} L-22 ${h}Z`} />
    <path className="bb-mark" d={`M0 ${h * 0.24} L10 ${h * 0.42} L0 ${h * 0.6} L-10 ${h * 0.42}Z`} />
  </g>
);

const Column = ({ x, y, s, broken }: { x: number; y: number; s: number; broken?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path className="bb-dark" d={broken ? 'M-18 0 V-92 L-8 -104 L2 -90 L11 -108 L18 -96 V0Z' : 'M-18 0 V-170 H18 V0Z'} />
    {!broken && <path className="bb-dark" d="M-28 -184 H28 L22 -168 H-22Z" />}
    <path className="bb-dark" d="M-27 -10 H27 V2 H-27Z" />
    <path className="bb-line" d={broken ? 'M-9 -4 V-92 M0 -4 V-84 M9 -4 V-92' : 'M-9 -14 V-164 M0 -14 V-164 M9 -14 V-164'} />
  </g>
);

function Scenery({ place }: { place: Place }) {
  if (place === 'heroe') return (
    <>
      <path className="bb-far" d="M0 300 L120 190 L210 250 L330 130 L450 240 L560 170 L690 260 L830 120 L950 230 L1060 160 L1200 260 V420 H0Z" />
      <g className="bb-near"><path className="bb-wall" d="M330 214 L600 128 L870 214 V232 H330Z" /><path className="bb-wall" d="M352 232 H848 V246 H352Z M340 336 H860 V360 H340Z" />{range(7).map((i) => <path key={i} className="bb-wall" d={`M${372 + i * 70} 246 h32 v90 h-32z`} />)}</g>
      <Column x={110} y={372} s={1.25} /><Column x={1094} y={376} s={1.3} broken />
    </>
  );
  if (place === 'inframundo') return (
    <>
      <path className="bb-far" d={`M0 0 H1200 V150 ${range(16).map((i) => `L${1200 - i * 75 - 20} ${70 + rnd(i) * 130} L${1200 - i * 75 - 75} ${40 + rnd(i, 4) * 40}`).join(' ')} V0Z`} />
      <path className="bb-near" d="M0 210 L90 170 L170 260 L250 236 L330 330 H0Z M1200 190 L1090 160 L1030 250 L950 240 L880 330 H1200Z" />
      <path className="bb-lava" d="M0 330 Q300 306 600 326 T1200 322 V356 Q900 344 600 356 T0 356Z" />
      <Torch x={150} y={300} s={1.2} /><Torch x={1050} y={296} s={1.2} delay={-0.7} />
    </>
  );
  if (place === 'ingenio') return (
    <>
      <path className="bb-far" d="M0 320 L180 190 L300 280 L470 90 L520 104 L560 88 L770 300 L900 220 L1200 320 V420 H0Z" />
      <path className="bb-lava" d="M494 100 L520 108 L548 98 L536 170 L556 230 L520 300 L512 220 L496 170Z" />
      <path className="bb-near" d="M0 340 L160 240 L320 340Z M880 340 L1040 226 L1200 340Z" />
      <Column x={96} y={376} s={1.2} broken /><Column x={1112} y={376} s={1.2} />
    </>
  );
  if (place === 'odisea') return (
    <>
      <path className="bb-far" d="M0 250 L70 90 L130 130 L170 60 L230 260Z M1200 270 L1130 80 L1080 120 L1020 40 L950 270Z" />
      {[0, 1, 2].map((r) => <path key={r} className={`bb-wave w${r}`} d={`M-120 ${288 + r * 26} ${range(13).map(() => `q${30} ${-26 + r * 4} 60 -6 q18 10 60 6`).join(' ')} V430 H-120Z`} />)}
    </>
  );
  if (place === 'primordial') return (
    <>
      <g className="bb-vortex">{range(5).map((i) => <ellipse key={i} cx="600" cy="150" rx={90 + i * 74} ry={34 + i * 26} style={{ opacity: 0.85 - i * 0.14 }} transform={`rotate(${-14 + i * 6} 600 150)`} />)}</g>
      {range(9).map((i) => <path key={i} className="bb-near bb-rock" style={{ animationDelay: `${-i}s` }} d={`M${60 + i * 136} ${110 + rnd(i) * 150} l${22 + rnd(i, 2) * 26} -16 l22 18 l-12 ${26 + rnd(i, 5) * 30} l-24 10z`} />)}
    </>
  );
  return (
    <>
      <Tier y={150} h={64} bow={34} arches={17} cls="bb-far" />
      <Tier y={248} h={76} bow={26} arches={13} cls="bb-near" />
      <Banner x={330} y={226} side="me" /><Banner x={870} y={226} side="rival" />
      <Banner x={120} y={238} side="me" h={104} /><Banner x={1080} y={238} side="rival" h={104} />
      <Torch x={225} y={262} /><Torch x={975} y={262} delay={-0.5} /><Torch x={455} y={246} s={0.8} delay={-0.9} /><Torch x={745} y={246} s={0.8} delay={-0.2} />
    </>
  );
}

export function BattleBackdrop({ place = 'coliseo', embers = 16, storm = true }: { place?: Place; embers?: number; storm?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <span className={`bb bb-${place}`} aria-hidden="true">
      <span className="bb-rays" />
      <svg className="bb-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        <defs>
          <radialGradient id={`${id}o`}><stop offset="0" className="bb-o1" /><stop offset=".62" className="bb-o2" /><stop offset="1" className="bb-o3" /></radialGradient>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="bb-g1" /><stop offset="1" className="bb-g2" /></linearGradient>
        </defs>
        <circle className="bb-halo" cx={W / 2} cy="128" r="230" fill={`url(#${id}o)`} />
        <circle className="bb-orb" cx={W / 2} cy="128" r="84" />
        <g className="bb-clouds">
          {range(9).map((i) => <ellipse key={i} cx={60 + i * 140} cy={16 + rnd(i) * 58} rx={110 + rnd(i, 2) * 70} ry={18 + rnd(i, 3) * 16} style={{ animationDelay: `${-i * 2.3}s` }} />)}
        </g>
        {storm && <g className="bb-bolts">
          <path d="M214 0 L184 70 L216 78 L168 156 L196 160 L150 236" /><path d="M986 0 L1012 58 L984 72 L1030 140 L1004 150 L1048 222" />
        </g>}
        <Scenery place={place} />
        <path d={`M0 ${H - 82} Q${W / 2} ${H - 118} ${W} ${H - 82} V${H} H0Z`} fill={`url(#${id}g)`} />
        <path className="bb-cracks" d="M600 330 L560 352 L500 356 L440 384 M560 352 L540 390 L490 416 M600 330 L650 350 L730 352 L790 380 M650 350 L668 392 L720 418 M600 330 L604 372 L586 418" />
      </svg>
      <span className="bb-fog" />
      {range(embers).map((i) => (
        <i key={i} className="bb-ember" style={{ '--x': `${rnd(i) * 100}%`, '--s': `${2 + rnd(i, 2) * 3.4}px`, '--dx': `${(rnd(i, 3) - 0.5) * 90}px`, animationDuration: `${4 + rnd(i, 4) * 5}s`, animationDelay: `${-rnd(i, 5) * 9}s` } as CSSProperties} />
      ))}
      <span className="bb-vignette" />
    </span>
  );
}
