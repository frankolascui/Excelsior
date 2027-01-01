// Panel Foco de Deep Work: elegir modo (sesión libre o Pomodoro), la sesión en marcha con el reloj en grande y las sesiones de hoy.
import { useEffect, useRef, useState } from 'react';
import type { FocusPhase } from './types';
import { CAP_QUEST, questOpts, type Game } from './screens';
import {
  cancelTimer, completeQuest, dayKey, deepWorkMinutesOnDay, focusPercent, pomodoroStatus, pomodoroStep, questXp,
  setPhase, startTimer, stopTimer, timerTotals, XP_RULES,
} from './game';
import { AdjustToday } from './adjust-today';
import { AmbientPanel } from './ambient-ui';
import { Icon } from './icons';
import { InfoTip } from './infotip';
import { MinimalTimer } from './minimal-timer';
import { OnTimePanel } from './on-time-ui';
import { formatHours, productivityWeek, sessionProductivity } from './productivity';
import { RateDialog, SessionRating } from './productivity-ui';
import { SessionEdit } from './session-ui';
import { sfx } from './sfx';
import { ConfirmButton, formatClock, formatMinutes, useNow } from './ui';
import './focus.css';

interface SessionResult {
  id?: string;
  minutes: number;
  xp: number;
  questId: string | null;
  label: string;
  breakMinutes: number;
  distractionMinutes: number;
  distractions: number;
  focusPct: number;
}

const POMO_KEY = 'excelsior:pomodoro';
const POMODOROS = [{ focus: 50, rest: 10 }, { focus: 90, rest: 30 }];
const LAST_MODE_KEY = 'excelsior:dw-last'; // 'free' | '50/10' | '90/30'
function lastMode(): string {
  try {
    const v = localStorage.getItem(LAST_MODE_KEY);
    return v === '50/10' || v === '90/30' ? v : 'free';
  } catch {
    return 'free';
  }
}

const PHASE_LABEL = { focus: 'Foco', break: 'Descanso', distraction: 'Distracción' } as const;

/**
 * El arco del temporizador. Se mueve con requestAnimationFrame directamente sobre el SVG:
 * antes dependía de un repintado de React cada 250 ms con transición CSS, y daba tirones
 * (y en la sesión libre, al cumplir cada minuto, el arco volvía hacia atrás dando la vuelta).
 */
