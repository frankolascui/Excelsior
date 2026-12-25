// Dibujo de las mascotas: un mismo cuerpo (cabeza grande y ojos vivos) con las piezas de cada especie.
// Huevo → cría → adulta → mítica: crece, le salen alas o cola y, al final, luz propia.
import { useId, type CSSProperties, type ReactNode } from 'react';
import type { PetId, Stage } from './pets';
import './pet-art.css';

interface Look { body: string; dark: string; belly: string; accent: string; eye: string }
const LOOK: Record<PetId, Look> = {
  buho: { body: '#8e7bd6', dark: '#4b3b8f', belly: '#e9defc', accent: '#ffc94d', eye: '#ffcf3f' },
  lobo: { body: '#7f93ad', dark: '#3f4d66', belly: '#e8eef6', accent: '#ff5d6c', eye: '#7fe3ff' },
  grifo: { body: '#d99a45', dark: '#80501a', belly: '#fff1d2', accent: '#fff4dc', eye: '#3fb8ff' },
  dragon: { body: '#3fb98a', dark: '#14614a', belly: '#d9f7c9', accent: '#ffb13d', eye: '#ffdf3f' },
  pegaso: { body: '#eef1ff', dark: '#8f9bd0', belly: '#ffffff', accent: '#9ec5ff', eye: '#6d7cff' },
  fenix: { body: '#ff7a3a', dark: '#b3260d', belly: '#ffe08a', accent: '#ffd23f', eye: '#fff2a8' },
};

const STROKE = 3;

function Eyes({ look, y = 78, gap = 19, r = 10, sleepy }: { look: Look; y?: number; gap?: number; r?: number; sleepy: boolean }) {
  if (sleepy) return (
    <g fill="none" stroke="#1b1730" strokeWidth={3.4} strokeLinecap="round">
      <path d={`M${100 - gap - 8} ${y} q8 6 16 0`} /><path d={`M${100 + gap - 8} ${y} q8 6 16 0`} />
    </g>
  );
  return (
    <g className="pet-eyes">
      {[-1, 1].map((k) => (
        <g key={k}>
          <circle cx={100 + k * gap} cy={y} r={r} fill="#1b1730" />
          <circle cx={100 + k * gap} cy={y + 1} r={r * 0.78} fill={look.eye} />
          <circle cx={100 + k * gap} cy={y + 1} r={r * 0.45} fill="#1b1730" />
          <circle cx={100 + k * gap - r * 0.32} cy={y - r * 0.36} r={r * 0.3} fill="#fff" />
        </g>
      ))}
    </g>
  );
}

/** Ala vista de frente; k = −1 izquierda, 1 derecha. */
function Wing({ k, fill, line, big }: { k: number; fill: string; line: string; big: boolean }) {
  const s = big ? 1.28 : 0.86;
  return (
    <g transform={`translate(${100 + k * 34} 118) scale(${k * s} ${s})`}>
      <g className="pet-wing">
        <path d="M0 0 C10 -34 34 -46 58 -44 C54 -34 56 -30 52 -24 C50 -18 50 -14 45 -10 C42 -4 40 0 34 2 C28 14 10 16 0 12Z" fill={fill} stroke={line} strokeWidth={STROKE / s} strokeLinejoin="round" />
        <path d="M10 -2 C22 -14 34 -20 50 -25 M10 6 C22 -2 32 -6 43 -10" fill="none" stroke={line} strokeWidth={2 / s} strokeLinecap="round" opacity={0.6} />
      </g>
    </g>
  );
}
function BatWing({ k, fill, line, big }: { k: number; fill: string; line: string; big: boolean }) {
  const s = big ? 1.28 : 0.82;
  return (
    <g transform={`translate(${100 + k * 34} 118) scale(${k * s} ${s})`}>
      <g className="pet-wing">
        <path d="M0 0 C8 -30 22 -46 54 -54 C52 -40 56 -30 62 -22 C52 -24 46 -20 44 -10 C36 -16 28 -12 26 0 C18 -4 8 2 0 12Z" fill={fill} stroke={line} strokeWidth={STROKE / s} strokeLinejoin="round" />
        <path d="M4 -2 L52 -52 M8 0 L43 -11" fill="none" stroke={line} strokeWidth={2 / s} opacity={0.55} />
      </g>
    </g>
  );
}

