// El guerrero de los duelos: un hoplita de perfil con tu retrato en el escudo. El Reflejo es el mismo, hecho de luz.
import { useId } from 'react';
import { AvatarPortrait } from './portrait';
import './battle.css';

// [luz, medio, sombra] del metal según lo avanzado del título
const METAL = [
  ['#d8b58a', '#94653c', '#432a15'], ['#d9dee6', '#838b98', '#30353f'], ['#ffffff', '#aeb9c9', '#465064'], ['#ffdca8', '#b57a38', '#4b2d0f'],
  ['#ffffff', '#c2ccda', '#525d70'], ['#ffe9b0', '#c0892f', '#523407'], ['#8d94a1', '#41464f', '#14161a'], ['#fff3b8', '#eeb02f', '#6e4204'],
  ['#f2fcff', '#8fcfee', '#1c5580'], ['#fff8d6', '#f4c04a', '#7a4a08'],
];

export type Pose = 'idle' | 'win' | 'fallen';

/** `rage`: el Reflejo en su segunda fase, al rojo. `aura`: llama de poder detrás. */
export function Warrior({ tier, photo, label, spectral = false, rage = false, aura = false, flip = false, size = 200, pose = 'idle' }: {
  tier: number; photo?: string; label?: string; spectral?: boolean; rage?: boolean; aura?: boolean; flip?: boolean; size?: number; pose?: Pose;
}) {
  const id = useId().replace(/:/g, '');
  const u = (n: string) => `url(#${id}${n})`;
  const m = rage ? ['#fff3d0', '#ff7a45', '#7d0f22'] : spectral ? ['#ffffff', '#8fc4ff', '#28408f'] : METAL[Math.max(0, Math.min(9, tier))];
  const line = rage ? '#3d0714' : spectral ? '#1b2a6b' : '#17101c';
  const skin = rage ? '#ffc29a' : spectral ? '#bfe0ff' : '#c98d62';
  const cloth = rage ? '#ff3b3b' : spectral ? '#5f8bff' : 'var(--c2)';
  const clothDark = rage ? '#7d0b2c' : spectral ? '#2f3fae' : 'var(--c3)';
  const light = rage ? '#ffd84a' : '#d8f1ff';
  const s = { stroke: line, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  return (
    <svg className={`warrior pose-${pose}${spectral ? ' spectral' : ''}${rage ? ' rage' : ''}`} viewBox="0 0 240 260" width={size} height={(size * 260) / 240} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={m[0]} /><stop offset=".5" stopColor={m[1]} /><stop offset="1" stopColor={m[2]} /></linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={cloth} /><stop offset="1" stopColor={clothDark} /></linearGradient>
      </defs>
      <ellipse cx="118" cy="248" rx="74" ry="9" fill={spectral ? '#7fb4ff' : '#000'} opacity={spectral ? 0.35 : 0.4} />
      {aura && (
        <g className="w-aura" fill={rage ? '#ff5a2b' : spectral ? '#7fb8ff' : 'var(--c1)'}>
          <path d="M120 250 C40 246 26 190 44 142 C48 164 60 166 60 150 C54 108 82 84 78 38 C98 58 98 84 106 92 C112 62 128 48 122 4 C152 34 146 70 156 88 C164 76 164 60 160 46 C190 76 186 116 184 138 C194 134 196 124 196 116 C218 164 204 246 120 250Z" />
          <path className="in" d="M120 250 C66 246 58 204 70 168 C76 182 84 180 84 168 C82 134 104 118 102 84 C118 100 118 120 124 126 C132 108 138 98 136 74 C156 102 152 130 158 144 C164 140 166 132 166 126 C184 170 176 246 120 250Z" />
        </g>
      )}
      <g transform={flip ? 'translate(240 0) scale(-1 1)' : undefined}>
        <g className="w-body">
          {/* capa */}
          <path className="w-cape" d="M92 88 C56 104 34 154 18 214 C32 208 40 216 50 224 C58 214 68 218 78 226 C86 190 100 150 112 120Z" fill={u('c')} {...s} />
          <path d="M84 108 C66 132 52 168 44 204 M96 118 C84 146 76 178 70 206" fill="none" stroke={clothDark} strokeWidth="3" strokeLinecap="round" opacity=".7" />
          {/* lanza: detrás del cuerpo */}
          <g className="w-spear">
            <path d="M28 128 L212 66" stroke={line} strokeWidth="10" strokeLinecap="round" />
            <path d="M28 128 L212 66" stroke={spectral ? '#dff0ff' : '#9a6a3c'} strokeWidth="5" strokeLinecap="round" />
            <path d="M205 58 L238 57 L212 78 Z" fill={u('m')} {...s} />
          </g>
          {/* pierna de atrás */}
          <path d="M92 176 L70 208 L58 240 L84 242 L92 212 L112 186Z" fill={skin} {...s} />
          <path d="M71 206 L58 240 L84 242 L93 212Z" fill={u('m')} {...s} />
          <path d="M56 236 H90 L88 248 H50Z" fill={clothDark} {...s} />
          {/* pierna de delante */}
          <path d="M112 178 L138 204 L140 240 L164 240 L162 196 L140 168Z" fill={skin} {...s} />
          <path d="M137 200 L140 240 L164 240 L162 197 Q149 190 137 200Z" fill={u('m')} {...s} />
          <path d="M138 236 H168 L180 248 H136Z" fill={clothDark} {...s} />
          {/* faldellín */}
          <path d="M88 150 L78 186 L94 192 L102 188 L112 194 L122 188 L134 192 L150 180 L140 148Z" fill={u('c')} {...s} />
          <path d="M96 156 L92 188 M110 158 L111 190 M124 156 L130 188" stroke={m[1]} strokeWidth="4" strokeLinecap="round" />
          {/* coraza */}
          <path d="M88 88 C84 112 84 136 90 156 C108 162 126 160 142 152 C146 130 146 108 138 88 C122 80 102 80 88 88Z" fill={u('m')} {...s} />
          <path d="M96 106 Q112 118 132 104 M114 112 V150 M100 130 Q114 136 130 128" fill="none" stroke={m[2]} strokeWidth="3" strokeLinecap="round" opacity=".75" />
          {/* grietas de luz: por dentro es pura energía */}
          {spectral && <path className="w-cracks" d="M100 92 L108 110 L98 126 L110 142 M108 110 L124 116 L130 104 M98 126 L90 136 M82 214 L74 226 L80 236 M150 206 L146 220 L156 232 M112 34 L106 48 L114 58" fill="none" stroke={light} strokeWidth="3.4" strokeLinejoin="round" />}
          {/* brazo de la lanza */}
          <path d="M90 92 C74 96 66 110 72 122 C80 124 92 116 100 106Z" fill={skin} {...s} />
          <circle cx="78" cy="114" r="9" fill={skin} {...s} />
          {/* casco corintio con penacho */}
          <path className="w-crest" d="M78 62 C58 40 72 10 108 8 C136 6 152 18 158 32 C146 26 138 26 130 30 C112 24 94 34 92 56 C90 72 84 84 72 92 C74 82 78 72 78 62Z" fill={u('c')} {...s} />
          <path d="M88 60 C86 36 102 24 122 26 C142 28 152 44 151 60 L150 70 L142 68 L140 88 L128 92 L122 78 L118 92 C104 94 92 86 88 60Z" fill={u('m')} {...s} />
          <path className="w-eye" d="M120 58 L144 55 L143 63 L126 66 Z" fill={spectral ? '#fff' : '#0d0a12'} stroke={line} strokeWidth="2" />
          {spectral && <path className="w-trail" d="M142 60 C118 54 92 52 52 62 C84 60 110 64 128 67Z" fill={light} />}
          <path d="M96 48 C102 36 114 32 124 33" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".6" />
        </g>
      </g>
      {/* el escudo es tu retrato: no se voltea para que se lea */}
      <g className="w-shield" transform={`translate(${flip ? 240 - 140 - 60 : 140 - 60 + 14} 92)`}>
        <AvatarPortrait tier={tier} photo={photo} label={label} size={104} />
      </g>
    </svg>
  );
}
