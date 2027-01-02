import { useEffect, useState, type ReactNode } from 'react';
import type { useGame } from './store';
import type { Impact, Quest } from './types';
import { BANDS, BAND_ORDER, MINOR_VISIBLE, boardBands, shiftBand, type Card } from './board';
import { setQuestImpact } from './priorities';
import { completeQuest } from './game';
import { kingdomName } from './kingdoms';
import { pathLabel } from './tree';
import { nextLeafOf } from './tree-actions';
import { Icon } from './icons';
import { toldDone } from './ui';
import { QuestScroll } from './board-scroll';
import './board.css';
import { useBackClose } from './back';

type Game = ReturnType<typeof useGame>;
const MODE_KEY = 'excelsior:board-mode';

interface Props {
  game: Game;
  roots: Quest[];
  now: number;
  focusQuest: (q: Quest) => void;
  capNote: string;
  questOpts: (q: Quest) => { party: boolean; sound: 'build' | 'reward' };
  /** Fila completa de una misión (editar, partir, fecha, repetir, borrar…): es la vista Lista. */
  renderOpen: (root: Quest) => ReactNode;
  /** Submisión de hoy de un camino aceptado: su tarjeta la enseña y la marca a ella. */
  stepOf?: (q: Quest) => Quest | undefined;
}

/** Tablón de encargos: tres franjas por impacto; arrastrar (o los botones ▲▼) cambia el impacto. */
export function QuestBoard({ game, roots, now, focusQuest, capNote, questOpts, renderOpen, stepOf }: Props) {
  const { state, act, toast } = game;
  const bands = boardBands(state, roots, now, stepOf);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<Impact | null>(null);
  const [showMinor, setShowMinor] = useState(false);
  const [mode, setMode] = useState<'cards' | 'list'>(() => {
    try { return localStorage.getItem(MODE_KEY) === 'list' ? 'list' : 'cards'; } catch { return 'cards'; }
  });
  function pickMode(m: 'cards' | 'list') {
    setMode(m);
    try { localStorage.setItem(MODE_KEY, m); } catch { /* ignorado */ }
  }
  const [open, setOpen] = useState<string | null>(null);
  const openRoot = open ? roots.find((q) => q.id === open) : undefined;
  useBackClose(!!openRoot, () => setOpen(null));
  useEffect(() => {
    if (!openRoot) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openRoot]);
  const dragging = drag ? roots.find((q) => q.id === drag) : undefined;

  // en un camino, la submisión de hoy cambia de franja con él
  const move = (id: string, to: Impact) => act((st) => {
    const step = stepOf?.(st.quests.find((q) => q.id === id)!);
    const moved = setQuestImpact(st, id, to);
    return step ? setQuestImpact(moved, step.id, to) : moved;
  });
  function drop(to: Impact) {
    if (drag) move(drag, to);
    setDrag(null);
    setOver(null);
  }

  const toggle = (
    <div className="segmented board-mode" role="radiogroup" aria-label="Cómo ver los encargos">
      {(['cards', 'list'] as const).map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'seg on' : 'seg'} onClick={() => pickMode(m)}>
          {m === 'cards' ? <><Icon name="flag" /> Tarjetas</> : <><Icon name="list" /> Lista</>}
        </button>
      ))}
    </div>
  );
  const modal = openRoot && (
    <div className="sheet-bg" role="dialog" aria-modal="true" aria-label={`Encargo: ${openRoot.title}`} onClick={(e) => e.target === e.currentTarget && setOpen(null)}>
      <div className="sheet quest-sheet">
        <QuestScroll game={game} quest={openRoot} onClose={() => setOpen(null)} focusQuest={focusQuest} capNote={capNote} questOpts={questOpts}
          more={renderOpen(openRoot)} />
      </div>
    </div>
  );
  if (mode === 'list') {
    return (
      <div className="board board-listmode" data-testid="quest-board">
        <div className="board-head">{toggle}</div>
        {BAND_ORDER.map((band) => bands[band].length > 0 && (
          <section key={band} className={`board-band band-${band}`}>
            <h3 className="band-title">{BANDS[band].title} <span>{BANDS[band].hint}</span></h3>
            <ul className="list">{bands[band].map((c) => <li key={c.quest.id} className="board-row">{renderOpen(c.quest)}</li>)}</ul>
          </section>
        ))}
        {roots.length === 0 && <p className="empty">Nada pendiente. Crea una misión arriba.</p>}
      </div>
    );
  }
  return (
    <div className="board" data-testid="quest-board">
      <div className="board-head">{toggle}</div>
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
                  onOpen={() => setOpen(c.quest.id)}
                  onDragStart={() => setDrag(c.quest.id)}
                  onDragEnd={() => { setDrag(null); setOver(null); }}
                  onMove={(step) => { const to = shiftBand(band, step); if (to) move(c.quest.id, to); }}
                  onDone={() => {
                    // con submisiones pendientes no se cierra: se abre para verlas en vez de no hacer nada
                    if (c.subs > 0) { setOpen(c.quest.id); toast('Primero cierra sus submisiones.', 'info'); return; }
                    act((st) => completeQuest(st, (c.step ?? c.quest).id, Date.now()), capNote, questOpts(c.step ?? c.quest));
                    toldDone(game, c.step ?? c.quest);
                  }}
                  onStart={() => focusQuest(c.step ?? nextLeafOf(state, c.quest, now))}
                />
              ))}
              {ghost && dragging && impactNow(dragging) !== band && <div className="board-drop">Suelta aquí</div>}
              {cards.length === 0 && !ghost && <p className="band-empty">Nada aquí.</p>}
            </div>
            {minor && cards.length > MINOR_VISIBLE && (
              <button type="button" className="link" onClick={() => setShowMinor(!showMinor)} aria-expanded={showMinor}>
                {showMinor ? 'Plegar encargos menores' : `+ ${hidden} encargos menores plegados`}
              </button>
            )}
          </section>
        );
      })}
      {modal}
    </div>
  );
}