const Beak = ({ fill, line, w = 9 }: { fill: string; line: string; w?: number }) => (
  <path d={`M${100 - w} 86 Q100 80 ${100 + w} 86 Q${100 + w * 0.4} 100 100 104 Q${100 - w * 0.4} 100 ${100 - w} 86Z`} fill={fill} stroke={line} strokeWidth={2.4} strokeLinejoin="round" />
);

/** Lo propio de cada especie: detrás, orejas/crestas y cara. */
function parts(id: PetId, l: Look, stage: Stage): { back?: ReactNode; top?: ReactNode; face: ReactNode; belly?: ReactNode } {
  const big = stage >= 2;
  const s = { stroke: l.dark, strokeWidth: STROKE, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  if (id === 'buho') return {
    back: <><Wing k={-1} fill={l.body} line={l.dark} big={big} /><Wing k={1} fill={l.body} line={l.dark} big={big} /></>,
    top: <path d="M58 56 L52 22 L78 40 M142 56 L148 22 L122 40" fill={l.body} {...s} />,
    face: <><ellipse cx={81} cy={78} rx={21} ry={20} fill={l.belly} /><ellipse cx={119} cy={78} rx={21} ry={20} fill={l.belly} /><Beak fill={l.accent} line={l.dark} w={7} /></>,
    belly: <path d="M86 132 q7 7 14 0 q7 7 14 0 M90 146 q5 6 10 0 q5 6 10 0" fill="none" stroke={l.body} strokeWidth={3} strokeLinecap="round" />,
  };
  if (id === 'lobo') return {
    back: <path d={big ? 'M134 150 C172 152 182 120 166 98 C164 114 152 118 146 130Z' : 'M132 150 C158 152 164 132 154 116 C152 128 144 130 138 136Z'} fill={l.body} {...s} className="pet-tail" />,
    top: <><path d="M60 60 L54 18 L86 42Z M140 60 L146 18 L114 42Z" fill={l.body} {...s} /><path d="M64 50 L61 30 L77 43Z M136 50 L139 30 L123 43Z" fill={l.belly} /></>,
    face: <><path d="M62 86 Q74 76 100 90 Q126 76 138 86 Q132 118 100 120 Q68 118 62 86Z" fill={l.belly} /><ellipse cx={100} cy={96} rx={7} ry={5} fill="#1b1730" /><path d="M100 101 V106 M100 106 Q93 112 88 106 M100 106 Q107 112 112 106" fill="none" stroke="#1b1730" strokeWidth={2.6} strokeLinecap="round" /></>,
    belly: big ? <path d="M70 118 Q100 134 130 118 L126 130 Q100 144 74 130Z" fill={l.accent} stroke={l.dark} strokeWidth={2.4} /> : undefined,
  };
  if (id === 'grifo') return {
    back: <><path d="M134 154 C166 154 170 130 160 116" fill="none" stroke={l.dark} strokeWidth={9} strokeLinecap="round" /><path d="M134 154 C166 154 170 130 160 116" fill="none" stroke={l.body} strokeWidth={4.5} strokeLinecap="round" /><circle cx={160} cy={113} r={7} fill={l.dark} /><Wing k={-1} fill={l.accent} line={l.dark} big={big} /><Wing k={1} fill={l.accent} line={l.dark} big={big} /></>,
    top: <path d="M64 50 L60 20 L82 38 M136 50 L140 20 L118 38 M90 36 L100 16 L110 36" fill={l.accent} {...s} />,
    face: <><path d="M58 78 Q60 44 100 42 Q140 44 142 78 Q128 96 100 96 Q72 96 58 78Z" fill={l.accent} opacity={0.9} /><Beak fill="#ffb52e" line={l.dark} w={11} /></>,
  };
  if (id === 'dragon') return {
    back: <><BatWing k={-1} fill={l.accent} line={l.dark} big={big} /><BatWing k={1} fill={l.accent} line={l.dark} big={big} /><path d="M132 154 C168 158 176 132 160 118 L172 112 L156 104 L152 122 C158 134 150 142 134 140Z" fill={l.body} {...s} /></>,
    top: <><path d="M66 48 C58 34 60 22 66 14 C70 26 78 30 86 38Z M134 48 C142 34 140 22 134 14 C130 26 122 30 114 38Z" fill={l.belly} {...s} />{big && <path d="M92 36 L100 20 L108 36Z" fill={l.accent} {...s} />}</>,
    face: <><ellipse cx={100} cy={98} rx={25} ry={16} fill={l.belly} /><circle cx={92} cy={93} r={2.4} fill={l.dark} /><circle cx={108} cy={93} r={2.4} fill={l.dark} /><path d="M84 102 Q100 114 116 102" fill="none" stroke={l.dark} strokeWidth={2.8} strokeLinecap="round" /><path d="M89 105 L92 111 L95 107Z" fill="#fff" /></>,
    belly: <path d="M84 134 H116 M86 146 H114" stroke={l.body} strokeWidth={3} opacity={0.5} />,
  };
  if (id === 'pegaso') return {
    back: <><path d="M132 152 C160 156 172 142 170 120 C162 130 152 130 142 132Z" fill={l.accent} {...s} className="pet-tail" /><Wing k={-1} fill="#fff" line={l.dark} big={big} /><Wing k={1} fill="#fff" line={l.dark} big={big} /></>,
    top: <><path d="M66 52 L60 24 L84 42Z M134 52 L140 24 L116 42Z" fill={l.body} {...s} /><path d="M80 40 C84 16 116 16 120 40 C116 34 112 46 106 40 C104 52 92 52 92 40 C88 46 84 36 80 40Z" fill={l.accent} {...s} /></>,
    face: <><ellipse cx={100} cy={100} rx={24} ry={16} fill="#ffe9ee" stroke={l.dark} strokeWidth={2} /><circle cx={91} cy={98} r={2.6} fill={l.dark} /><circle cx={109} cy={98} r={2.6} fill={l.dark} /><path d="M92 107 Q100 112 108 107" fill="none" stroke={l.dark} strokeWidth={2.4} strokeLinecap="round" /></>,
  };
  return {
    back: <><path d="M92 158 C70 186 78 192 84 196 C92 180 98 184 100 198 C104 184 110 180 116 196 C124 190 128 186 108 158Z" fill={l.accent} {...s} className="pet-tail" /><Wing k={-1} fill={l.body} line={l.dark} big={big} /><Wing k={1} fill={l.body} line={l.dark} big={big} /></>,
    top: <path d="M84 42 C78 26 82 16 90 8 C90 18 96 20 100 6 C106 18 110 18 112 8 C120 18 120 28 116 42Z" fill={l.accent} {...s} className="pet-crest" />,
    face: <><path d="M64 80 Q82 62 100 74 Q118 62 136 80 Q126 104 100 106 Q74 104 64 80Z" fill={l.belly} /><Beak fill="#ffb52e" line={l.dark} /></>,
    belly: <path d="M88 134 q12 10 24 0 M92 146 q8 7 16 0" fill="none" stroke={l.accent} strokeWidth={3.4} strokeLinecap="round" />,
  };
}

function Egg({ l, crack }: { l: Look; crack: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <g className="pet-egg">
      <defs><clipPath id={id}><path d="M100 34 C140 34 160 92 160 122 C160 158 132 178 100 178 C68 178 40 158 40 122 C40 92 60 34 100 34Z" /></clipPath></defs>
      <g clipPath={`url(#${id})`}>
        <rect x={30} y={24} width={140} height={160} fill={l.belly} />
        <path d="M30 118 L52 100 L76 122 L100 98 L124 122 L148 100 L170 118 V150 L148 134 L124 154 L100 132 L76 154 L52 134 L30 150Z" fill={l.body} />
        <circle cx={78} cy={74} r={9} fill={l.accent} /><circle cx={122} cy={66} r={6} fill={l.accent} /><circle cx={112} cy={90} r={4} fill={l.body} />
        <path d="M30 24 H66 C44 70 44 140 74 184 H30Z" fill="#fff" opacity={0.22} />
        <path d="M170 24 V184 H120 C156 160 160 90 134 40Z" fill={l.dark} opacity={0.22} />
      </g>
      <path d="M100 34 C140 34 160 92 160 122 C160 158 132 178 100 178 C68 178 40 158 40 122 C40 92 60 34 100 34Z" fill="none" stroke={l.dark} strokeWidth={STROKE + 0.6} />
      {crack >= 0.5 && <path d="M100 34 L94 54 L108 64 L98 82 L112 92" fill="none" stroke={l.dark} strokeWidth={3.4} strokeLinejoin="round" strokeLinecap="round" />}
    </g>
  );
}

export function PetArt({ id, stage, size = 96, hungry = false, crack = 0, silhouette = false, title }: {
  id: PetId; stage: Stage; size?: number; hungry?: boolean; crack?: number; silhouette?: boolean; title?: string;
}) {
  const l = LOOK[id];
  const p = parts(id, l, stage);
  const k = stage === 1 ? 0.8 : 1;
  return (
    <svg className={`pet-art stage-${stage}${hungry ? ' hungry' : ''}${silhouette ? ' silhouette' : ''}`} viewBox="0 0 200 200" width={size} height={size}
      role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} style={{ '--pet': l.accent } as CSSProperties}>
      {stage === 3 && !silhouette && <g className="pet-aura"><circle cx={100} cy={102} r={88} fill={l.accent} opacity={0.16} /><circle cx={100} cy={102} r={68} fill={l.accent} opacity={0.18} /></g>}
      <ellipse cx={100} cy={184} rx={stage === 0 ? 46 : 50 * k} ry={7} fill="#000" opacity={0.28} />
      {stage === 0 ? <Egg l={l} crack={crack} /> : (
        <g transform={`translate(${100 - 100 * k} ${182 - 182 * k}) scale(${k})`}>
          <g className="pet-body">
            {p.back}
            <path d="M66 176 C52 150 62 112 100 112 C138 112 148 150 134 176 C124 184 76 184 66 176Z" fill={l.body} stroke={l.dark} strokeWidth={STROKE} />
            <path d="M80 176 C72 154 80 124 100 124 C120 124 128 154 120 176 C112 181 88 181 80 176Z" fill={l.belly} />
            {p.belly}
            <path d="M72 180 q8 -9 18 0 M110 180 q8 -9 18 0" fill={l.accent} stroke={l.dark} strokeWidth={2.6} strokeLinecap="round" />
            {p.top}
            <path d="M54 80 C54 48 76 36 100 36 C124 36 146 48 146 80 C146 108 126 122 100 122 C74 122 54 108 54 80Z" fill={l.body} stroke={l.dark} strokeWidth={STROKE} />
            <path d="M66 62 C72 48 88 43 98 43" fill="none" stroke="#fff" strokeWidth={5} strokeLinecap="round" opacity={0.35} />
            {p.face}
            <Eyes look={l} y={id === 'lobo' ? 72 : 76} sleepy={hungry} />
            {stage === 3 && <path d="M78 36 L74 14 L88 24 L100 8 L112 24 L126 14 L122 36 Q100 28 78 36Z" fill="#ffd34d" stroke="#8a5a08" strokeWidth={2.6} strokeLinejoin="round" />}
          </g>
        </g>
      )}
    </svg>
  );
}
