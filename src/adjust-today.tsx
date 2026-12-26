// «Ajustar hoy»: cuando surge un imprevisto, se atrasan, se pasan a mañana o se quitan los bloques de hoy,
// y debajo está el día por horas para mover, alargar o crear cualquier cosa.
import { useState } from 'react';
import type { Game } from './screens';
import type { CalendarEvent, GameState } from './types';
import { Sheet, TimeGrid } from './agenda-ui';
import { dayKey } from './game';
import { eventLabel } from './life';
import { blockToTomorrow, cancelBlock, delayBlock, delayedTime, delayRest, pendingBlocks, restBlocks } from './on-time';
import { sfx } from './sfx';
import { Icon } from './icons';

export function AdjustToday({ game, now, onClose, start }: { game: Game; now: number; onClose: () => void; start?: (label: string) => void }) {
  const { state, act } = game;
  const [undo, setUndo] = useState<{ events: GameState['events']; text: string } | null>(null);
  const blocks = pendingBlocks(state, now);
  const busy = !!state.activeTimer;
  const change = (fn: (s: GameState) => GameState, text: string) => {
    setUndo({ events: state.events, text });
    act(fn);
    sfx.confirm();
  };
  const name = (e: CalendarEvent) => eventLabel(e);
  return (
    <Sheet label="Ajustar hoy" onClose={onClose}>
      <div className="adjust" data-testid="adjust-today">
        <h2><Icon name="clock" /> Ajustar hoy</h2>
        {blocks.length === 0 && <p className="muted small-text">No quedan bloques pendientes. Crea uno pulsando una hora.</p>}
        {restBlocks(state, now).length > 1 && (
          <button className="secondary small" onClick={() => change((s) => delayRest(s, 30, Date.now()), 'Todo atrasado 30 min.')}>Atrasar todo 30 min</button>
        )}
        {blocks.length > 0 && (
          <ul className="adjust-list">
            {blocks.map(({ event, status }) => (
              <li key={event.id}>
                <p><b className="mono">{event.time}</b> {name(event)}{status === 'late' && <span className="muted"> · ya pasó su hora</span>}</p>
                <div className="adjust-actions">
                  {start && !busy && <button className="primary small" onClick={() => { onClose(); start(event.title); }}>Empezar</button>}
                  {[30, 60].map((d) => (
                    <button key={d} className="ghost small" disabled={!delayedTime(event, d, now)}
                      aria-label={`Atrasar ${name(event)} ${d} minutos`}
                      onClick={() => change((s) => delayBlock(s, event, d, Date.now()), `${name(event)}: atrasado.`)}>{d === 30 ? '+30 min' : '+1 h'}</button>
                  ))}
                  <button className="ghost small" onClick={() => change((s) => blockToTomorrow(s, event, Date.now()), `${name(event)}: pasa a mañana.`)}>Mañana</button>
                  <button className="ghost small" onClick={() => change((s) => cancelBlock(s, event), `${name(event)}: quitado hoy.`)}>Quitar</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {undo && (
          <p className="adjust-undo" role="status">{undo.text} <button className="link" onClick={() => { act((s) => ({ ...s, events: undo.events })); setUndo(null); }}>Deshacer</button></p>
        )}
        <TimeGrid game={game} days={[dayKey(now)]} now={now} />
      </div>
    </Sheet>
  );
}
