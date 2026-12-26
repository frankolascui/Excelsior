// Hoy y Deep Work: el bloque de ahora, con arranque de 5 minutos, cuántos bloques empezaste a su hora esta semana
// y «Ajustar hoy» para los imprevistos.
import { useState } from 'react';
import type { Game } from './screens';
import { checkBlocks, onTimeWeek } from './on-time';
import { AdjustToday } from './adjust-today';
import { dayKey } from './game';
import { Icon } from './icons';

export function OnTimePanel({ game, now, start, startLabel = 'Empezar 5 min' }: { game: Game; now: number; start: (label: string) => void; startLabel?: string }) {
  const { state } = game;
  const [adjust, setAdjust] = useState(false);
  const blocks = checkBlocks(state, dayKey(now), now);
  const week = onTimeWeek(state, now);
  const pick = blocks.find((b) => b.status === 'now' || b.status === 'late') ?? blocks.find((b) => b.status === 'next');
  const note = blocks.length === 0 ? 'Sin bloques hoy.'
    : !pick ? 'Bloques de hoy hechos.'
    : pick.status === 'now' ? 'Toca ahora.'
    : pick.status === 'late' ? 'Ya pasó su hora. Empieza igual.'
    : 'Próximo bloque.';
  return (
    <section className="panel academy-today" aria-label="A su hora" data-testid="on-time">
      <div className="academy-today-row on-time-row">
        <p className="academy-today-txt">
          <Icon name="hourglass" />
          <b>{pick ? `${pick.event.time} · ${pick.event.title}` : 'A su hora'}</b>
          <span className="muted"> · {note}{week.total > 0 ? ` A su hora esta semana: ${week.onTime} de ${week.total}.` : ''}</span>
        </p>
        <div className="on-time-actions">
          <button className="ghost small" onClick={() => setAdjust(true)}>Ajustar hoy</button>
          {pick && pick.status !== 'next' && !state.activeTimer && (
            <button className="primary" onClick={() => start(pick.event.title)}>{startLabel}</button>
          )}
        </div>
      </div>
      {adjust && <AdjustToday game={game} now={now} start={start} onClose={() => setAdjust(false)} />}
    </section>
  );
}
