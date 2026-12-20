// Caminos de Project Zero en Misiones: Hiperión encarga el paso del día (franja de arriba del Tablón)
// y los caminos viven en una sección plegada para cambiar su repetición, bloque o impacto.
import { useState, type ReactNode } from 'react';
import type { Game } from './screens';
import type { Quest } from './types';
import { completeQuest, questXp, undoQuest } from './game';
import { pathAssignments, usePathSync } from './sss-paths';
import { loadTutorial } from './tutorial';
import { Icon } from './icons';
import './paths.css';

/** Sin interfaz: mantiene los caminos al día en toda la app (va en App). */
export function PathSync({ game }: { game: Game }) {
  usePathSync(game);
  return null;
}

interface StripProps {
  game: Game;
  now: number;
  focusQuest: (q: Quest) => void;
  capNote: string;
  questOpts: (q: Quest) => { party: boolean; sound: 'build' | 'reward' };
}

/** Hiperión encarga el paso de cada camino en «Ahora» (máx. 3). */
export function PathStrip({ game, now, focusQuest, capNote, questOpts }: StripProps) {
  const { state, act } = game;
  const list = pathAssignments(state, now);
  if (!list.length) return null;
  const guide = loadTutorial().guide;
  return (
    <section className="panel path-strip" aria-label="Encargos de tus caminos" data-testid="path-strip">
      <p className="path-strip-head">
        <span className="path-guide" aria-hidden="true"><Icon name="scroll" /></span>
        <span><b>{guide}</b> te encarga hoy</span>
      </p>
      <ul className="path-strip-list">
        {list.map(({ parent, step }) => {
          const done = !!step.completedAt;
          return (
            <li key={step.id} className={done ? 'done' : ''}>
              <button
                className={`check${done ? ' checked' : ''}`}
                aria-label={done ? `Deshacer ${step.title}` : `Hecha: ${step.title}`}
                title={done ? 'Deshacer' : 'Marcar hecha'}
                onClick={() => act((st) => (done ? undoQuest(st, step.id) : completeQuest(st, step.id, Date.now())), capNote, questOpts(step))}
              >✓</button>
              <span className="path-strip-txt">
                <span className="item-path">{parent.title}</span>
                <span className="path-strip-title">{step.title}</span>
              </span>
              <span className="path-strip-xp mono">+{questXp(step)} XP</span>
              {!done && <button className="ghost small" onClick={() => focusQuest(step)} title="Hacer Deep Work en este paso"><Icon name="play" /> Foco</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Caminos en una sección plegada: abrir uno deja cambiar su repetición, bloque con hora o impacto. */
export function PathsSection({ roots, renderOpen }: { roots: Quest[]; renderOpen: (root: Quest) => ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!roots.length) return null;
  return (
    <section className="panel paths-fold" data-testid="paths-fold">
      <header className="panel-head">
        <button className="link" onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name="mountain-climb" /> Caminos ({roots.length})
        </button>
      </header>
      {open && (
        <>
          <p className="hint">Vienen de «Ahora» en Project Zero. El paso lo superas allí; aquí decides cuándo practicarlo.</p>
          <ul className="list">{roots.map((r) => <li key={r.id} className="paths-root">{renderOpen(r)}</li>)}</ul>
        </>
      )}
    </section>
  );
}