const impactNow = (q: Quest): Impact => q.impact ?? (q.type === 'main' ? 'alto' : q.type === 'daily' ? 'medio' : 'bajo');

function BoardCard({ card, band, kingdom, path, dragging, onOpen, onDragStart, onDragEnd, onMove, onDone, onStart }: {
  card: Card; band: Impact; kingdom?: string; path: string; dragging: boolean; onOpen: () => void;
  onDragStart: () => void; onDragEnd: () => void; onMove: (step: -1 | 1) => void; onDone: () => void; onStart: () => void;
}) {
  const { quest: q, seal, xp, subs, step } = card;
  const sub = step ? `Camino · ${q.title}` : subs > 0 ? `${subs} submision${subs === 1 ? '' : 'es'}` : kingdom ?? path;
  return (
    <article
      className={`board-card${dragging ? ' dragging' : ''}${seal ? ` seal-${seal.tone}` : ''}`}
      draggable
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', q.id); onDragStart(); }}
      onDragEnd={onDragEnd}
      onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) onOpen(); }}
    >
      <span className="pin" aria-hidden="true" />
      <div className="card-head">
        <h4 className="card-title"><button type="button" className="card-open" onClick={onOpen}>{step?.title ?? q.title}</button></h4>
        {seal && <span className={`seal ${seal.tone}`} title={card.deadline ?? ''}>{seal.label}</span>}
      </div>
      {sub && <div className="card-sub">{sub}</div>}
      <div className="card-actions">
        <span className="card-xp mono">+{xp} XP</span>
        <button type="button" className="icon-btn act-move" aria-label="Subir importancia" title="Subir" disabled={!shiftBand(band, -1)} onClick={() => onMove(-1)}>▲</button>
        <button type="button" className="icon-btn act-move" aria-label="Bajar importancia" title="Bajar" disabled={!shiftBand(band, 1)} onClick={() => onMove(1)}>▼</button>
        <button type="button" className="icon-btn act-main" aria-label="Foco" title="Foco" onClick={onStart}><Icon name="play" /></button>
        <button type="button" className="icon-btn act-main act-done" aria-label="Hecho" title="Hecho" onClick={onDone}><Icon name="check" /></button>
      </div>
    </article>
  );
}
