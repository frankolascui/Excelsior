// Panel de cierre del día: se abre solo en la franja que elijas (por defecto 20–23) y cierra todo de una pasada.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Game } from './screens';
import { restingOn, completeQuest, dayKey, isHabitDone, shiftDay, stopTimer, toggleHabit } from './game';
import { sfx } from './sfx';
import { Icon } from './icons';
import { addBlockFor } from './life';
import { PriorityPicker } from './priorities-ui';
import { pushToTomorrow, priorityQuests } from './priorities';
import { healthSettings } from './health-store';
import { blockOf, closeDay, closeStamp, closingRef, plusHour, habitsToClose, pendingToday, loadWindow, saveWindow, windowMinutes, isLocked, loadDismissed, loadUnlocked, markDismissed, shouldAutoOpen, type CloseWindow } from './dayclose';
import { dayLog } from './life';
import { healthFounded } from './health';
import { SleepClockCard } from './health-diary-ui';
import { openSystemHabit } from './nav-state';
import { TimeGrid } from './agenda-ui';
import { shortDate, useNow } from './ui';
import { useBackClose } from './back';

const STEPS = ['Hoy', 'Mañana', 'Tú', 'Sueño'] as const;

export function DayClosePanel({ game, auto, onClose, onDismiss }: { game: Game; /** Abierto solo a la hora fijada: ya no hay vuelta atrás, hay que cerrar el día. */ auto: boolean; onClose: () => void; onDismiss: () => void }) {
  const { state, act, toast } = game;
  // si el cierre se hace de madrugada, el día que se cierra es el de ayer
  const [now] = useState(() => closingRef(Date.now(), loadWindow(), healthSettings()));
  const today = dayKey(now);
  const tomorrow = dayKey(shiftDay(now, 1));
  const saved = dayLog(state, today);
  const sleep = healthFounded(state);
  const steps = sleep ? STEPS : STEPS.slice(0, 3);
  const [step, setStep] = useState(0);
  const [advanced, setAdvanced] = useState(saved?.advanced ?? '');
  const [thanks, setThanks] = useState(saved?.thanks ?? '');
  const [improve, setImprove] = useState(saved?.improve ?? '');
  const [picking, setPicking] = useState(false);
  const [times, setTimes] = useState<Record<string, string>>({});
  const last = step === steps.length - 1;
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { card.current?.scrollTo({ top: 0 }); }, [step]); // cada paso empieza por su título
  useBackClose(!auto, onDismiss);

  const pending = pendingToday(state, now);
  const habits = habitsToClose(state, now);
  const habitsDone = habits.filter((h) => isHabitDone(state, h.id, today)).length;
  const chosen = priorityQuests(state, tomorrow);

  function later(id: string) {
    const r = pushToTomorrow(state, id, now);
    if (!r.ok) { sfx.error(); toast('Mañana ya tiene tres. Quita una primero.', 'info'); return; }
    act(() => r.state);
    sfx.confirm();
  }
  function block(id: string, title: string) {
    const t = times[id] || '09:00';
    act((s) => addBlockFor(s, { kind: 'quest', id }, title, { day: tomorrow, time: t, end: plusHour(t) }, now));
    sfx.confirm();
  }
  function finish(after?: () => void) {
    act((s) => closeDay(s, { advanced, thanks, improve }, now));
    sfx.victory();
    toast('Día cerrado. Descansa.', 'info');
    onClose();
    after?.();
  }

  return (
    <div className="dc-overlay" role="dialog" aria-modal="true" aria-labelledby="dc-h" data-testid="dayclose-panel">
      <div ref={card} className={`overlay-card dc-card${step === 1 ? ' wide' : ''}`}>
        <div className="dc-bars" aria-hidden="true">
          {steps.map((s, i) => <span key={s} className={i < step ? 'on done' : i === step ? 'on' : ''} />)}
        </div>
        <p className="dc-step muted">{steps[step]} · {step + 1} de {steps.length}</p>
        <h2 id="dc-h"><Icon name="moon" /> {step === 0 ? 'Cierra el día' : step === 1 ? 'Prepara mañana' : step === 2 ? 'Cierra la cabeza' : 'A dormir'}</h2>

        {step === 0 && (
          <>
            <p className="muted small-text">{pending.length === 0 && habitsDone === habits.length ? 'Todo al día. Pasa al siguiente.' : 'Marca lo que falte o pásalo a mañana.'}</p>
            {pending.length > 0 && (
              <ul className="dc-list">
                {pending.map((q) => (
                  <li key={q.id}>
                    <button className="check" aria-label={`Completar ${q.title}`} onClick={() => act((s) => completeQuest(s, q.id, closeStamp(now, Date.now())), undefined, { party: q.type === 'main' })}>✓</button>
                    <span className="dc-title">{q.title}</span>
                    <button className="ghost small" onClick={() => later(q.id)}>→ mañana</button>
                  </li>
                ))}
              </ul>
            )}
            {habits.length > 0 && (
              <>
                <p className="eyebrow">Hábitos de hoy · {habitsDone}/{habits.length}</p>
                <ul className="dc-list">
                  {habits.map((h) => {
                    const done = isHabitDone(state, h.id, today);
                    return (
                      <li key={h.id} className={done ? 'done' : ''}>
                        <button className={done ? 'check checked' : 'check'} aria-pressed={done} aria-label={`${done ? 'Desmarcar' : 'Marcar'} ${h.name}`}
                          onClick={() => act((s) => toggleHabit(s, h.id, Date.now(), today), undefined, { sound: 'habit' })}>✓</button>
                        <span className="dc-title">{h.name}</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        )}

        {step === 1 && (
          <div className="dc-cols">
            <div className="dc-side">
              <p className="eyebrow"><Icon name="sunrise" /> Las 3 de mañana</p>
              {picking
                ? <PriorityPicker game={game} day={tomorrow} onDone={() => setPicking(false)} compact />
                : (
                  <>
                    {chosen.length === 0 && <p className="muted small-text">Decídelas hoy y mañana empiezas sabiendo qué hacer.</p>}
                    <ul className="dc-list">{chosen.map((q) => {
                      const b = blockOf(state, q.id, tomorrow);
                      return (
                        <li key={q.id} className="dc-prio">
                          <span className="dc-title">{q.title}</span>
                          {b
                            ? <span className="dc-block mono"><Icon name="clock" /> {b.time}</span>
                            : <span className="dc-time">
                              <input type="time" aria-label={`Hora de ${q.title}`} value={times[q.id] ?? '09:00'} onChange={(e) => setTimes({ ...times, [q.id]: e.target.value })} />
                              <button className="ghost small" onClick={() => block(q.id, q.title)}>Bloque</button>
                            </span>}
                        </li>
                      );
                    })}</ul>
                    <button className="secondary small" onClick={() => setPicking(true)}>{chosen.length ? 'Cambiar' : 'Elegir'}</button>
                  </>
                )}
              <p className="muted small-text dc-hint">Ponles hora y entran en el calendario de mañana.</p>
            </div>
            <div className="dc-grid" data-testid="dayclose-calendar">
              <p className="eyebrow"><Icon name="calendar" /> Mañana · {shortDate(tomorrow)}</p>
              <TimeGrid game={game} days={[tomorrow]} now={now} />
            </div>
          </div>
        )}

        {step === 2 && (
          <>
            <label className="field"><span>¿Qué has avanzado hoy?</span>
              <textarea id="dc-advanced" rows={2} maxLength={600} value={advanced} onChange={(e) => setAdvanced(e.target.value)} placeholder="Resultados, no horas" /></label>
            <label className="field"><span>¿Por qué estás agradecido?</span>
              <input id="dc-thanks" maxLength={200} value={thanks} onChange={(e) => setThanks(e.target.value)} placeholder="Una cosa, aunque sea pequeña" /></label>
            <label className="field"><span>¿Qué mejorarías mañana?</span>
              <input id="dc-improve" maxLength={200} value={improve} onChange={(e) => setImprove(e.target.value)} placeholder="Una cosa concreta" /></label>
          </>
        )}

        {step === 3 && sleep && <SleepClockCard onRecord={() => finish(() => openSystemHabit('health'))} />}

        <div className="dc-actions">
          {step === 0 ? (auto ? <span /> : <button className="ghost" onClick={onDismiss}>Ahora no</button>) : <button className="ghost" onClick={() => setStep(step - 1)}>Atrás</button>}
          {last
            ? <button className="primary" onClick={() => finish()} data-testid="dayclose-finish"><Icon name="check" /> Cerrar el día</button>
            : <button className="primary" onClick={() => setStep(step + 1)} data-testid="dayclose-next">Siguiente <Icon name="arrow-right" /></button>}
        </div>
      </div>
    </div>
  );
}

/** Ajustes: cuándo se abre solo el cierre del día. */
export function CloseWindowSetting() {
  const [w, setW] = useState<CloseWindow>(loadWindow);
  const hs = healthSettings();
  const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const fmt = ([a, b]: [number, number]) => `${hm(a)} a ${hm(b)}`;
  const upd = (p: Partial<CloseWindow>) => { const n = { ...w, ...p }; setW(n); saveWindow(n); };
  const hours = Array.from({ length: 24 }, (_, i) => i);
  return (
    <>
      <h4 className="sub-h">Cierre del día</h4>
      <div className="settings-row set-line">
        <label className="switch">
          <input type="checkbox" role="switch" checked={w.auto} onChange={(e) => upd({ auto: e.target.checked })} />
          <span className="switch-track" aria-hidden="true" />
          <span>Abrirlo solo</span>
        </label>
        <select className="set-select" aria-label="Franja del cierre" value={w.sleep ? 'sleep' : 'custom'} disabled={!w.auto} onChange={(e) => upd({ sleep: e.target.value === 'sleep' })}>
          <option value="sleep">Según mi sueño</option>
          <option value="custom">Horas a elegir</option>
        </select>
        {!w.sleep && (
          <span className="set-range">
            <label htmlFor="cw-from">de</label>
            <select id="cw-from" className="set-select" value={w.from} disabled={!w.auto} onChange={(e) => upd({ from: Number(e.target.value) })}>
              {hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
            </select>
            <label htmlFor="cw-to">a</label>
            <select id="cw-to" className="set-select" value={w.to} disabled={!w.auto} onChange={(e) => upd({ to: Number(e.target.value) })}>
              {hours.slice(1).concat(24).map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
            </select>
          </span>
        )}
      </div>
      <p className="muted small">{w.sleep
        ? `Se abre una vez al día, desde 1 h antes de tu hora de dormir hasta 1 h antes de levantarte (${fmt(windowMinutes(w, hs))}). Las horas salen de tu plan de sueño en Salud.`
        : 'Se abre una vez al día, dentro de esa franja, si usas la app.'}</p>
    </>
  );
}



/** Pantalla del reloj: con el día cerrado y dentro de la franja, la app no se usa más. */
function ClockLock() {
  const now = useNow(1000);
  const d = new Date(now);
  const hm = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return (
    <div className="dc-lock" role="dialog" aria-modal="true" aria-label="Día cerrado" data-testid="dayclose-lock">
      <p className="dc-lock-time mono">{hm}</p>
      <p className="dc-lock-sub"><Icon name="moon" /> Día cerrado. Descansa.</p>
    </div>
  );
}

/** Abre el cierre solo en la franja, lo abre a mano desde Hoy y deja el reloj cuando el día ya está cerrado. */
export function DayCloseGate({ game, blocked }: { game: Game; blocked: boolean }) {
  const now = useNow(15_000);
  const [closing, setClosing] = useState(false);
  const [auto, setAuto] = useState(false);
  const [unlocked] = useState(loadUnlocked);
  useEffect(() => {
    const open = () => { setAuto(false); setClosing(true); };
    addEventListener('excelsior:open-dayclose', open);
    return () => removeEventListener('excelsior:open-dayclose', open);
  }, []);
  // Deep Work se para solo al abrir el cierre del día, y si el descanso lleva más de 1 h.
  const timer = game.state.activeTimer;
  useEffect(() => {
    if (!timer) return;
    const overRest = (timer.phase ?? 'focus') === 'break' && now - (timer.phaseStartedAt ?? timer.startedAt) > 3_600_000;
    if (!closing && !overRest) return;
    game.act((st) => stopTimer(st, Date.now()));
    game.toast(closing ? 'Deep Work parado al abrir el cierre del día.' : 'Deep Work parado: llevabas más de 1 h de descanso.', 'info');
  }, [closing, now, timer]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (closing || blocked) return;
    const check = () => { if (!restingOn(game.state, dayKey(Date.now())) && shouldAutoOpen(game.state, Date.now(), loadWindow(), loadDismissed(), healthSettings())) { setAuto(true); setClosing(true); } };
    check();
    const id = setInterval(check, 60_000);
    return () => clearInterval(id);
  }, [closing, blocked, game.state]);
  const w = loadWindow();
  const hs = healthSettings();
  const day = dayKey(closingRef(now, w, hs));
  const locked = !closing && !blocked && isLocked(game.state, now, w, unlocked, hs);
  return (
    <>
      {closing && <DayClosePanel game={game} auto={auto} onClose={() => setClosing(false)} onDismiss={() => { markDismissed(day); setClosing(false); }} />}
      {locked && <ClockLock />}
    </>
  );
}
