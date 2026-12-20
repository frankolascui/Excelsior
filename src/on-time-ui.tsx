// Hoy: el bloque de ahora, con arranque de 5 minutos, y cuántos bloques empezaste a su hora esta semana.
import type { GameState } from './types';
import { checkBlocks, onTimeWeek } from './on-time';
import { dayKey } from './game';
import { Icon } from './icons';

export function OnTimePanel({ state, now, start }: { state: GameState; now: number; start: (label: string) => void }) {
  const blocks = checkBlocks(state, dayKey(now), now);
  if (blocks.length === 0) return null;
  const week = onTimeWeek(state, now);
  const pick = blocks.find((b) => b.status === 'now' || b.status === 'late') ?? blocks.find((b) => b.status === 'next');
  const note = !pick
    ? 'Bloques de hoy hechos.'
    : pick.status === 'now' ? 'Toca ahora.'
    : pick.status === 'late' ? 'Ya pasó su hora. Empieza igual.'
    : 'Próximo bloque.';
  return (
    <section className="panel academy-today" aria-label="A su hora" data-testid="on-time">
      <div className="academy-today-row">
        <p className="academy-today-txt">
          <Icon name="hourglass" />
          <b>{pick ? `${pick.event.time} · ${pick.event.title}` : 'A su hora'}</b>
          <span className="muted"> · {note}{week.total > 0 ? ` A su hora esta semana: ${week.onTime} de ${week.total}.` : ''}</span>
        </p>
        {pick && pick.status !== 'next' && (
          <button className="primary" onClick={() => start(pick.event.title)} title="Solo 5 minutos. Si sigues, sigues.">Empezar 5 min</button>
        )}
      </div>
    </section>
  );
}
