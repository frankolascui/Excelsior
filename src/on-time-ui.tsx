// Hoy y Deep Work: el bloque de ahora, con arranque de 5 minutos, cuántos bloques empezaste a su hora en los últimos 7 días
// y «Ajustar hoy» para los imprevistos.
import { useState } from 'react';
import type { Game } from './screens';
import { checkBlocks, currentBlock, onTimeWeek } from './on-time';
import { AdjustToday } from './adjust-today';
import { dayKey } from './game';
import { Icon } from './icons';

export function OnTimePanel({ game, now, start, startLabel = 'Empezar 5 min', quiet = false }: { game: Game; now: number; start: (label: string) => void; startLabel?: string; /** Hoy: sin ningún bloque pendiente no sale («Ajustar hoy» va en la tarjeta de la misión, con AdjustLink). */ quiet?: boolean }) {
  const { state } = game;
  const [adjust, setAdjust] = useState(false);
  const blocks = checkBlocks(state, dayKey(now), now);
  const week = onTimeWeek(state, now);
  const pick = currentBlock(blocks, now);
  if (quiet && !pick && !adjust) return null;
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
          <span className="muted"> · {note}{week.total > 0 ? ` Últimos 7 días: ${week.onTime} de ${week.total} a su hora.` : ''}</span>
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

/** Hoy sin bloques pendientes: «Ajustar hoy» queda como enlace en la tarjeta de la misión. */
export function AdjustLink({ game, now, start }: { game: Game; now: number; start: (label: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open && currentBlock(checkBlocks(game.state, dayKey(now), now), now)) return null; // ya está en «A su hora»
  return (
    <>
      <button type="button" className="link" onClick={() => setOpen(true)}>Ajustar hoy</button>
      {open && <AdjustToday game={game} now={now} start={start} onClose={() => setOpen(false)} />}
    </>
  );
}
