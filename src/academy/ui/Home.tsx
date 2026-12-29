// Hoy, la portada de Academy: qué estudiar ahora, en orden, y cómo llegas a tus exámenes.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { studyBridge } from '../bridge';
import { BUDGET_OPTIONS, EXAM_BUDGET_OPTIONS } from '../study/budget';
import { examStatus } from '../study/exams';
import { routeToHash } from '../study/logic';
import { useOverview, type Overview, type TopicState } from '../study/overview';
import { topicOrder } from '../study/path';
import type { DayTask } from '../study/plan';
import { sfx } from '../sfx';
import { friendly } from './CardsPanel';
import { ExamRow } from './ExamsHome';
import { Icon } from './Icon';
import { cachedToday, prefetchToday, restartToday, type loadQueue, type TodayData } from './Review';

export const stepHref = (t: TopicState): string => {
  const { subject_id: subjectId, id: topicId } = t.topic;
  const go = t.next.go;
  return go === 'tarjetas' ? routeToHash({ view: 'repasar', subjectId, topicIds: [topicId] })
    : go === 'pestaña' ? routeToHash({ view: 'asignatura', subjectId, topicId, step: t.next.step })
    : routeToHash({ view: 'simulacro', subjectId, examId: go.sim });
};

/** El tema que más te conviene ahora: examen más cercano y, dentro, el que peor va. */
export function bestTopic(ov: Overview | null): TopicState | null {
  if (!ov) return null;
  const list = [...ov.topics.values()].filter((t) => !t.next.done);
  return list.sort((a, b) => topicOrder({ score: a.progress.score, daysLeft: a.daysLeft }) - topicOrder({ score: b.progress.score, daysLeft: b.daysLeft }))[0] ?? null;
}

const taskHref = (t: DayTask) => t.kind === 'simulacro' && t.examId ? routeToHash({ view: 'simulacro', subjectId: t.subjectId, examId: t.examId })
  : t.kind === 'simulacro' || t.kind === 'fallos' ? routeToHash({ view: 'simulacros', subjectId: t.subjectId })
  : routeToHash({ view: 'asignatura', subjectId: t.subjectId, topicId: t.topicId, step: t.topicId ? (t.kind === 'ejercicios' ? 'practicar' : 'entender') : undefined });

/** Tareas que se tachan aquí (las demás se dan por hechas solas al hacerlas). */
const TICKABLE = new Set(['tema', 'ejercicios', 'ultimo', 'fallos']);

export function Home({ strip, settings }: { strip: ReactNode; settings: ReactNode }) {
  const ov = useOverview();
  const [data, setData] = useState<TodayData | null>(cachedToday);
  const [error, setError] = useState<string | null>(null);
  const [editBudget, setEditBudget] = useState(false);
  const [budgetMin, setBudgetMin] = useState(studyBridge.budgetMin);
  const [examBudget, setExamBudget] = useState(studyBridge.examBudgetMin);
  const first = useRef(true);

  useEffect(() => {
    let alive = true;
    if (!first.current) restartToday(); // al cambiar los minutos hay que recalcular aunque ya hubiera una cuenta en marcha
    first.current = false;
    prefetchToday()
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e) => { if (alive) setError(friendly(e.message)); });
    return () => { alive = false; };
  }, [budgetMin, examBudget]);

  const pick = (min: number | null) => { studyBridge.setBudget?.(min); studyBridge.budgetMin = min; setBudgetMin(min); setEditBudget(false); sfx.tick(); };
  const pickExam = (min: number | null) => { studyBridge.setExamBudget?.(min); studyBridge.examBudgetMin = min; setExamBudget(min); setEditBudget(false); sfx.tick(); };

  const head = (
    <header className="home-head">
      <h1 className="section-title">Hoy</h1>
      {strip}
    </header>
  );

  if (ov && !ov.subjects.length) return (
    <section className="stack home">
      {head}
      <div className="panel home-empty">
        <h2>Empieza por una asignatura</h2>
        <p className="muted">Dentro creas temas. Cada tema es un camino: entender, recordar, practicar y comprobar.</p>
        <a className="primary" href={routeToHash({ view: 'estanteria' })} onClick={() => sfx.open()}><Icon name="plus" /> Crear asignatura</a>
      </div>
      {settings}
    </section>
  );

  const budget = data && <BudgetLine budget={data.budget} budgetMin={budgetMin} examBudget={examBudget} period={data.period ?? null} editing={editBudget} onEdit={() => { setEditBudget(!editBudget); sfx.tick(); }} onPick={pick} onPickExam={pickExam} />;
  return (
    <section className="stack home">
      {head}
      <Session data={data} error={error} ov={ov} budget={budget} />
      {ov && ov.exams.length > 0 && (
        <section className="panel home-exams" aria-labelledby="home-exams-h">
          <header className="home-sub"><h2 id="home-exams-h">Próximos exámenes</h2><a className="link" href={routeToHash({ view: 'examenes' })} onClick={() => sfx.page()}>Ver todos</a></header>
          <ul className="exam-list">{ov.exams.slice(0, 3).map((e) => <ExamRow key={e.exam.id} e={e} />)}</ul>
        </section>
      )}
      {data?.week && data.week.length > 0 && <Week week={data.week} />}
      <details className="fold home-settings" data-testid="study-settings" open={!!studyBridge.pause}>
        <summary><Icon name="clock" size={16} /> Ajustes de estudio</summary>
        <div className="stack">
          {settings}
          <p className="small">
            {data?.tune ? 'Ya tienes respuestas para ajustar las tarjetas a tu memoria.' : 'Ajusta las tarjetas a tu memoria cuando tengas bastantes repasos.'}{' '}
            <a className="link" href={routeToHash({ view: 'ajustar' })} onClick={() => sfx.open()}>Ajustar FSRS</a>
          </p>
        </div>
      </details>
    </section>
  );
}

