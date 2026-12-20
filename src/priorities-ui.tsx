// Priorización estratégica en pantalla: «Las 3 de hoy», elegir las de mañana, limpieza de misiones viejas
// y la revisión semanal dentro de la crónica.
import { sureThen } from './confirm';
import { useState } from 'react';
import type { Game } from './screens';
import type { Quest } from './types';
import { dayKey, impactOf, shiftDay } from './game';
import {
  IMPACTS, MAX_PRIORITIES, dropQuest, keepQuest, postponeQuest, priorityCandidates, priorityIds, priorityQuests, setPriorities, staleAge, staleQuests, tomorrowQuests,
} from './priorities';
import { Icon } from './icons';
import { hasOpenChildren, pathLabel, treeProgress } from './tree';
import './priorities.css';
import { InfoTip } from './infotip';
import { sfx } from './sfx';
import { useFold } from './fold';

const impactName = (q: Quest) => IMPACTS.find((x) => x.id === impactOf(q))!.name.toLowerCase();

/** Lista para marcar hasta 3 misiones de un día. Guarda al pulsar «Listo». */
export function PriorityPicker({ game, day, onDone, compact = false }: { game: Game; day: string; onDone?: () => void; compact?: boolean }) {
  const { state, act } = game;
  const [picked, setPicked] = useState<string[]>(() => priorityIds(state, day).filter((id) => state.quests.some((q) => q.id === id && !q.completedAt)));
  const candidates = priorityCandidates(state, day);
  const flip = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_PRIORITIES ? [...p, id] : p));
  function save() {
    // las que ya estaban hechas ese día se quedan en la lista
    const done = priorityIds(state, day).filter((id) => state.quests.some((q) => q.id === id && q.completedAt));
    act((s) => setPriorities(s, day, [...done, ...picked], Date.now()));
    sfx.saved();
    onDone?.();
  }
  if (candidates.length === 0) return <p className="empty">No tienes misiones pendientes. Crea alguna y vuelve aquí.</p>;
  return (
    <div className={compact ? 'prio-picker compact' : 'prio-picker'}>
      <p className="hint">Elige como máximo {MAX_PRIORITIES}: las que más te acercan a lo que quieres, no las más fáciles. <span className="mono">{picked.length}/{MAX_PRIORITIES}</span></p>
      <ul className="prio-options">
        {candidates.slice(0, compact ? 8 : 12).map((q) => {
          const on = picked.includes(q.id);
          const full = !on && picked.length >= MAX_PRIORITIES;
          return (
            <li key={q.id}>
              <button type="button" className={`prio-option${on ? ' on' : ''}`} aria-pressed={on} disabled={full} onClick={() => flip(q.id)}>
                <span className="prio-box" aria-hidden="true">{on ? picked.indexOf(q.id) + 1 : ''}</span>
                <span className="prio-title">{pathLabel(state, q) && <span className="item-path">{pathLabel(state, q)}</span>}{q.title}</span>
                {hasOpenChildren(state, q.id) && <span className="prio-sub mono" title="Misión grande: Hoy te propone su siguiente submisión">{treeProgress(state, q.id).done}/{treeProgress(state, q.id).total}</span>}
                <span className={`impact-tag imp-${impactOf(q)}`}><Icon name="target" /> {impactName(q)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="row">
        <button type="button" className="primary" onClick={save} disabled={!picked.length && !priorityIds(state, day).length}>
          <Icon name="flag" /> {picked.length || !priorityIds(state, day).length ? 'Fijar prioridades' : 'Quitar prioridades'}
        </button>
        {onDone && <button type="button" className="ghost" onClick={onDone}>Cancelar</button>}
      </div>
    </div>
  );
}

/** En el cierre del día: deja elegidas las prioridades de mañana. */
export function TomorrowPriorities({ game, now, bare, open: openProp, setOpen: setOpenProp }: {
  game: Game; now: number;
  /** Dentro del panel «Mañana»: sin su propia cabecera (el panel ya pone el título y el botón). */
  bare?: boolean; open?: boolean; setOpen?: (v: boolean) => void;
}) {
  const tomorrow = dayKey(shiftDay(now, 1));
  const chosen = priorityQuests(game.state, tomorrow);
  const [openLocal, setOpenLocal] = useState(false);
  const open = openProp ?? openLocal;
  const setOpen = setOpenProp ?? setOpenLocal;
  return (
    <div className="tomorrow">
      {!bare && (
        <p className="tomorrow-head"><Icon name="sunrise" /> <b>Las 3 de mañana</b>
          {!open && <button type="button" className="link" onClick={() => setOpen(true)}>{chosen.length ? 'Cambiar' : 'Elegir'}</button>}
        </p>
      )}
      {open ? <PriorityPicker game={game} day={tomorrow} onDone={() => setOpen(false)} compact />
        : chosen.length ? (
          <ol className="tomorrow-list">
            {chosen.map((q) => (
              <li key={q.id} className={q.completedAt ? 'done' : ''}>
                <span className="tomorrow-title">{pathLabel(game.state, q) && <span className="item-path">{pathLabel(game.state, q)}</span>}{q.title}</span>
                <button type="button" className="icon-btn" aria-label={`Quitar ${q.title} de mañana`} title="Quitar de mañana"
                  onClick={() => game.act((s) => setPriorities(s, tomorrow, priorityIds(s, tomorrow).filter((id) => id !== q.id), Date.now()))}><Icon name="x" /></button>
              </li>
            ))}
          </ol>
        )
        : <p className="muted small-text">Decídelas hoy y mañana te despiertas sabiendo qué hacer.</p>}
    </div>
  );
}

/** Misiones: lo que toca mañana. Las 3 elegidas, lo que vence y lo que vuelve (pospuestas y repeticiones). */
export function TomorrowPanel({ game, now }: { game: Game; now: number }) {
  const { due, back } = tomorrowQuests(game.state, now);
  const [open, setOpen] = useState(false);
  const chosen = priorityQuests(game.state, dayKey(shiftDay(now, 1)));
  const fold = useFold('hoy-manana', false);
  return (
    <section className={`panel tomorrow-panel${fold.cls}`} aria-labelledby="tomorrow-h">
      <header className="panel-head">
        <div className="with-info">
          <h3 id="tomorrow-h"><Icon name="sunrise" /> Las 3 de mañana</h3>
          <InfoTip label="Para qué sirve"><p>Deja decididas hoy las 3 de mañana: al día siguiente salen solas en Hoy. Lo que no terminas de Las 3 de hoy lo puedes pasar aquí desde Hoy.</p></InfoTip>
        </div>
        {fold.open && !open && <button type="button" className="link" onClick={() => setOpen(true)}>{chosen.length ? 'Cambiar' : 'Elegir'}</button>}
        {!fold.open && <span className="count mono">{chosen.length}/3</span>}
        {fold.button}
      </header>
      {fold.open && <>
      <TomorrowPriorities game={game} now={now} bare open={open} setOpen={setOpen} />
      {due.length > 0 && (
        <p className="tomorrow-more"><Icon name="calendar" /> Vence mañana: {due.map((q) => q.title).join(' · ')}</p>
      )}
      {back.length > 0 && (
        <p className="tomorrow-more muted"><Icon name="repeat" /> Vuelve mañana: {back.map((q) => q.title).join(' · ')}</p>
      )}
      </>}
    </section>
  );
}

/** Misiones: lo que lleva demasiado tiempo pendiente para lo que aporta. Una decisión por misión. */
export function CleanupPanel({ game, now }: { game: Game; now: number }) {
  const { state, act, toast } = game;
  const stale = staleQuests(state, now);
  if (!stale.length) return null;
  return (
    <section className="panel cleanup" aria-labelledby="cleanup-h">
      <header className="panel-head">
        <div className="with-info">
          <h3 id="cleanup-h">Limpieza</h3>
          <InfoTip label="Por qué sale esto"><p>Misiones de impacto bajo con más de 14 días, o medio con más de 30. Acumular lo que no importa también cuesta: decide y libera la lista.</p></InfoTip>
        </div>
        <span className="count mono">{stale.length}</span>
      </header>
      <ul className="list">
        {stale.slice(0, 3).map((q) => (
          <li key={q.id} className="item cleanup-item">
            <div className="item-body">
              <span className="item-title">{q.title}</span>
              <span className="item-meta muted">{staleAge(q, now)} días pendiente · impacto {impactName(q)}</span>
            </div>
            <div className="item-actions">
              <button className="ghost small" onClick={() => act((s) => keepQuest(s, q.id, Date.now()))} title="Se queda; no vuelve a preguntar en 14 días">La hago</button>
              <button className="ghost small" onClick={() => { act((s) => postponeQuest(s, q.id, Date.now())); toast('Vuelve dentro de una semana', 'info'); }}>Posponer</button>
              <button className="ghost small danger" onClick={() => sureThen({ title: `¿Eliminar «${q.title}»?`, message: 'La misión se borra: una cosa menos que hacer.', confirmLabel: 'Eliminar' }, () => { act((s) => dropQuest(s, q.id)); sfx.undo(); toast('Eliminada: una cosa menos', 'info'); })}>Eliminar</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
