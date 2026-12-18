// Tu vida real en pantalla: cierre del día y próximos eventos (Hoy), eventos del calendario.
import type { CSSProperties } from 'react';
import type { Game } from './screens';
import type { GameState } from './types';
import { dayKey, daysUntil } from './game';
import { dayLog, eventColor, eventIcon, eventLabel, isKeyEvent, priorityEvents } from './life';
import { shortDate } from './ui';
import { Icon } from './icons';

/** Cuenta atrás para lo importante: «hoy», «mañana», «en 12 días». */
export function countdown(day: string, now: number): string {
  const d = daysUntil(day, now)!;
  return d === 0 ? 'hoy' : d === 1 ? 'mañana' : `en ${d} días`;
}

/** «hoy», «mañana», «en 3 días» o la fecha. */
export function relDay(day: string, now: number): string {
  const d = daysUntil(day, now)!;
  if (d === 0) return 'hoy';
  if (d === 1) return 'mañana';
  if (d > 1 && d < 7) return `en ${d} días`;
  return shortDate(day);
}

// ---------- Cierre del día ----------

/** Cierre del día en Hoy: una sola fila. El cierre paso a paso se abre desde aquí. */
export function DayClose({ game, now }: { game: Game; now: number }) {
  const saved = dayLog(game.state, dayKey(now));
  const hm = saved ? new Date(saved.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <section className="panel dayclose-folded" aria-label="Cierre del día">
      <p><Icon name={saved ? 'check' : 'moon'} /> {saved ? `Día cerrado a las ${hm}.` : 'Cierre del día: un minuto al acabar.'}</p>
      <button type="button" className="secondary small" onClick={() => dispatchEvent(new Event('excelsior:open-dayclose'))} data-testid="open-dayclose">{saved ? 'Revisar' : 'Cerrar el día'}</button>
    </section>
  );
}

// ---------- Eventos ----------

export function UpcomingEvents({ state, now }: { state: GameState; now: number }) {
  const list = priorityEvents(state, now);
  if (list.length === 0) return null;
  return (
    <section className="panel quiet upcoming" aria-labelledby="upcoming-h">
      <header className="panel-head"><h3 id="upcoming-h">Próximos eventos</h3><span className="count mono">{list.length}</span></header>
      <ul className="ev-strip">
        {list.slice(0, 6).map((e) => (
          <li key={e.id} className={`ev-chip ev-${e.kind}${e.day === dayKey(now) ? ' today' : ''}${isKeyEvent(e) ? ' key' : ''}`} style={eventColor(e) ? ({ '--ev': eventColor(e) } as CSSProperties) : undefined}>
            <Icon name={eventIcon(e.kind)} /> <strong>{eventLabel(e)}</strong>
            <span className="muted"> · {isKeyEvent(e) ? countdown(e.day, now) : relDay(e.day, now)}{e.time ? ` ${e.time}` : ''}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