/** La sesión de hoy: tarjetas, tareas del plan y correcciones, en el orden en que conviene hacerlas. */
function Session({ data, error, ov, budget }: { data: TodayData | null; error: string | null; ov: Overview | null; budget: ReactNode }) {
  const [, tick] = useState(0);
  const pause = studyBridge.pause;
  if (pause) return (
    <div className="today panel" data-testid="today-paused">
      <div className="today-main">
        <div>
          <p className="today-num">Tarjetas en pausa</p>
          <p className="small muted">{pause.until ? `Vuelven el ${new Date(new Date(`${pause.until}T12:00:00`).getTime() + 86_400_000).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}.` : 'Hasta que la reanudes.'} Al volver, las fechas de repaso se mueven los días de pausa.</p>
        </div>
        <a className="secondary" href={routeToHash({ view: 'repasar', extra: !data || data.total.nuevas + data.total.aprendiendo + data.total.repaso === 0 })} onClick={() => sfx.open()}><Icon name="play" /> Repasar igualmente</a>
      </div>
    </div>
  );
  if (error && !data) return <div className="today panel"><p className="muted small">{error}</p></div>;
  if (!data) return (
    <div className="today panel" aria-busy="true" data-testid="today-loading">
      <div className="today-main"><p className="today-num muted">Contando tarjetas…</p></div>
    </div>
  );

  const sum = data.total.nuevas + data.total.aprendiendo + data.total.repaso;
  const isDone = (t: DayTask) => !!t.key && !!studyBridge.doneTasks?.has(t.key);
  const tasks = data.tasks ?? [];
  const todo = tasks.filter((t) => !isDone(t)).length;
  // Un simulacro que ya está en el plan de hoy no sale dos veces.
  const planned = new Set(tasks.map((t) => t.examId).filter(Boolean));
  const toFix = (ov?.sims ?? []).filter((s) => examStatus(s) === 'sin-corregir' && !planned.has(s.id));
  const steps = (sum > 0 ? 1 : 0) + todo + toFix.length;
  const best = tasks.length ? null : bestTopic(ov);
  const nameOf = (sid: string) => ov?.subjects.find((s) => s.id === sid);

  return (
    <div className="today panel">
      <div className="today-main">
        <div>
          <p className="today-num">{sum > 0 ? `${sum} ${sum === 1 ? 'tarjeta' : 'tarjetas'}` : steps ? `${steps} ${steps === 1 ? 'tarea' : 'tareas'}` : 'Todo hecho'}</p>
          <p className="small muted">{steps === 0 ? 'No queda nada para hoy.' : sum > 0 ? (steps > 1 ? `y ${steps - 1} ${steps === 2 ? 'tarea' : 'tareas'} más. Empieza por las tarjetas.` : 'Es lo único que toca hoy.') : 'Tarjetas al día.'}</p>
        </div>
        {sum > 0
          ? <a className="primary" href={routeToHash({ view: 'repasar' })} onClick={() => sfx.open()}><Icon name="play" /> Repasar todo</a>
          : <a className="secondary" href={routeToHash({ view: 'repasar', extra: true })} onClick={() => sfx.open()}><Icon name="play" /> Repasar igualmente</a>}
      </div>

      {(sum > 0 || tasks.length > 0 || toFix.length > 0) && (
        <ol className="session" data-testid="today-tasks">
          {sum > 0 && (
            <li>
              <span className="session-mark"><Icon name="cards" size={16} /></span>
              <div className="session-main">
                <a href={routeToHash({ view: 'repasar' })} onClick={() => sfx.open()}>Repasa tus tarjetas</a>
                <span className="session-meta small">
                  {data.total.repaso > 0 && <span className="pill due">{data.total.repaso} repaso</span>} {data.total.aprendiendo > 0 && <span className="pill learn">{data.total.aprendiendo} aprendiendo</span>} {data.total.nuevas > 0 && <span className="pill new">{data.total.nuevas} nuevas</span>}
                </span>
                {data.bySubject.length > 1 && (
                  <span className="session-split small">
                    {data.bySubject.map(({ s, n }) => (
                      <a key={s.id} href={routeToHash({ view: 'repasar', subjectId: s.id })} onClick={() => sfx.open()} style={{ '--spine': s.color } as React.CSSProperties}><span className="dot" /> {s.name} <strong>{n}</strong></a>
                    ))}
                  </span>
                )}
              </div>
            </li>
          )}
          {toFix.map((s) => (
            <li key={s.id} style={{ '--spine': nameOf(s.subject_id)?.color ?? 'var(--c2)' } as React.CSSProperties}>
              <span className="session-mark"><Icon name="exam" size={16} /></span>
              <div className="session-main">
                <a href={routeToHash({ view: 'simulacro', subjectId: s.subject_id, examId: s.id })} onClick={() => sfx.open()}>Corrige «{s.title}»</a>
                <span className="session-meta small muted"><span className="dot" /> {nameOf(s.subject_id)?.name ?? 'Simulacro'}</span>
              </div>
            </li>
          ))}
          {tasks.map((t, i) => {
            const done = isDone(t);
            const can = !!t.key && !!studyBridge.toggleTask && TICKABLE.has(t.kind);
            return (
              <li key={t.key ?? i} className={done ? 'done' : undefined} style={{ '--spine': t.color ?? 'var(--c2)' } as React.CSSProperties}>
                {can
                  ? <button type="button" className="session-mark tick" aria-pressed={done} aria-label={done ? `Desmarcar: ${t.text}` : `Hecho: ${t.text}`} onClick={() => { studyBridge.toggleTask?.(t.key!); sfx.check(); setTimeout(() => tick((n) => n + 1), 0); }}><Icon name="check" size={16} /></button>
                  : <span className="session-mark"><Icon name={t.kind === 'simulacro' ? 'exam' : 'pen'} size={16} /></span>}
                <div className="session-main">
                  <a href={taskHref(t)} onClick={() => sfx.open()}>{t.text}</a>
                  <span className="session-meta small muted"><span className="dot" /> {t.subjectName ?? t.examTitle} · {t.minutes} min{t.kind === 'simulacro' ? ', aparte de tus minutos' : ''}</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {best && (
        <a className="best-topic" data-testid="best-topic" href={stepHref(best)} onClick={() => sfx.open()} style={{ '--spine': nameOf(best.topic.subject_id)?.color ?? 'var(--c2)' } as React.CSSProperties}>
          <span className="eyebrow">{sum > 0 ? 'Después te conviene' : 'Ahora te conviene'}</span>
          <strong>{best.topic.title}: {best.next.text.charAt(0).toLowerCase() + best.next.text.slice(1)}</strong>
          <span className="muted small">{best.next.why}</span>
        </a>
      )}
      {budget}
    </div>
  );
}

function Week({ week }: { week: NonNullable<TodayData['week']> }) {
  return (
    <details className="fold today-week" data-testid="today-week">
      <summary><Icon name="chart" size={16} /> Esta semana · {week.reduce((a, w) => a + w.tasks.length, 0)} tareas del plan</summary>
      <ul>
        {week.map((w) => (
          <li key={w.day}>
            <span className="today-week-day">{new Date(`${w.day}T12:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })}</span>
            <span className="today-week-tasks">
              {w.tasks.map((t, i) => (
                <a key={i} href={taskHref(t)} onClick={() => sfx.open()} style={{ '--spine': t.color ?? 'var(--c2)' } as React.CSSProperties}>
                  <span className="dot" /> {t.subjectName ? `${t.subjectName}: ` : ''}{t.text}
                </a>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Minutos al día: estimación de lo que te espera hoy frente a tu tiempo, y aviso honesto si no cabe.
 * Lo que no cabe son las nuevas; los repasos que tocan nunca se esconden.
 */
const shortDate = (ymd: string) => new Date(`${ymd}T12:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

function BudgetLine({ budget, budgetMin, examBudget, period, editing, onEdit, onPick, onPickExam }: {
  budget: Awaited<ReturnType<typeof loadQueue>>['budget']; budgetMin: number | null; examBudget: number | null;
  period: { from: string; until: string } | null; editing: boolean;
  onEdit: () => void; onPick: (min: number | null) => void; onPickExam: (min: number | null) => void;
}) {
  const examEff = examBudget ?? (budgetMin ? Math.max(budgetMin, 90) : null);
  const todayMin = period ? examEff : budgetMin;
  return (
    <div className="budget" data-testid="academy-budget">
      <p className="budget-line">
        <Icon name="clock" />
        {period && <span className="pill" data-testid="exam-period">Periodo de exámenes hasta el {shortDate(period.until)}</span>}
        {!todayMin ? <span>Sin límite de tiempo al día.</span>
          : budget ? <span title={`Estimación con tu tiempo real por tarjeta: ${budget.secPerCard} s`}>Hoy: unos <strong>{budget.estMin} min</strong> de tus <strong>{todayMin} min</strong>{budget.doneMin >= 1 ? ` · llevas ${Math.round(budget.doneMin)} min` : ''}</span>
          : <span>Tu tiempo: {todayMin} min al día.</span>}
        <button type="button" className="link" onClick={onEdit} aria-expanded={editing}>{budgetMin ? 'Cambiar' : 'Ponte minutos al día'}</button>
      </p>
      {editing && (
        <>
          <p className="muted small">Días normales</p>
          <div className="budget-chips" role="radiogroup" aria-label="Minutos al día">
            {BUDGET_OPTIONS.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={budgetMin === m} className={budgetMin === m ? 'chip-btn on' : 'chip-btn'} onClick={() => onPick(m)}>{m} min</button>
            ))}
            <button type="button" role="radio" aria-checked={!budgetMin} className={!budgetMin ? 'chip-btn on' : 'chip-btn'} onClick={() => onPick(null)}>Sin límite</button>
          </div>
          <p className="muted small">Periodo de exámenes (3 en 7 días o 5 en 14; empieza 14 días antes)</p>
          <div className="budget-chips" role="radiogroup" aria-label="Minutos al día en periodo de exámenes">
            {EXAM_BUDGET_OPTIONS.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={examEff === m} className={examEff === m ? 'chip-btn on' : 'chip-btn'} onClick={() => onPickExam(m)}>{m} min</button>
            ))}
          </div>
        </>
      )}
      {budget && budget.deficitMin > 0 && (
        <div className="warn-note" role="status" data-testid="budget-deficit">
          <Icon name="clock" />
          <p><strong>Hoy no te cabe todo:</strong> solo los repasos que tocan son unos {Math.round(budget.dueMin)} min{budget.doneMin >= 1 ? ` (y ya llevas ${Math.round(budget.doneMin)})` : ''}, y tu tiempo es {budget.budgetMin} min. Hoy no salen tarjetas nuevas.
            Para salir de aquí: sube los minutos, pasa alguna asignatura a «Mínimo» o aparta las tarjetas que no necesites.{budget.examShort ? ' Ojo: a este ritmo no verás todas las nuevas de tu examen antes de la fecha.' : ''}</p>
        </div>
      )}
      {budget && budget.deficitMin === 0 && budget.newCap < budget.wanted && budget.freshCount >= budget.newCap && (
        <p className="muted small budget-note">Hoy salen {budget.freshCount} nuevas (sin límite de tiempo serían hasta {budget.wanted}) para no pasarte de tus minutos.{budget.examShort ? ' A este ritmo no verás todas las nuevas del examen antes de la fecha: sube los minutos si puedes.' : ''}</p>
      )}
    </div>
  );
}