function RingFill({ r, progressAt }: { r: number; progressAt: (t: number) => number }) {
  const ref = useRef<SVGCircleElement>(null);
  const fn = useRef(progressAt);
  fn.current = progressAt;
  const C = 2 * Math.PI * r;
  useEffect(() => {
    let raf = 0;
    let last = -1;
    const paint = () => {
      const p = Math.max(0, Math.min(1, fn.current(Date.now())));
      const off = C * (1 - p);
      // solo se repinta si se mueve al menos medio píxel: menos trabajo con el brillo del trazo
      if (ref.current && Math.abs(off - last) >= 0.5) {
        ref.current.style.strokeDashoffset = String(off);
        last = off;
      }
      raf = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, [C]);
  return <circle ref={ref} cx="140" cy="140" r={r} className="ring-fill" strokeDasharray={C} strokeDashoffset={C * (1 - progressAt(Date.now()))} transform="rotate(-90 140 140)" />;
}

const DIAL_R = 120;
const TICKS = Array.from({ length: 60 }, (_, i) => i);

/** Fondo de la esfera: marcas de minuto, carril y degradado del tema. */
function DialBase() {
  return (
    <>
      <defs>
        <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--c1)" />
          <stop offset="55%" stopColor="var(--c2)" />
          <stop offset="100%" stopColor="var(--c3)" />
        </linearGradient>
      </defs>
      {TICKS.map((i) => (
        <line key={i} x1="140" y1={i % 5 ? 36 : 34} x2="140" y2={i % 5 ? 40 : 43} className={i % 5 ? 'dial-tick' : 'dial-tick major'} transform={`rotate(${i * 6} 140 140)`} />
      ))}
      <circle cx="140" cy="140" r={DIAL_R} className="ring-track" />
    </>
  );
}

const focusTone = (pct: number) => (pct >= 80 ? 'good' : pct >= 60 ? 'mid' : 'bad');

export function DeepWork({ game, preselect, presetIntent = '', autoStart = false, clearPreselect }: { game: Game; preselect: string | null; presetIntent?: string; autoStart?: boolean; clearPreselect: () => void }) {
  const { state, act } = game;
  const now = useNow(250);
  const [questId, setQuestId] = useState<string | null>(preselect);
  const [result, setResult] = useState<SessionResult | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [rating, setRating] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [intent, setIntent] = useState(presetIntent);
  const [mini, setMini] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [pomo, setPomo] = useState(() => {
    try {
      return localStorage.getItem(POMO_KEY) === '90' ? 1 : 0;
    } catch {
      return 0;
    }
  });
  function pickPomo(i: number) {
    setPomo(i);
    try {
      localStorage.setItem(POMO_KEY, String(POMODOROS[i].focus));
    } catch {
      /* ignorado */
    }
  }
  const today = dayKey(now);
  const sessionsToday = state.sessions.filter((x) => dayKey(x.endedAt) === today).reverse();
  const timer = state.activeTimer;
  const linkedQuest = questId ? state.quests.find((q) => q.id === questId && !q.completedAt) : null;
  const finishing = useRef(false);
  const last = lastMode();

  function start(pomodoro?: { focus: number; rest: number }, label = intent) {
    try {
      localStorage.setItem(LAST_MODE_KEY, pomodoro ? `${pomodoro.focus}/${pomodoro.rest}` : 'free');
    } catch {
      /* ignorado */
    }
    act((s) => startTimer(s, linkedQuest?.id ?? null, 0, Date.now(), { intent: label, pomodoro }));
    sfx.start();
    setResult(null);
    setIntent('');
    clearPreselect();
    finishing.current = false;
  }

  // «Empezar Deep Work» desde Hoy o una misión: arranca ya, con el último modo usado.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    if (state.activeTimer) { clearPreselect(); return; }
    const m = lastMode();
    start(POMODOROS.find((p) => `${p.focus}/${p.rest}` === m));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function stop() {
    act((s) => {
      const r = stopTimer(s, Date.now());
      const x = r.session;
      setAsking(x?.id ?? null);
      setResult(x
        ? {
          id: x.id, minutes: x.minutes, xp: r.xp, questId: x.questId, label: x.label, breakMinutes: x.breakMinutes ?? 0,
          distractionMinutes: x.distractionMinutes ?? 0, distractions: x.distractions ?? 0, focusPct: x.focusPct ?? 100,
        }
        : { minutes: 0, xp: 0, questId: null, label: '', breakMinutes: 0, distractionMinutes: 0, distractions: 0, focusPct: 100 });
      return r;
    }, `Sesión limitada a ${XP_RULES.maxSessionMinutes} min.`);
  }

  function phase(p: FocusPhase) {
    act((s) => setPhase(s, p, Date.now()));
    if (p === 'focus') sfx.focus();
    else if (p === 'break') sfx.rest();
    else sfx.distraction();
  }

  const totals = timer ? timerTotals(timer, now) : null;
  const targetMs = timer ? timer.targetMinutes * 60000 : 0;
  const pomoSt = timer ? pomodoroStatus(timer, now) : null;
  const restOver = pomoSt?.restLeft === 0;

  // Cuenta atrás (sesiones antiguas con minutos): al llegar a 0 de foco, suena y se registra sola.
  useEffect(() => {
    if (timer && totals && targetMs > 0 && totals.focusMs >= targetMs && !finishing.current) {
      finishing.current = true;
      sfx.done();
      stop();
    }
  });
  // Pomodoro: al acabar el foco, suena y empieza el descanso; al acabar el descanso, avisa.
  useEffect(() => {
    if (pomoSt && totals?.phase === 'focus' && pomoSt.focusLeft === 0) {
      act((s) => pomodoroStep(s, Date.now()));
      sfx.done();
    }
  });
  const restAlarm = useRef(false);
  useEffect(() => {
    if (restOver && !restAlarm.current) sfx.focus();
    restAlarm.current = restOver;
  }, [restOver]);

  if (timer && totals) {
    const countdown = targetMs > 0;
    const pomoMs = timer.pomodoro ? timer.pomodoro.focus * 60_000 : 0;
    const resting = pomoSt?.restLeft != null;
    let shown = countdown ? Math.max(0, targetMs - totals.focusMs) : totals.focusMs;
    if (pomoSt) shown = resting ? pomoSt.restLeft! : pomoSt.focusLeft;
    /** Avance del anillo en cualquier instante: el anillo se pinta solo, fotograma a fotograma, sin esperar a React. */
    const progressAt = (t: number) => {
      const tt = timerTotals(timer, t);
      const ps = timer.pomodoro ? pomodoroStatus(timer, t) : null;
      if (ps) return ps.restLeft != null ? 1 - ps.restLeft / timer.restMs! : 1 - ps.focusLeft / pomoMs;
      return countdown ? Math.min(1, tt.focusMs / targetMs) : (tt.focusMs % 60000) / 60000;
    };
    const eyebrow = timer.pomodoro
      ? `Pomodoro ${pomoSt!.done + (resting ? 0 : 1)} · ${timer.pomodoro.focus}/${timer.pomodoro.rest}`
      : countdown ? `Cuenta atrás · ${timer.targetMinutes} min` : 'Sesión libre';
    const title = timer.questId ? state.quests.find((q) => q.id === timer.questId)?.title : timer.intent;
    const pct = focusPercent(totals.focusMs, totals.distractionMs);
    const xp = Math.min(XP_RULES.maxSessionMinutes, Math.floor(totals.focusMs / 60000)) * XP_RULES.deepWorkPerMinute;
    return (
      <div className={`screen dw-screen foco focus-screen phase-${totals.phase}`}>
        {mini && (
          <MinimalTimer
            onClose={() => setMini(false)}
            read={(t) => {
              const tt = timerTotals(timer, t);
              const ps = timer.pomodoro ? pomodoroStatus(timer, t) : null;
              const ms = ps ? (ps.restLeft != null ? ps.restLeft : ps.focusLeft) : countdown ? Math.max(0, targetMs - tt.focusMs) : tt.focusMs;
              return { ms, progress: progressAt(t), phase: tt.phase, up: !ps && !countdown };
            }}
          />
        )}
        {adjusting && <AdjustToday game={game} now={now} onClose={() => setAdjusting(false)} />}
        <header className="foco-run-head">
          <p className="eyebrow">{eyebrow}</p>
          {title && <h1 className="focus-label">{title}</h1>}
        </header>
        <div className="ring" role="timer" aria-live="off">
          <svg viewBox="0 0 280 280" aria-hidden="true">
            <DialBase />
            <RingFill r={DIAL_R} progressAt={progressAt} />
          </svg>
          <div className="ring-center">
            <span className="phase-pill">{resting ? (restOver ? 'Descanso terminado' : 'Descanso') : PHASE_LABEL[totals.phase]}</span>
            <span className="ring-time mono">{formatClock(shown)}</span>
            <span className="ring-sub">{resting ? 'de descanso' : countdown || pomoSt ? 'quedan de foco' : 'de foco'} · +{xp} XP</span>
            {timer.pomodoro && (
              <span className="pomo-dots" role="img" aria-label={`${pomoSt!.done} pomodoros completados`}>
                {Array.from({ length: Math.max(3, pomoSt!.done + 1) }, (_, i) => <i key={i} className={i < pomoSt!.done ? 'on' : ''} />)}
              </span>
            )}
          </div>
        </div>

        {/* Sesión olvidada: se pregunta en vez de seguir sumando en silencio. */}
        {totals.focusMs >= XP_RULES.maxSessionMinutes * 60_000 && (
          <p className="still-there" role="status"><strong>¿Seguías ahí?</strong> Solo cuentan {formatMinutes(XP_RULES.maxSessionMinutes)}. Si paraste antes, pulsa «Terminar sesión» y corrige la hora de fin.</p>
        )}
        {resting && timer.restMs && now - (timer.phaseStartedAt ?? now) > timer.restMs + 5 * 60_000 && (
          <p className="still-there" role="status"><strong>¿Seguías ahí?</strong> El bloque acabó hace {formatMinutes(Math.floor((now - (timer.phaseStartedAt ?? now)) / 60_000))}. Solo cuento hasta ahí.</p>
        )}

        <div className="focus-actions">
          {totals.phase === 'focus' ? (
            <button className="phase-btn rest" onClick={() => phase('break')}><Icon name="coffee" /> Descanso</button>
          ) : (
            <button className="primary big" onClick={() => phase('focus')}><Icon name="play" /> {resting ? 'Siguiente pomodoro' : 'Volver al foco'}</button>
          )}
          <button className="secondary big" onClick={stop}><Icon name="stop" /> Terminar sesión</button>
        </div>
        {/* Solo cuando hay algo que contar: a cero no dicen nada. */}
        {(totals.breakMs >= 1000 || totals.distractionMs >= 1000) && (
          <p className="foco-run-facts" aria-label="Tiempo de la sesión">
            {totals.breakMs >= 1000 && <span>Descanso <b className="mono">{formatClock(totals.breakMs)}</b></span>}
            {totals.distractionMs >= 1000 && <span>Distracción <b className="mono">{formatClock(totals.distractionMs)}</b></span>}
            {totals.distractionMs >= 1000 && <span className={focusTone(pct)}>Foco real <b className="mono">{pct} %</b></span>}
          </p>
        )}
        <div className="foco-tools">
          <button className="ghost small mini-open" onClick={() => setMini(true)}><Icon name="maximize" /> Vista mínima</button>
          <button className="ghost small adjust-open" onClick={() => setAdjusting(true)}><Icon name="clock" /> Ajustar hoy</button>
          <ConfirmButton label="Descartar" confirmLabel="Sí, descartar" onConfirm={() => act(cancelTimer)} />
        </div>
        <AmbientPanel />
      </div>
    );
  }

  const week = productivityWeek(state, now);
  const linked = result?.questId ? state.quests.find((q) => q.id === result.questId && !q.completedAt) : null;
  // si corriges o borras la sesión recién guardada, la tarjeta lo refleja
  const live = result?.id ? state.sessions.find((x) => x.id === result.id) : undefined;
  const shown = result && result.id && !live ? null : result && live
    ? {
      ...result, minutes: live.minutes, xp: live.minutes * XP_RULES.deepWorkPerMinute,
      focusPct: live.focusPct ?? 100, distractionMinutes: live.distractionMinutes ?? 0, distractions: live.distractions ?? 0,
    }
    : result;

  return (
    <div className="screen dw-screen foco foco-home">
      {asking && !game.levelUp && <RateDialog game={game} id={asking} onClose={() => setAsking(null)} />}
      <div className="with-info">
        <h1 className="screen-title">Deep Work</h1>
        <InfoTip label="Cómo funciona el Deep Work">
          <p>Durante la sesión puedes marcar Descanso. Al terminar te pregunta si te distrajiste y cuánto: esos minutos se restan del foco. Solo el foco da 1 XP por minuto.</p>
          <p>Foco real = foco ÷ (foco + distracción) × 100.</p>
        </InfoTip>
      </div>

      <OnTimePanel game={game} now={now} startLabel="Empezar" start={(label) => { const m = lastMode(); start(POMODOROS.find((p) => `${p.focus}/${p.rest}` === m), label); }} />

      {result && shown && (
        <section className="panel result" aria-live="polite">
          {result.minutes > 0 ? (
            <>
              <p className="eyebrow">Sesión registrada</p>
              <h2>{formatMinutes(shown.minutes)} de foco · +{shown.xp} XP</h2>
              <div className="focus-stats left">
                <div className={shown.focusPct >= 80 ? 'good' : shown.focusPct >= 60 ? 'mid' : 'bad'}><span className="mono">{shown.focusPct} %</span><span>Foco real</span></div>
                <div><span className="mono">{formatMinutes(shown.breakMinutes)}</span><span>Descanso</span></div>
                <div><span className="mono">{formatMinutes(shown.distractionMinutes)}</span><span>Distracción{shown.distractions ? ` ×${shown.distractions}` : ''}</span></div>
              </div>
              <p className="now-sub">{result.label}</p>
              {result.id && asking !== result.id && <SessionRating key={result.id} game={game} id={result.id} />}
              {result.id && (editing === result.id
                ? <SessionEdit game={game} id={result.id} onDone={() => setEditing(null)} />
                : <button className="link session-fix" onClick={() => setEditing(result.id!)}><Icon name="clock" /> ¿Se te olvidó pararlo? Corregir la hora de fin</button>)}
              {linked && (
                <div className="row">
                  <button className="primary" onClick={() => { act((s) => completeQuest(s, linked.id, Date.now()), CAP_QUEST, questOpts(linked)); setResult({ ...result, questId: null }); }}>
                    <Icon name="check" /> Completar «{linked.title}» (+{questXp(linked)} XP)
                  </button>
                </div>
              )}
            </>
          ) : (
            <p>La sesión tuvo menos de un minuto de foco y no se ha guardado.</p>
          )}
        </section>
      )}

      {linkedQuest && (
        <p className="linked">Para la misión <strong>{linkedQuest.title}</strong> <button className="link" onClick={() => setQuestId(null)}>Desvincular</button></p>
      )}

      {!linkedQuest && (
        <label className="dw-intent">
          <span>¿Qué vas a hacer en esta sesión? <span className="muted">(opcional)</span></span>
          <input id="dw-intent" value={intent} onChange={(e) => setIntent(e.target.value)} maxLength={80} placeholder="Ej. Ejercicios de derivadas, leer el tema 4…" />
        </label>
      )}

      <div className="modes" data-tour="modes">
        <button className="mode-card" onClick={() => start()}>
          <span className="mode-icon" aria-hidden="true"><Icon name="timer" /></span>
          <span className="mode-title">Sesión libre</span>
          <span className="mode-sub">Cronómetro. Paras cuando quieras.</span>
          <span className={last === 'free' ? 'primary wide' : 'secondary wide'}><Icon name="play" /> Empezar</span>
        </button>
        <div className="mode-card as-div">
          <span className="mode-icon" aria-hidden="true"><Icon name="repeat" /></span>
          <span className="mode-title">Pomodoro</span>
          <div className="segmented mode-pick" role="radiogroup" aria-label="Pomodoro: foco y descanso">
            {POMODOROS.map((p, i) => (
              <button key={p.focus} role="radio" aria-checked={pomo === i} className={pomo === i ? 'seg on' : 'seg'} onClick={() => pickPomo(i)}>
                {p.focus} / {p.rest}
              </button>
            ))}
          </div>
          <span className="mode-sub">{POMODOROS[pomo].focus} min de foco y {POMODOROS[pomo].rest} de descanso.</span>
          <button className={last === 'free' ? 'secondary wide' : 'primary wide'} onClick={() => start(POMODOROS[pomo])}><Icon name="play" /> Empezar Pomodoro</button>
        </div>
      </div>

      <div className="foco-pair">
      <AmbientPanel />
      <section className="panel foco-day">
        <header className="panel-head"><h3>Sesiones de hoy</h3><span className="count mono">{formatMinutes(deepWorkMinutesOnDay(state, today))}</span></header>
        {week.rated > 0 && <p className="muted small-text">Últimos 7 días: <b className="mono">{formatHours(week.productive)}</b> productivas de {formatHours(week.focus)} valoradas</p>}
        {sessionsToday.length === 0 ? <p className="empty">Todavía ninguna.</p> : (
          <ul className="list plain">
            {sessionsToday.map((x) => (
              <li key={x.id} className={editing === x.id || rating === x.id ? 'session-row editing' : 'row-between session-row'}>
                <span className="foco-session-t">{x.label}</span>
                <span className="mono muted foco-session-m"><span>
                  {new Date(x.startedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · {formatMinutes(x.minutes)}
                  {x.focusPct !== undefined && ` · ${x.focusPct} % foco`}
                  {x.rating && ` · ${formatHours(sessionProductivity(x)!)} prod.`}
                  {x.measured && ' · corregida'}</span>
                  {editing !== x.id && rating !== x.id && <button className="icon-btn" onClick={() => setRating(x.id)} aria-label={`Valorar ${x.label}`} title={x.rating ? 'Ajustar la valoración' : 'Valorar la sesión'}><Icon name="sliders" /></button>}
                  {editing !== x.id && <button className="icon-btn" onClick={() => setEditing(x.id)} aria-label={`Corregir ${x.label}`} title="Corregir hora de fin"><Icon name="pencil" /></button>}
                </span>
                {editing === x.id && <SessionEdit game={game} id={x.id} onDone={() => setEditing(null)} />}
                {rating === x.id && <SessionRating game={game} id={x.id} start="edit" onDone={() => setRating(null)} />}
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
    </div>
  );
}
