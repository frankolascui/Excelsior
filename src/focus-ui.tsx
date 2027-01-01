// Panel Foco de Deep Work. En reposo y en marcha es la misma esfera: eliges qué y cuánto, pulsas «Empezar» y el reloj arranca ahí mismo.
// El día (sesiones, valoración) y el sonido van al lado en ordenador y debajo en móvil.
import { useEffect, useRef, useState } from 'react';
import type { FocusPhase, Quest } from './types';
import { CAP_QUEST, questOpts, type Game } from './screens';
import {
  cancelTimer, completeQuest, dayKey, deepWorkMinutesOnDay, focusPercent, FOCUS_HABIT_ID, pendingQuests, pomodoroStatus, pomodoroStep, questXp,
  setPhase, startTimer, stopTimer, timerTotals, XP_RULES,
} from './game';
import { AdjustToday } from './adjust-today';
import { AmbientPanel } from './ambient-ui';
import { Icon } from './icons';
import { InfoTip } from './infotip';
import { MinimalTimer } from './minimal-timer';
import { checkBlocks, currentBlock, onTimeWeek } from './on-time';
import { priorityOf, priorityQuests } from './priorities';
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

type ModeId = 'free' | '50/10' | '90/30';
interface Mode { id: ModeId; label: string; pomodoro?: { focus: number; rest: number } }
const MODES: Mode[] = [
  { id: 'free', label: 'Libre' },
  { id: '50/10', label: '50 / 10', pomodoro: { focus: 50, rest: 10 } },
  { id: '90/30', label: '90 / 30', pomodoro: { focus: 90, rest: 30 } },
];
const LAST_MODE_KEY = 'excelsior:dw-last';
function lastMode(): ModeId {
  try {
    return MODES.find((m) => m.id === localStorage.getItem(LAST_MODE_KEY))?.id ?? 'free';
  } catch {
    return 'free';
  }
}
function saveMode(id: ModeId) {
  try {
    localStorage.setItem(LAST_MODE_KEY, id);
  } catch {
    /* ignorado */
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

/** Fondo común de la esfera: marcas de minuto, carril y degradado del tema. */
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

/** En reposo, el arco enseña el ciclo elegido: foco y descanso a escala. En sesión libre queda vacío. */
function CyclePreview({ mode }: { mode: Mode }) {
  if (!mode.pomodoro) return null;
  const C = 2 * Math.PI * DIAL_R;
  const { focus, rest } = mode.pomodoro;
  const gap = 18; // hueco para que los extremos redondos no se pisen
  const a = (C * focus) / (focus + rest);
  return (
    <g transform="rotate(-90 140 140)">
      <circle cx="140" cy="140" r={DIAL_R} className="cycle-focus" strokeDasharray={`${a - gap} ${C}`} strokeDashoffset={-gap / 2} />
      <circle cx="140" cy="140" r={DIAL_R} className="cycle-rest" strokeDasharray={`${C - a - gap} ${C}`} strokeDashoffset={-(a + gap / 2)} />
    </g>
  );
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const focusTone = (pct: number) => (pct >= 80 ? 'good' : pct >= 60 ? 'mid' : 'bad');

export function DeepWork({ game, preselect, presetIntent = '', autoStart = false, clearPreselect }: { game: Game; preselect: string | null; presetIntent?: string; autoStart?: boolean; clearPreselect: () => void }) {
  const { state, act } = game;
  const now = useNow(250);
  const today = dayKey(now);
  const timer = state.activeTimer;
  const block = currentBlock(checkBlocks(state, today, now), now);
  const [questId, setQuestId] = useState<string | null>(preselect);
  const [result, setResult] = useState<SessionResult | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  // Si toca un bloque del calendario, ya viene puesto: basta con pulsar «Empezar».
  const [intent, setIntent] = useState(() => presetIntent || (!preselect && block?.status === 'now' ? block.event.title : ''));
  const [mini, setMini] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [modeId, setModeId] = useState<ModeId>(lastMode);
  const mode = MODES.find((m) => m.id === modeId)!;
  const linkedQuest = questId ? state.quests.find((q) => q.id === questId && !q.completedAt) : undefined;
  const finishing = useRef(false);

  function pickMode(id: ModeId) {
    setModeId(id);
    saveMode(id);
  }

  function start(label = intent, quest: string | null = linkedQuest?.id ?? null) {
    act((s) => startTimer(s, quest, 0, Date.now(), { intent: label, pomodoro: mode.pomodoro }));
    sfx.start();
    setResult(null);
    setIntent('');
    setQuestId(null);
    clearPreselect();
    finishing.current = false;
  }

  // «Empezar Deep Work» desde Hoy o una misión: arranca ya, con el último modo usado.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    if (state.activeTimer) { clearPreselect(); return; }
    start();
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

  // Lo que ya tienes decidido para hoy, a un toque: el bloque del calendario y «Las 3 de hoy» (si es una misión grande, su siguiente submisión).
  const pending = pendingQuests(state, now);
  const prio = priorityQuests(state, today).filter((q) => !q.completedAt).map((q): Quest => pending.find((x) => priorityOf(state, today, x) === q.id) ?? q);
  const quests = linkedQuest && !prio.some((q) => q.id === linkedQuest.id) ? [linkedQuest, ...prio] : prio;
  const blockOn = !!block && !linkedQuest && intent === block.event.title;
  const pickQuest = (q: Quest) => { setIntent(''); setQuestId(q.id === linkedQuest?.id ? null : q.id); };
  const pickBlock = (title: string) => { setQuestId(null); setIntent(blockOn ? '' : title); };
  const blockNote = block?.status === 'now' ? 'Toca ahora' : block?.status === 'late' ? 'Ya pasó su hora' : 'Próximo bloque';

  // si corriges o borras la sesión recién guardada, la tarjeta lo refleja
  const live = result?.id ? state.sessions.find((x) => x.id === result.id) : undefined;
  const shown = result && result.id && !live ? null : result && live
    ? {
      ...result, minutes: live.minutes, xp: live.minutes * XP_RULES.deepWorkPerMinute,
      focusPct: live.focusPct ?? 100, distractionMinutes: live.distractionMinutes ?? 0, distractions: live.distractions ?? 0,
    }
    : result;

  return (
    <div className="screen dw-screen foco">
      {asking && !game.levelUp && <RateDialog game={game} id={asking} onClose={() => setAsking(null)} />}
      {adjusting && <AdjustToday game={game} now={now} start={(label) => start(label, null)} onClose={() => setAdjusting(false)} />}
      <div className="with-info">
        <h1 className="screen-title">Deep Work</h1>
        <InfoTip label="Cómo funciona el Deep Work">
          <p>Di qué vas a hacer, elige el ritmo y pulsa «Empezar». «Libre» es un cronómetro: paras cuando quieras. 50 / 10 y 90 / 30 son minutos de foco y de descanso.</p>
          <p>Durante la sesión puedes marcar Descanso. Al terminar te pregunta si te distrajiste y cuánto: esos minutos se restan del foco. Solo el foco da 1 XP por minuto.</p>
          <p>Foco real = foco ÷ (foco + distracción) × 100.</p>
        </InfoTip>
      </div>

      {result && shown && <ResultCard game={game} result={shown} asking={asking === result.id} onDone={() => setResult({ ...result, questId: null })} onClose={() => setResult(null)} />}

      <div className="foco-grid">
        <section className="panel foco-stage" aria-label="Nueva sesión">
          <div className="foco-what">
            {linkedQuest ? (
              <>
                <span className="foco-q">Vas a avanzar en esta misión</span>
                <p className="foco-linked"><Icon name="nav-misiones" /> <strong>{linkedQuest.title}</strong>
                  <button className="icon-btn" onClick={() => setQuestId(null)} aria-label="Desvincular la misión" title="Desvincular"><Icon name="x" /></button>
                </p>
              </>
            ) : (
              <>
                <label className="foco-q" htmlFor="dw-intent">¿Qué vas a hacer?</label>
                <input id="dw-intent" value={intent} onChange={(e) => setIntent(e.target.value)} maxLength={80} placeholder="Ej. Ejercicios de derivadas" autoComplete="off"
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); start(); } }} />
              </>
            )}
            {(block || quests.length > 0) && (
              <div className="foco-picks" role="group" aria-label="Lo que tienes para hoy">
                {block && (
                  <button type="button" className={blockOn ? 'chip-btn on' : 'chip-btn'} aria-pressed={blockOn} onClick={() => pickBlock(block.event.title)} title={`${block.event.title} · ${blockNote}`}>
                    <Icon name="clock" /> <span className="mono">{block.event.time}</span> <span className="foco-pick-t">{block.event.title}</span>
                  </button>
                )}
                {quests.map((q) => (
                  <button key={q.id} type="button" className={linkedQuest?.id === q.id ? 'chip-btn on' : 'chip-btn'} aria-pressed={linkedQuest?.id === q.id} onClick={() => pickQuest(q)} title={q.title}>
                    <Icon name="nav-misiones" /> <span className="foco-pick-t">{q.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="ring idle" aria-hidden="true">
            <svg viewBox="0 0 280 280"><DialBase /><CyclePreview mode={mode} /></svg>
            <div className="ring-center">
              <span className="ring-time mono">{formatClock((mode.pomodoro?.focus ?? 0) * 60_000)}</span>
              <span className="ring-sub">{mode.pomodoro ? `de foco · ${mode.pomodoro.rest} de descanso` : 'paras cuando quieras'}</span>
            </div>
          </div>

          <div className="foco-go" data-tour="modes">
            <div className="segmented" role="radiogroup" aria-label="Ritmo: foco y descanso en minutos">
              {MODES.map((m) => (
                <button key={m.id} type="button" role="radio" aria-checked={modeId === m.id} className={modeId === m.id ? 'seg on' : 'seg'} onClick={() => pickMode(m.id)}>{m.label}</button>
              ))}
            </div>
            <button className="primary big foco-start" onClick={() => start()}><Icon name="play" /> Empezar</button>
          </div>
        </section>

        <div className="foco-side">
          <DayPanel game={game} now={now} onAdjust={() => setAdjusting(true)} />
          <AmbientPanel />
        </div>
      </div>
    </div>
  );
}

/** La sesión recién terminada: cuánto ha sido, su valoración, corregir la hora y completar la misión. */
function ResultCard({ game, result, asking, onDone, onClose }: { game: Game; result: SessionResult; asking: boolean; onDone: () => void; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  const close = <button className="icon-btn foco-close" onClick={onClose} aria-label="Cerrar el resumen" title="Cerrar"><Icon name="x" /></button>;
  if (result.minutes === 0) return <section className="panel result" aria-live="polite">{close}<p>La sesión tuvo menos de un minuto de foco y no se ha guardado.</p></section>;
  const linked = result.questId ? game.state.quests.find((q) => q.id === result.questId && !q.completedAt) : undefined;
  return (
    <section className="panel result" aria-live="polite">
      {close}
      <p className="eyebrow">Sesión registrada</p>
      <h2>{formatMinutes(result.minutes)} de foco · +{result.xp} XP</h2>
      <p className="foco-run-facts">
        <span>{result.label}</span>
        <span className={focusTone(result.focusPct)}>Foco real <b className="mono">{result.focusPct} %</b></span>
        {result.breakMinutes > 0 && <span>Descanso <b className="mono">{formatMinutes(result.breakMinutes)}</b></span>}
        {result.distractionMinutes > 0 && <span>Distracción <b className="mono">{formatMinutes(result.distractionMinutes)}</b></span>}
      </p>
      {result.id && !asking && <SessionRating key={result.id} game={game} id={result.id} />}
      {result.id && (editing
        ? <SessionEdit game={game} id={result.id} onDone={() => setEditing(false)} />
        : <button className="link session-fix" onClick={() => setEditing(true)}><Icon name="clock" /> ¿Se te olvidó pararlo? Corregir la hora de fin</button>)}
      {linked && (
        <div className="row">
          <button className="primary" onClick={() => { game.act((s) => completeQuest(s, linked.id, Date.now()), CAP_QUEST, questOpts(linked)); onDone(); }}>
            <Icon name="check" /> Completar «{linked.title}» (+{questXp(linked)} XP)
          </button>
        </div>
      )}
    </section>
  );
}

/** El foco de hoy: total, meta (si tienes el hábito Deep Work), sesiones y la semana en una línea. */
function DayPanel({ game, now, onAdjust }: { game: Game; now: number; onAdjust: () => void }) {
  const { state } = game;
  const [open, setOpen] = useState<{ id: string; what: 'edit' | 'rate' } | null>(null);
  const today = dayKey(now);
  const sessions = state.sessions.filter((x) => dayKey(x.endedAt) === today).reverse();
  const minutes = deepWorkMinutesOnDay(state, today);
  const goal = state.habits.find((h) => h.id === FOCUS_HABIT_ID)?.focusMin;
  const week = productivityWeek(state, now);
  const onTime = onTimeWeek(state, now);
  const close = () => setOpen(null);
  return (
    <section className="panel foco-day" aria-labelledby="foco-day-h" data-testid="on-time">
      <header className="panel-head">
        <h3 id="foco-day-h">Foco de hoy</h3>
        <button className="ghost small" onClick={onAdjust}>Ajustar hoy</button>
      </header>
      <p className="foco-total"><b className="mono">{formatMinutes(minutes)}</b>{goal ? <span className="muted">{minutes >= goal ? 'meta cumplida' : `de ${formatMinutes(goal)}`}</span> : null}</p>
      {goal ? <div className="goal-bar" role="progressbar" aria-label="Meta de foco de hoy" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, minutes)}><i style={{ width: `${Math.min(100, (minutes / goal) * 100)}%` }} /></div> : null}
      {sessions.length === 0 ? <p className="muted small-text">Todavía ninguna sesión.</p> : (
        <ul className="list plain foco-sessions">
          {sessions.map((x) => (
            <li key={x.id} className="session-row">
              <div className="foco-session">
                <span className="foco-session-t">{x.label}</span>
                <span className="muted foco-session-m">
                  {hhmm(x.startedAt)} · {formatMinutes(x.minutes)}
                  {x.focusPct !== undefined && x.focusPct < 100 && ` · ${x.focusPct} % foco`}
                  {x.rating && ` · ${formatHours(sessionProductivity(x)!)} prod.`}
                  {x.measured && ' · corregida'}
                </span>
                <span className="foco-session-b">
                  <button className="icon-btn" aria-expanded={open?.id === x.id && open.what === 'rate'} onClick={() => setOpen({ id: x.id, what: 'rate' })} aria-label={`Valorar ${x.label}`} title={x.rating ? 'Ajustar la valoración' : 'Valorar la sesión'}><Icon name="sliders" /></button>
                  <button className="icon-btn" aria-expanded={open?.id === x.id && open.what === 'edit'} onClick={() => setOpen({ id: x.id, what: 'edit' })} aria-label={`Corregir ${x.label}`} title="Corregir hora de fin"><Icon name="pencil" /></button>
                </span>
              </div>
              {open?.id === x.id && (open.what === 'edit'
                ? <SessionEdit game={game} id={x.id} onDone={close} />
                : <SessionRating game={game} id={x.id} start="edit" onDone={close} />)}
            </li>
          ))}
        </ul>
      )}
      {(week.rated > 0 || onTime.total > 0) && (
        <p className="muted small-text foco-week">
          Últimos 7 días:{week.rated > 0 && <> <b className="mono">{formatHours(week.productive)}</b> productivas de {formatHours(week.focus)} valoradas</>}
          {week.rated > 0 && onTime.total > 0 && ' ·'}{onTime.total > 0 && ` ${onTime.onTime} de ${onTime.total} bloques a su hora`}
        </p>
      )}
    </section>
  );
}
