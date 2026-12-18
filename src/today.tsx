// Barra de Hoy: lo que llevas hoy de un vistazo (XP, foco, misiones, hábitos) y tu racha de días activos.
import { useState } from 'react';
import type { GameState } from './types';
import { currentStudyPause, dailyCap, dayKey, deepWorkMinutesOnDay, habitSatisfied, isHabitDone, xpOnDay } from './game';
import { activeDayStreak } from './core';
import { academyFounded, cardsToday, ACADEMY_HABIT_ID } from './academy-game';
import { decayWarning, recentDecay } from './decay';
import { todayReminders } from './life';
import { formatMinutes } from './ui';
import { tasksToday } from './academy/study/plan';
import { Icon, type IconName } from './icons';

function Tile({ icon, value, label, sub, ratio, hot, extra = '' }: { icon: IconName; value: string; label: string; sub?: string; ratio?: number; hot?: boolean; extra?: string }) {
  return (
    <div className={`today-tile${hot ? ' hot' : ''}${extra}`}>
      <Icon name={icon} className="today-ico" />
      <div className="today-txt">
        <span className="today-val mono">{value}</span>
        <span className="today-lbl">{label}{sub && <span className="muted"> · {sub}</span>}</span>
        {ratio !== undefined && <span className="today-bar" aria-hidden="true"><span style={{ width: `${Math.min(1, ratio) * 100}%` }} /></span>}
      </div>
    </div>
  );
}

export function TodayStrip({ state, now }: { state: GameState; now: number }) {
  const today = dayKey(now);
  const xp = xpOnDay(state, today);
  const questXp = xpOnDay(state, today, 'quest');
  const habitXp = xpOnDay(state, today, 'habit');
  const capQ = dailyCap(state, 'quest', now);
  const capH = dailyCap(state, 'habit', now);
  const minutes = deepWorkMinutesOnDay(state, today);
  // hábitos de hoy: los diarios y los semanales que aún no has cumplido esta semana (o que marcaste hoy)
  const due = state.habits.filter((h) => h.frequency !== 'weekly' || isHabitDone(state, h.id, today) || !habitSatisfied(state, h, now));
  const habitsDone = due.filter((h) => isHabitDone(state, h.id, today)).length;
  const streak = activeDayStreak(state, now);
  const capped = questXp >= capQ || habitXp >= capH;
  const warn = decayWarning(state, now);
  const lost = recentDecay(state, now);
  // La «x» oculta el aviso el resto del día; mañana vuelve si sigue haciendo falta.
  const [hideDay, setHideDay] = useState(() => { try { return localStorage.getItem('excelsior:decay-off'); } catch { return null; } });
  const hideNote = () => { try { localStorage.setItem('excelsior:decay-off', today); } catch { /* sin almacenamiento */ } setHideDay(today); };
  return (
    <>
    <section className="today-strip" aria-label="Tu día">
      <Tile icon="zap" value={`+${xp}`} label="XP hoy" sub={capped ? 'tope' : undefined} hot={xp > 0} />
      <Tile icon="hourglass" value={formatMinutes(minutes)} label="de foco" hot={minutes > 0} />
      {due.length > 0 && <Tile icon="repeat" value={`${habitsDone}/${due.length}`} label="hábitos" ratio={habitsDone / due.length} hot={habitsDone === due.length} />}
      {(() => {
        const rem = todayReminders(state, now);
        const left = rem.filter((r) => !r.doneAt).length;
        return <Tile icon="bell" value={rem.length ? `${rem.length - left}/${rem.length}` : '0'} label="recordatorios" ratio={rem.length ? (rem.length - left) / rem.length : undefined} hot={rem.length > 0 && left === 0} />;
      })()}
      <Tile
        icon="flame"
        value={`${streak.days}`}
        label={streak.days === 1 ? 'día seguido' : 'días seguidos'}
        sub={streak.days > 0 && !streak.today ? 'falta hoy' : undefined}
        hot={streak.today && streak.days > 1}
        extra={streak.days > 0 ? ` streak-tile${streak.today ? ' lit' : ' pending'}` : ''}
      />
    </section>
    {(warn || (lost > 0 && xp === 0)) && hideDay !== today && (
      <p className="decay-note small-text" role="status" data-testid="decay-note">
        <Icon name="alert" />
        <span>{warn
          ? <>Ayer no hiciste nada. Si hoy tampoco, pierdes {warn.lose > 0 ? <b>{warn.lose} XP</b> : 'XP'} (el 5 % de lo que llevas de nivel) y cada día parado, otro tanto. Nunca bajas de nivel.{lost > 0 && <> Esta semana ya has perdido <b>{lost} XP</b>.</>}</>
          : <>Has perdido <b>{lost} XP</b> por días sin actividad esta semana. Con cualquier cosa que hagas hoy se para.</>}</span>
        <button type="button" className="icon-btn decay-x" onClick={hideNote} aria-label="Ocultar el aviso hoy" title="Ocultar hoy"><Icon name="x" /></button>
      </p>
    )}
    </>
  );
}

/** Panel de Academy en Hoy: solo si usas Academy. Una línea: repasadas hoy, minutos y botón para repasar. */
export function AcademyPanel({ state, now }: { state: GameState; now: number }) {
  if (!academyFounded(state)) return null;
  const today = dayKey(now);
  const cards = cardsToday(state, now);
  const minutes = state.sessions.filter((x) => x.study && dayKey(x.endedAt) === today).reduce((n, x) => n + Math.round((x.endedAt - x.startedAt) / 60_000), 0);
  const done = isHabitDone(state, ACADEMY_HABIT_ID, today);
  const pause = currentStudyPause(state, now);
  const paused = !!pause && pause.from <= today;
  const tasks = tasksToday(new Date(now));
  return (
    <section className="panel academy-today" aria-label="Academy" data-testid="academy-today">
      <div className="academy-today-row">
      <p className="academy-today-txt">
        <Icon name="books" />
        <b>Academy</b>
        <span className="muted"> · {paused ? 'tarjetas en pausa' : done ? 'estudio de hoy hecho' : cards > 0 ? `${cards} repasadas hoy${minutes ? ` · ${formatMinutes(minutes)}` : ''}` : 'aún sin repasar hoy'}</span>
      </p>
      <button className={paused || done ? 'secondary' : 'primary'} onClick={() => { location.hash = '#academy'; }}>{paused ? 'Abrir' : 'Repasar'}</button>
      </div>
      {tasks.length > 0 && (
        <ul className="academy-today-list" data-testid="academy-today-tasks">
          {tasks.slice(0, 4).map((t, i) => <li key={i}><a href="#academy"><span className="muted">{t.examTitle}:</span> {t.text}{t.minutes ? <span className="muted"> · {t.minutes} min</span> : null}</a></li>)}
          {tasks.length > 4 && <li className="muted">+{tasks.length - 4} más en Academy</li>}
        </ul>
      )}
    </section>
  );
}
