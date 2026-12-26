// «Modo descanso» (vacaciones): protege rachas y XP, pausa las tarjetas y deja Hoy en calma (screens.tsx).
import { useState } from 'react';
import type { Game } from './screens';
import type { StudyPause } from './types';
import { dayKey, endStudyPause, startRest } from './game';
import { DatePicker, dayWords } from './pickers';
import { Icon } from './icons';
import { sfx } from './sfx';

function Form({ game, today, initial, save, close }: { game: Game; today: string; initial: string | null; save: string; close: () => void }) {
  const [until, setUntil] = useState(initial);
  return (
    <div className="rest-form" role="group" aria-label="Modo descanso">
      <label>Hasta
        <DatePicker label="Hasta" value={until} placeholder="Hasta que lo quite" clearLabel="Sin fecha: hasta que lo quite"
          onChange={(d) => setUntil(d && d < today ? today : d)} />
      </label>
      <button type="button" className="primary" onClick={() => { game.act((s) => startRest(s, until, Date.now())); close(); sfx.confirm(); }}>{save}</button>
      <button type="button" className="secondary" onClick={() => { close(); sfx.tick(); }}>Cancelar</button>
    </div>
  );
}

/** Botón discreto en Hoy para empezar el descanso. */
export function RestStart({ game, now }: { game: Game; now: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link rest-start" aria-expanded={open} onClick={() => { setOpen(!open); sfx.tick(); }}><Icon name="palm" /> Descanso</button>
      {open && (
        <div className="rest-start-box">
          <p className="small-text muted">Para vacaciones: las rachas no se rompen, no pierdes XP y las tarjetas se pausan.</p>
          <Form game={game} today={dayKey(now)} initial={null} save="Empezar descanso" close={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}

const untilText = (until: string, today: string) => {
  const w = dayWords(until, today);
  return `Hasta ${w === 'Hoy' || w === 'Mañana' ? '' : 'el '}${w.toLowerCase()} (incluido).`;
};

export function RestCard({ game, rest, now }: { game: Game; rest: StudyPause; now: number }) {
  const today = dayKey(now);
  const [editing, setEditing] = useState(false);
  return (
    <section className="panel rest-card" aria-labelledby="rest-h" data-testid="rest-card">
      <Icon name="palm" className="rest-ico" />
      <h2 id="rest-h">Modo descanso</h2>
      <p>Hoy no tienes que hacer nada.</p>
      <p className="small-text muted">
        {rest.until ? untilText(rest.until, today) : 'Hasta que lo quites.'} Tus rachas y tu XP están a salvo.
      </p>
      {editing
        ? <Form game={game} today={today} initial={rest.until} save="Guardar" close={() => setEditing(false)} />
        : (
          <div className="rest-actions">
            <button type="button" className="secondary" onClick={() => { game.act((s) => endStudyPause(s, Date.now())); sfx.done(); }}>Terminar descanso</button>
            <button type="button" className="link" onClick={() => setEditing(true)}>Cambiar el final</button>
          </div>
        )}
    </section>
  );
}
