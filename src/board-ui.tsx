import { useState, type ReactNode } from 'react';
import type { useGame } from './store';
import type { Impact, Quest } from './types';
import { BANDS, BAND_ORDER, MINOR_VISIBLE, boardBands, shiftBand, type Card } from './board';
import { setQuestImpact } from './priorities';
import { completeQuest } from './game';
import { kingdomName } from './kingdoms';
import { pathLabel } from './tree';
import { Icon } from './icons';
import './board.css';

type Game = ReturnType<typeof useGame>;

interface Props {
  game: Game;
  roots: Quest[];
  now: number;
  focusQuest: (q: Quest) => void;
  capNote: string;
  questOpts: (q: Quest) => { party: boolean; sound: 'build' | 'reward' };
  /** Detalle completo de una misión (editar, partir, fecha…): se abre al tocar su tarjeta. */
  renderOpen: (root: Quest) => ReactNode;
}

/** Tablón de encargos: tres franjas por impacto; arrastrar (o los botones ▲▼) cambia el impacto. */
export function QuestBoard({ game, roots, now, focusQuest, capNote, questOpts, renderOpen }: Props) {
  const { state, act } = game;
  const bands = boardBands(state, roots, now);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<Impact | null>(null);
  const [showMinor, setShowMinor] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const openRoot = open ? roots.find((q) => q.id === open) : undefined;
  const dragging = drag ? roots.find((q) => q.id === drag) : undefined;

  const move = (id: string, to: Impact) => act((st) => setQuestImpact(st, id, to));
  function drop(to: Impact) {
    if (drag) move(drag, to);
    setDrag(null);
    setOver(null);
  }

  return (
    <div className="board" data-testid="quest-board">
      {BAND_ORDER.map((band) => {
        const cards = bands[band];
        const minor = band === 'bajo';
        const shown = minor && !showMinor ? cards.slice(0, MINOR_VISIBLE) : cards;
        const hidden = cards.length - shown.length;
        const ghost = !!dragging && over === band;
        return (
          <section
            key={band}
            className={`board-band band-${band}${ghost ? ' over' : ''}`}
            onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(band); } }}
            onDragLeave={() => setOver((o) => (o === band ? null : o))}
            onDrop={(e) => { e.preventDefault(); drop(band); }}
          >
            <h3 className="band-title">{BANDS[band].title} <span>{BANDS[band].hint}</span></h3>
            <div className="band-cards">
              {shown.map((c) => (
                <BoardCard
                  key={c.quest.id}
                  card={c}
                  band={band}
                  kingdom={kingdomName(state, c.quest.kingdomId)}
                  path={pathLabel(state, c.quest)}
                  dragging={drag === c.quest.id}
                  open={open === c.quest.id}
                  onToggle={() => setOpen(open === c.quest.id ? null : c.quest.id)}
                  onDragStart={() => setDrag(c.quest.id)}
                  onDragEnd={() => { setDrag(null); setOver(null); }}
                  onMove={(step) => { const to = shiftBand(band, step); if (to) move(c.quest.id, to); }}
                  onDone={() => act((st) => completeQuest(st, c.quest.id, Date.now()), capNote, questOpts(c.quest))}
                  onStart={() => focusQuest(c.quest)}
                />
              ))}
              {ghost && dragging && impactNow(dragging) !== band && <div className="board-drop">Suelta aquí</div>}
              {cards.length === 0 && !ghost && <p className="band-empty">Nada aquí.</p>}
            </div>
            {openRoot && cards.some((c) => c.quest.id === openRoot.id) && (
              <ul className="list board-open">{renderOpen(openRoot)}</ul>
            )}
            {minor && cards.length > MINOR_VISIBLE && (
              <button type="button" className="link" onClick={() => setShowMinor(!showMinor)} aria-expanded={showMinor}>
                {showMinor ? 'Plegar encargos menores' : `+ ${hidden} encargos menores plegados`}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

const impactNow = (q: Quest): Impact => q.impact ?? (q.type === 'main' ? 'alto' : q.type === 'daily' ? 'medio' : 'bajo');

function BoardCard({ card, band, kingdom, path, dragging, open, onToggle, onDragStart, onDragEnd, onMove, onDone, onStart }: {
  card: Card; band: Impact; kingdom?: string; path: string; dragging: boolean; open: boolean; onToggle: () => void;
  onDragStart: () => void; onDragEnd: () => void; onMove: (step: -1 | 1) => void; onDone: () => void; onStart: () => void;
}) {
  const { quest: q, seal, xp, subs } = card;
  const sub = subs > 0 ? `${subs} submision${subs === 1 ? '' : 'es'}` : kingdom ?? path;
  return (
    <article
      className={`board-card${dragging ? ' dragging' : ''}${open ? ' open' : ''}${seal ? ` seal-${seal.tone}` : ''}`}
      draggable
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', q.id); onDragStart(); }}
      onDragEnd={onDragEnd}
    >
      <span className="pin" aria-hidden="true" />
      <div className="card-head">
        <h4 className="card-title"><button type="button" className="card-open" aria-expanded={open} onClick={onToggle}>{q.title}</button></h4>
        {seal && <span className={`seal ${seal.tone}`} title={q.deadline ?? ''}>{seal.label}</span>}
      </div>
      {sub && <div className="card-sub">{sub}</div>}
      <div className="card-actions">
        <span className="card-xp mono">+{xp} XP</span>
        <button type="button" className="icon-btn act-move" aria-label="Subir importancia" title="Subir" disabled={!shiftBand(band, -1)} onClick={() => onMove(-1)}>▲</button>
        <button type="button" className="icon-btn act-move" aria-label="Bajar importancia" title="Bajar" disabled={!shiftBand(band, 1)} onClick={() => onMove(1)}>▼</button>
        <button type="button" className="icon-btn act-main" aria-label="Foco" title="Foco" onClick={onStart}><Icon name="play" /></button>
        <button type="button" className="icon-btn" aria-label={open ? 'Cerrar opciones' : 'Opciones: editar, fecha, partir, repetir, borrar'} title="Opciones" aria-expanded={open} onClick={onToggle}><Icon name="sliders" /></button>
        <button type="button" className="icon-btn act-main act-done" aria-label="Hecho" title="Hecho" onClick={onDone}><Icon name="check" /></button>
      </div>
    </article>
  );
}
