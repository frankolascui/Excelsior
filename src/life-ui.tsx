// Tu vida real en pantalla: cierre del día y próximos eventos (Hoy), eventos del calendario.
import { useState, type CSSProperties, type FormEvent } from 'react';
import type { Game } from './screens';
import type { GameState } from './types';
import { dayKey, daysUntil } from './game';
import { dailyReport, dayLog, eventColor, eventIcon, eventLabel, isKeyEvent, priorityEvents, saveDayLog } from './life';
import { saveFile } from './download';
import { sfx } from './sfx';
import { shortDate } from './ui';
import { Icon } from './icons';
import { Fold } from './fold';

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

function DayCloseForm({ game, now }: { game: Game; now: number }) {
  const { state, act, toast } = game;
  const today = dayKey(now);
  const saved = dayLog(state, today);
  const [note, setNote] = useState(saved?.note ?? '');
  const [advanced, setAdvanced] = useState(saved?.advanced ?? '');
  const [improve, setImprove] = useState(saved?.improve ?? '');

  function save(): GameState {
    return saveDayLog(state, { energy: saved?.energy, mood: saved?.mood, note: note.trim() || undefined, advanced: advanced.trim() || undefined, improve: improve.trim() || undefined }, Date.now());
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    act(() => save());
    sfx.saved();
    toast('Día guardado', 'info');
  }
  async function copy() {
    const next = save();
    act(() => next);
    try {
      await navigator.clipboard.writeText(dailyReport(next, Date.now()));
      toast('Informe copiado: pégalo en tu IA', 'info');
    } catch {
      toast('No se pudo copiar aquí: usa Descargar', 'info');
    }
  }
  async function download() {
    const next = save();
    act(() => next);
    const r = await saveFile(`excelsior-${today}.md`, dailyReport(next, Date.now()), 'text/markdown');
    if (r === 'ok') { sfx.confirm(); toast('Informe descargado', 'info'); }
    if (r === 'error') { sfx.error(); toast('No se pudo descargar aquí', 'info'); }
  }

  return (
    <form className="day-close" onSubmit={submit}>
      <label className="field"><span>¿Qué has avanzado hoy?</span>
        <textarea id="day-advanced" value={advanced} onChange={(e) => setAdvanced(e.target.value)} rows={2} maxLength={600}
          placeholder="Resultados, no horas: qué está más cerca que ayer" /></label>
      <label className="field"><span>¿Qué mejorarías mañana?</span>
        <textarea id="day-improve" value={improve} onChange={(e) => setImprove(e.target.value)} rows={2} maxLength={600}
          placeholder="Una cosa concreta" /></label>
      {/* la nota libre de antes solo sale si ya la usabas ese día */}
      {saved?.note && (
        <textarea id="day-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1200} aria-label="Nota del día" />
      )}
      <div className="row">
        <button type="submit" className="primary"><Icon name="save" /> {saved ? 'Actualizar el día' : 'Guardar el día'}</button>
        <button type="button" className="secondary" onClick={copy}><Icon name="copy" /> Copiar informe para la IA</button>
        <button type="button" className="ghost" onClick={download}><Icon name="download" /> Descargar .md</button>
      </div>
      {saved && <p className="muted small-text"><Icon name="check" /> Guardado a las {new Date(saved.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</p>}
    </form>
  );
}

/** Cierre del día en Hoy: una sola fila. El cierre paso a paso se abre desde aquí. */
export function DayClose({ game, now }: { game: Game; now: number }) {
  const saved = dayLog(game.state, dayKey(now));
  const hm = saved ? new Date(saved.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <section className="panel dayclose-folded" aria-label="Cierre del día">
      <p><Icon name={saved ? 'check' : 'moon'} /> {saved ? `Día cerrado a las ${hm}.` : 'Cierre del día: un minuto al acabar.'}</p>
      <button type="button" className="secondary small" onClick={() => dispatchEvent(new Event('excelsior:open-dayclose'))} data-testid="open-dayclose">{saved ? 'Revisar' : 'Cerrar el día'}</button>
      <Fold label="Nota e informe para la IA" icon="copy" className="dayclose-fold"><DayCloseForm key={dayKey(now)} game={game} now={now} /></Fold>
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
