import { useEffect, useState } from 'react';
import { countNew, listAllTopics, listSubjects, newTopicsToday, createExamDate, deleteExamDate, listExamDates, listExams, listExercises, listReviewsSince, loadStarted, updateExamDate, SIMS_CHANGED, type ExamSummary } from '../study/api';
import { adapt, topicProgress, trend, verdict, type Adaptation, type Trend, type TopicProgress, type Verdict } from '../study/progress';
import { buildPlan, examZone, forgetDayPlan, forgetHold, saveDayPlan, planTaskKey, heldBucket, reviewDaysOf, saveHold, LEVEL_LABEL, levelOfScore, savePlanState, targetOf, simsForExam, examTopics, FINAL_DAYS, finalReview, upcoming, HORIZON_DAYS, type PlanDay, type PlanItem, type PlanItemKind } from '../study/plan';
import { forecast, secondsPerCard } from '../study/stats';
import { BUDGET_OPTIONS, EXAM_BUDGET_OPTIONS, examShare, minutesFor, periodOn } from '../study/budget';
import { routeToHash } from '../study/logic';
import { BlockAdd } from '../../block-add';
import { LEVELS } from '../study/srs';
import type { ExamDate, Level, Topic } from '../study/types';
import { sfx } from '../sfx';
import { studyBridge } from '../bridge';
import { askConfirm } from './Dialog';
import { Icon, type IconName } from './Icon';
import { Menu, Modal } from './Kit';
import { DatePicker } from '../../pickers';

const fmtDay = (d: Date) => d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
export const inDays = (n: number) => (n === 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} días`);

/** Fechas de examen de una asignatura y, para la más cercana, el plan día a día. */
export function ExamDatesPanel({ subjectId, topics, level = 'equilibrado' }: { subjectId: string; topics: Topic[]; level?: Level }) {
  const [exams, setExams] = useState<ExamDate[] | null>(null);
  const [everyDate, setEveryDate] = useState<string[]>([]);
  const [editing, setEditing] = useState<ExamDate | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = () => listExamDates()
    
    .then((all) => { studyBridge.onExamDates?.(all); setEveryDate(all.map((e) => e.date)); return all; }).then((all) => setExams(all.filter((e) => e.subject_id === subjectId))).catch((e) => setError(friendlyDates(e.message)));
  useEffect(() => { reload(); }, [subjectId]);

  const next = exams ? upcoming(exams) : [];
  const past = exams ? exams.filter((e) => !next.some((n) => n.id === e.id)) : [];
  const num = new Map(topics.map((t, i) => [t.id, i + 1]));

  return (
    <div className="stack">
      <header className="topic-head">
        <h2>Exámenes</h2>
        <button className="ghost" onClick={() => { setEditing('new'); sfx.open(); }}><Icon name="plus" /> Añadir examen</button>
      </header>
      {error && <p className="error">{error}</p>}
      {exams && next.length === 0 && (
        <p className="empty-state">Sin exámenes a la vista. Añade la fecha y los temas que entran: la web repartirá las tarjetas nuevas hasta ese día y te dará un plan. También saldrá en tu calendario.</p>
      )}
      {next.map((e, i) => (
        <ExamCard key={e.id} exam={e} allExams={exams ?? []} everyDate={everyDate} topics={topics} level={level} perDay={LEVELS[level]?.newPerDay ?? 20} daysLeft={e.daysLeft} open={i === 0} topicIds={examTopics(e, () => topics.map((t) => t.id))}
          topicLabel={e.topic_ids.length ? `temas ${e.topic_ids.map((t) => num.get(t)).filter(Boolean).join(', ')}` : 'todos los temas'}
          onEdit={() => { setEditing(e); sfx.open(); }}
          onDelete={async () => {
            if (await askConfirm({ title: `¿Borrar «${e.title}»?`, message: 'Solo se borra la fecha; tus tarjetas y simulacros se quedan.', confirmLabel: 'Borrar', danger: true })) {
              try { await deleteExamDate(e.id); forgetHold(e.id); forgetDayPlan(e.id); sfx.remove(); reload(); } catch (err) { setError((err as Error).message); }
            }
          }} />
      ))}
      {past.length > 0 && <p className="muted small">Ya pasados: {past.map((e) => e.title).join(' · ')}</p>}
      {editing && (
        <ExamDateForm subjectId={subjectId} topics={topics} exam={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload(); }} />
      )}
    </div>
  );
}

/** Tareas del plan que también son misión (y se tachan). */
const TICKABLE: ReadonlySet<PlanItemKind> = new Set(['tema', 'ejercicios', 'ultimo', 'fallos']);

const KIND_ICON: Record<PlanItemKind, IconName> = {
  nuevas: 'plus', repaso: 'cards', tema: 'page', ejercicios: 'pen', ultimo: 'star', simulacro: 'exam', fallos: 'undo', examen: 'exam', descanso: 'clock',
};

/** Lo que el plan necesita de tus datos: nuevas por tema, tarjetas que tocan cada día, tu ritmo y los simulacros. */
async function loadPlanData(exam: ExamDate, topicIds: string[], level: Level, allExams: ExamDate[]) {
  const [newByTopic, started, reviews, sims, sheets, startedToday] = await Promise.all([
    countNew(topicIds),
    loadStarted(topicIds),
    listReviewsSince(30).catch(() => []),
    listExams(exam.subject_id).catch(() => [] as ExamSummary[]),
    Promise.all(topicIds.map((id) => listExercises(id).then((l) => [id, l] as const).catch(() => [id, []] as const))),
    newTopicsToday().catch(() => [] as string[]),
  ]);
  // Ejercicios por tema: las marcas de ahora; si no hay, la última vuelta cerrada.
  const exercises = new Map<string, { ok: number; fail: number }>();
  for (const [id, list] of sheets) {
    let ok = 0, fail = 0;
    for (const sh of list) {
      const marks = Object.values(sh.marks ?? {});
      if (marks.length) { ok += marks.filter((m) => m === 'ok').length; fail += marks.filter((m) => m === 'fail').length; }
      else { const a = sh.attempts?.[sh.attempts.length - 1]; if (a) { ok += a.ok; fail += a.fail; } }
    }
    exercises.set(id, { ok, fail });
  }
  // Solo cuentan los simulacros de ESTE examen: creados después del examen anterior de la asignatura.
  const mine = simsForExam(sims, exam, allExams).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const set = new Set(topicIds);
  const newDoneToday = startedToday.filter((t) => set.has(t)).length;
  return { newByTopic, started, reviews, exercises, newDoneToday, secPerCard: secondsPerCard(reviews), level,
    simTopics: new Map(mine.map((x) => [x.id, x.topic_ids] as const)),
    sims: mine.map((x) => ({ id: x.id, title: x.title, grade: x.grade, finishedAt: x.finished_at, createdAt: x.created_at })) };
}

const REFRESH_KEY = 'excelsior:acad-plans-at';
let refreshing: Promise<void> | null = null;
/**
 * Calcula y guarda el plan de TODOS los exámenes próximos, sin abrirlos (Nicolas, 2026-12-11: el plan conectado a
 * todo Academy y sus tareas como misiones). Una vez al día, o al cambiar simulacros (`force`).
 */
export function refreshPlans(force = false): Promise<void> {
  const d = new Date();
  const today = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  try { if (!force && localStorage.getItem(REFRESH_KEY) === today) return Promise.resolve(); } catch { /* sin almacenamiento */ }
  refreshing ??= (async () => {
    const [exams, subjects, topics] = await Promise.all([listExamDates(), listSubjects(), listAllTopics()]);
    const everyDate = exams.map((e) => e.date);
    for (const e of upcoming(exams)) {
      if (e.daysLeft > HORIZON_DAYS) continue;
      const level: Level = subjects.find((x) => x.id === e.subject_id)?.level ?? 'equilibrado';
      const ts = topics.filter((t) => t.subject_id === e.subject_id).sort((a, b) => a.position - b.position);
      const topicIds = examTopics(e, () => ts.map((t) => t.id));
      const data = await loadPlanData(e, topicIds, level, exams);
      const plan = examPlanner({ exam: e, data, topics: ts, topicIds, perDay: LEVELS[level]?.newPerDay ?? 20, daysLeft: e.daysLeft, everyDate })
        .makePlan(studyBridge.budgetMin, studyBridge.examBudgetMin, true);
      if (plan) saveDayPlan(e, plan.days);
    }
    try { localStorage.setItem(REFRESH_KEY, today); } catch { /* sin almacenamiento */ }
  })().catch(() => { /* sin red o sin tablas: queda el plan anterior */ }).finally(() => { refreshing = null; });
  return refreshing;
}

/** Datos ya cargados de un examen → su «¿Voy bien?» y su plan (lo usan la tarjeta del examen y el cálculo de fondo). */
export type PlanCtx = { exam: ExamDate; data: Awaited<ReturnType<typeof loadPlanData>>; topics: Topic[]; topicIds: string[]; perDay: number; daysLeft: number; everyDate: string[] };
export function examPlanner({ exam, data, topics, topicIds, perDay, daysLeft, everyDate }: PlanCtx) {
  const newLeft = [...data.newByTopic.values()].reduce((a, b) => a + b, 0);
  const insight = (() => {
    const now = new Date();
    const num = new Map(topics.map((t, i) => [t.id, i + 1]));
    // «Última nota» = la del simulacro que hiciste más tarde, no la del que creaste más tarde (Nicolas, 2026-12-11).
    const byDone = [...data.sims].sort((a, b) => (a.finishedAt ?? a.createdAt).localeCompare(b.finishedAt ?? b.createdAt));
    const prog = topicIds.map((id) => topicProgress({
      id, title: topicName(topics.find((t) => t.id === id)?.title, num.get(id)),
      started: data.started.filter((c) => c.topic_id === id), newCount: data.newByTopic.get(id) ?? 0,
      exercises: data.exercises.get(id) ?? { ok: 0, fail: 0 },
      grades: byDone.filter((x) => x.grade !== null && (data.simTopics.get(x.id)?.length ? data.simTopics.get(x.id)!.includes(id) : true)).map((x) => x.grade as number),
    }, now));
    const tr = trend(data.reviews, now);
    const graded = byDone.filter((x) => x.grade !== null);
    const ad = adapt(prog, tr, { target: LEVELS[data.level]?.retention ?? 0.85, newLeft, daysLeft, lastGrade: graded.length ? graded[graded.length - 1].grade : null });
    const target = targetOf(data.level);
    savePlanState(exam.id, { dominated: prog.filter((t) => levelOfScore(t.score, target) === 'dominado').map((t) => t.id), zone: examZone(prog.map((t) => t.score), target) }, now);
    return { prog, tr, ad, v: verdict(prog, daysLeft) };
  })();
  const makePlan = (normal: number | null, examB: number | null, save: boolean) => {
    const now = new Date();
    const order = new Map(topics.map((t, i) => [t.id, i]));
    const planTopics = [...topicIds].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
      .map((id) => ({ id, title: topicName(topics.find((t) => t.id === id)?.title, (order.get(id) ?? 0) + 1) }));
    const scores = new Map(insight.prog.map((t) => [t.id, t.score]));
    const target = targetOf(data.level);
    // Tus minutos (los de siempre o los del periodo de exámenes) y la parte de este examen cada día.
    const [ey, em, ed] = exam.date.split('-').map(Number);
    const dayMin = normal === null && examB === null ? undefined : (r: number) => {
      const day = new Date(ey, em - 1, ed - r);
      return examShare(day, exam.date, everyDate, minutesFor(day, { normal, exam: examB, dates: everyDate }));
    };
    // Temas dominados: sus tarjetas se agrupan en sus días de repaso (y Repaso hace lo mismo).
    const held = reviewDaysOf({ daysLeft, topics: planTopics, scores, target, dayMin }, examZone(planTopics.map((t) => scores.get(t.id) ?? null), target));
    if (save) saveHold(exam.id, exam.date, held);
    const free = data.started.filter((c) => !held.has(c.topic_id));
    const fc = forecast(free, daysLeft + 1, now).map((d) => d.n);
    const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    for (const c of data.started) {
      const rs = held.get(c.topic_id);
      if (!rs || c.state === 0 || c.suspended) continue;
      const i = Math.max(0, Math.round((new Date(new Date(c.due).setHours(0, 0, 0, 0)).getTime() - today0) / 86_400_000));
      if (i > daysLeft) continue;
      const at = heldBucket(i, rs.map((r) => daysLeft - r));
      if (at >= 0 && at <= daysLeft) fc[at]++;
    }
    // repaso final: lo que olvidarías el día del examen, repartido en la última semana
    const final = finalReview(free, exam.date, now, data.level, 0, true).length;
    const finalDays = Math.min(FINAL_DAYS, daysLeft);
    const dueByDay = fc.map((n, i) => n + (daysLeft - i <= FINAL_DAYS && daysLeft - i > 0 && finalDays > 0 ? Math.ceil(final / finalDays) : 0));
    return buildPlan({ daysLeft, today: now, topics: planTopics, newByTopic: data.newByTopic, levelPerDay: perDay, dueByDay, secPerCard: data.secPerCard, sims: data.sims, newDoneToday: data.newDoneToday, newFactor: insight.ad.newFactor, weak: insight.ad.weak, scores, target, dayMin });
  };
  return { newLeft, insight, makePlan };
}

function ExamCard({ exam, allExams, everyDate, topics, level, perDay, daysLeft, open, topicIds, topicLabel, onEdit, onDelete }: {
  exam: ExamDate; allExams: ExamDate[]; everyDate: string[]; topics: Topic[]; level: Level; perDay: number; daysLeft: number; open: boolean; topicIds: string[]; topicLabel: string; onEdit: () => void; onDelete: () => void;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadPlanData>> | null>(null);
  const [blockFor, setBlockFor] = useState<string | null>(null);
  const [allDays, setAllDays] = useState(false);
  const [reasons, setReasons] = useState(false);
  const [simsTick, setSimsTick] = useState(0);
  useEffect(() => { const on = () => setSimsTick((n) => n + 1); addEventListener(SIMS_CHANGED, on); return () => removeEventListener(SIMS_CHANGED, on); }, []);
  const [, setTasksTick] = useState(0);
  useEffect(() => { const on = () => setTasksTick((n) => n + 1); addEventListener('academy:tasks-changed', on); return () => removeEventListener('academy:tasks-changed', on); }, []);
  useEffect(() => { loadPlanData(exam, topicIds, level, allExams).then(setData).catch(() => setData(null)); }, [topicIds.join(','), exam.id, exam.date, level, simsTick]);
  const planner = data ? examPlanner({ exam, data, topics, topicIds, perDay, daysLeft, everyDate }) : null;
  const newLeft = planner?.newLeft ?? 0;
  const insight = planner?.insight ?? null;
  const makePlan = (normal: number | null, examB: number | null, save: boolean) => planner ? planner.makePlan(normal, examB, save) : null;
  const plan = makePlan(studyBridge.budgetMin, studyBridge.examBudgetMin, true);
  if (plan) saveDayPlan(exam, plan.days);
  // Si con tus minutos no caben las sesiones que necesitas (o las nuevas), el plan te dice cuántos subir.
  const more = (() => {
    if (!plan || !data || (studyBridge.budgetMin === null && studyBridge.examBudgetMin === null)) return null;
    const acts = (p: NonNullable<typeof plan>) => p.days.reduce((a, d) => a + d.items.filter((x) => x.kind === 'tema' || x.kind === 'ejercicios' || x.kind === 'ultimo').length, 0);
    const full = makePlan(null, null, false)!;
    const short = (p: NonNullable<typeof plan>) => acts(p) < acts(full) || (!!p.warn && !full.warn);
    // Progreso frente a los días que quedan: atrasado (rojo), o justo y además estudiando menos que la semana pasada.
    const v = insight?.v, dir = insight?.tr.direction;
    const behind = !!v && v.score !== null && (v.light === 'rojo' || (v.light === 'amarillo' && dir === 'baja'));
    const tight = short(plan);
    if (!tight && !behind) return null;
    const inPeriod = !!periodOn(everyDate, new Date());
    const cur = inPeriod ? minutesFor(new Date(), { normal: studyBridge.budgetMin, exam: studyBridge.examBudgetMin, dates: everyDate }) ?? 0 : studyBridge.budgetMin ?? 0;
    const opts = (inPeriod ? EXAM_BUDGET_OPTIONS : BUDGET_OPTIONS).filter((m) => m > cur);
    // Lo justo para que quepa el plan; si ya cabe pero vas atrasado, un escalón más.
    const ok = tight ? opts.find((m) => !short(inPeriod ? makePlan(studyBridge.budgetMin, m, false)! : makePlan(m, studyBridge.examBudgetMin, false)!)) : opts[0];
    const why = behind && v ? `Vas por ${v.score} % y a ${daysLeft} días deberías ir por ${v.expected} %${dir === 'baja' ? ', y estudias menos que la semana pasada' : ''}.` : 'Con tus minutos no caben las sesiones que necesitas.';
    return { inPeriod, cur, to: ok ?? null, why };
  })();
  // Los días sin nada que hacer no salen (Nicolas, 2026-12-07). El día del examen, siempre.
  const busy = plan?.days.filter((d) => d.daysLeft === 0 || d.items.some((x) => !x.done));
  // Plan semanal: se ven los próximos 7 días y el del examen; el resto, plegado (Nicolas, 2026-12-11).
  const week = busy?.filter((d) => d.daysLeft === 0 || daysLeft - d.daysLeft < 7);
  const shown = allDays ? busy : week;
  let lastWhy = '';
  const nameOf = (id: string) => { const i = topics.findIndex((t) => t.id === id); return topicName(topics[i]?.title, i + 1); };
  const go = (it: PlanItem) => {
    if (it.kind === 'simulacro') location.hash = it.examId ? routeToHash({ view: 'simulacro', subjectId: exam.subject_id, examId: it.examId }) : routeToHash({ view: 'simulacros', subjectId: exam.subject_id });
    else if (it.kind === 'fallos') location.hash = routeToHash({ view: 'simulacros', subjectId: exam.subject_id });
    else if (it.kind === 'tema' || it.kind === 'ejercicios' || it.kind === 'ultimo') location.hash = routeToHash({ view: 'asignatura', subjectId: exam.subject_id, topicId: it.topicId });
    else if (it.kind === 'repaso' || it.kind === 'nuevas') location.hash = routeToHash({ view: 'repasar', subjectId: exam.subject_id, topicIds: it.topicId ? [it.topicId] : topicIds });
    else return;
    sfx.page();
  };
  const blockTitle = (d: PlanDay) => `${exam.title}: ${d.items.filter((x) => !x.done && x.kind !== 'descanso').map((x) => x.text.split(' · ')[0].split(':')[0]).slice(0, 2).join(' + ')}`;
  return (
    <details className="exam-date" open={open}>
      <summary>
        <span className={daysLeft <= 3 ? 'countdown hot' : 'countdown'}><strong>{daysLeft}</strong><span>{daysLeft === 1 ? 'día' : 'días'}</span></span>
        <span className="exam-date-main">
          <strong>{exam.title}</strong>
          <span className="muted small">{fmtDay(new Date(`${exam.date}T12:00`))} · {topicLabel}{newLeft ? ` · ${newLeft} tarjetas sin empezar` : ''}</span>
        </span>
        <span onClick={(e) => e.preventDefault()}>
          <Menu label="Opciones del examen" items={[
            { icon: 'edit', label: 'Editar', onSelect: onEdit },
            { icon: 'trash', label: 'Borrar', danger: true, onSelect: onDelete },
          ]} />
        </span>
      </summary>
      {insight && <Progress v={insight.v} prog={insight.prog} tr={insight.tr} ad={insight.ad} />}
      {plan && (plan.note || plan.warn) && (
        <p className="plan-flags">{plan.note && <span className="plan-flag">{plan.note}</span>}{plan.warn && <span className="plan-flag warn">{plan.warn}</span>}</p>
      )}
      {more && (
        <div className="warn-note" role="status" data-testid="plan-more-minutes">
          <Icon name="clock" />
          <p>{more.to
            ? <><strong>{more.why}</strong> Sube de {more.cur} a {more.to} min{more.inPeriod ? ' en periodo de exámenes' : ' en días normales'} (en Hoy, «Cambiar»).</>
            : <><strong>{more.why}</strong> Ni con el máximo de minutos llegas a tu objetivo. Pasa la asignatura a un nivel más bajo o deja fuera algún tema.</>}</p>
        </div>
      )}
      {!plan && <p className="muted small plan-note">Preparando el plan…</p>}
      {shown && (
        <ol className="plan">
          {shown.map((d) => {
            const day = `${d.date.getFullYear()}-${String(d.date.getMonth() + 1).padStart(2, '0')}-${String(d.date.getDate()).padStart(2, '0')}`;
            return (
              <li key={d.daysLeft} className={d.daysLeft === 0 ? 'exam-day' : d.daysLeft === daysLeft ? 'today' : ''}>
                <span className="plan-day">{d.daysLeft === daysLeft ? 'Hoy' : fmtDay(d.date)}{d.minutes > 0 && <small className="plan-min"> · {d.minutes} min</small>}</span>
                <span className="plan-items">
                  {d.items.map((it, k) => {
                    const clickable = it.kind !== 'examen' && it.kind !== 'descanso';
                    // Tareas que son misión de Academy: se tachan aquí o en Misiones (Nicolas, 2026-12-11).
                    const key = TICKABLE.has(it.kind) ? planTaskKey(exam.id, day, it.kind, it.topicId, it.text) : null;
                    const done = !!it.done || (!!key && !!studyBridge.doneTasks?.has(key));
                    const cls = `plan-item k-${it.kind}${it.kind === 'simulacro' ? ' sim' : ''}${done ? ' done' : ''}`;
                    const body = <><Icon name={done ? 'check' : KIND_ICON[it.kind]} size={14} /> {it.text}{it.level && <span className={`plan-level lv-${it.level}`}>{LEVEL_LABEL[it.level]}</span>}</>;
                    const tick = key && studyBridge.toggleTask && d.daysLeft > 0 && daysLeft - d.daysLeft < 7
                      ? <button type="button" className={done ? 'plan-tick on' : 'plan-tick'} aria-pressed={done} aria-label={done ? `Desmarcar: ${it.text}` : `Hecho: ${it.text}`} title={done ? 'Desmarcar' : 'Marcar como hecha'}
                          onClick={() => { studyBridge.toggleTask?.(key); sfx.tick(); }}><Icon name="check" size={12} /></button>
                      : null;
                    const item = clickable
                      ? <button type="button" className={cls} title={it.why} onClick={() => go(it)}>{body}</button>
                      : <span className={cls}>{body}</span>;
                    return tick ? <span key={k} className="plan-task">{tick}{item}</span> : <span key={k} className="plan-task-solo">{item}</span>;
                  })}
                  {d.daysLeft > 0 && studyBridge.addBlock && (
                    <button type="button" className="plan-block" onClick={() => setBlockFor(blockFor === day ? null : day)} aria-expanded={blockFor === day} title="Reservar un hueco en el calendario">
                      <Icon name="clock" size={14} /> Bloque
                    </button>
                  )}
                </span>
                {reasons && (() => {
                  // El porqué solo cuando cambia respecto al día anterior: no repetir la misma línea cada día.
                  const byWhy = new Map<string, string[]>();
                  for (const x of d.items) if (x.why) { const ns = byWhy.get(x.why) ?? []; const nm = x.topicId ? nameOf(x.topicId) : ''; if (nm && !ns.includes(nm)) ns.push(nm); byWhy.set(x.why, ns); }
                  const why = [...byWhy].map(([w, ns]) => (ns.length ? `${ns.join(', ')}: ${w}` : w)).join(' · ');
                  if (!why || why === lastWhy) return null;
                  lastWhy = why;
                  return <span className="plan-why muted small">{why}</span>;
                })()}
                {blockFor === day && studyBridge.addBlock && (
                  <BlockAdd name={blockTitle(d)} initialDay={day} minutes={Math.max(30, Math.ceil(d.minutes / 15) * 15)}
                    onAdd={(w) => { studyBridge.addBlock?.(blockTitle(d), w); setBlockFor(null); }} onClose={() => setBlockFor(null)} />
                )}
              </li>
            );
          })}
          {busy!.length > shown!.length && (
            <li className="plan-rest"><button type="button" className="link" onClick={() => { setAllDays(true); sfx.page(); }}>Ver el resto del plan ({busy!.length - shown!.length} {busy!.length - shown!.length === 1 ? 'día' : 'días'})</button></li>
          )}
          {allDays && week && busy!.length > week.length && (
            <li className="plan-rest"><button type="button" className="link" onClick={() => setAllDays(false)}>Ver solo esta semana</button></li>
          )}
        </ol>
      )}
      <p className="muted small plan-note">{busy?.some((d) => d.items.some((x) => x.why)) && <><button type="button" className="link" aria-expanded={reasons} onClick={() => { setReasons(!reasons); sfx.tick(); }}>{reasons ? 'Ocultar el porqué' : 'Ver el porqué de cada día'}</button>{' · '}</>}Pulsa una tarea para hacerla. Las tarjetas de estos temas salen primero en tus repasos{daysLeft <= 3 ? ' y ya está activo el repaso final' : ''}.</p>
    </details>
  );
}

/** Nombre del tema en el plan: su título (corto) o «Tema N» si no tiene. */
function topicName(title: string | undefined, n: number | undefined): string {
  const t = (title ?? '').trim();
  if (!t) return `Tema ${n ?? '?'}`;
  return t.length > 28 ? `${t.slice(0, 26).trimEnd()}…` : t;
}

const LIGHT_LABEL = { verde: 'Verde', amarillo: 'Amarillo', rojo: 'Rojo', 'sin-datos': 'Sin datos' } as const;
const TREND_TEXT: Record<Trend['direction'], string> = { sube: 'Tu estudio sube ↗', estable: 'Tu estudio es estable →', baja: 'Tu estudio baja ↘', 'sin-datos': 'Aún pocos repasos para ver tu tendencia' };

/** «¿Voy bien?»: semáforo, dominio por tema, tendencia de dos semanas y por qué cambia el plan. Sin IA: solo tus datos. */
function Progress({ v, prog, tr, ad }: { v: Verdict; prog: TopicProgress[]; tr: Trend; ad: Adaptation }) {
  return (
    <section className={`voy-bien l-${v.light}`} aria-label="¿Voy bien?">
      <div className="voy-head">
        <span className="voy-dot" role="img" aria-label={LIGHT_LABEL[v.light]} />
        <div>
          <strong>¿Voy bien? {v.title}</strong>
          <span className="muted small">{v.score !== null ? `Dominio ${v.score} % · deberías ir por ${v.expected} %` : 'Empieza tarjetas, ejercicios o un simulacro para ver tu dominio'} · {TREND_TEXT[tr.direction]}</span>
        </div>
      </div>
      {prog.some((t) => t.score !== null) && (
        <ul className="voy-topics">
          {prog.map((t) => (
            <li key={t.id}>
              <span className="voy-name">{t.title}</span>
              <span className="voy-bar" role="img" aria-label={`${t.title}: ${t.score ?? 0} %`}><i className={`l-${t.light}`} style={{ width: `${t.score ?? 0}%` }} /></span>
              <span className="voy-pct">{t.score === null ? '—' : `${t.score} %`}</span>
              {t.reasons.length > 0 && <span className="voy-why muted small">{t.reasons.join(' · ')}</span>}
            </li>
          ))}
        </ul>
      )}
      {ad.notes.length > 0 && (
        <details className="voy-changes">
          <summary className="small">Cambios en tu plan y por qué ({ad.notes.length})</summary>
          <ul>{ad.notes.map((n, i) => <li key={i}><b>{n.text}.</b> <span className="muted">{n.why}</span></li>)}</ul>
        </details>
      )}
    </section>
  );
}

export function ExamDateForm({ subjectId, topics, exam, onClose, onDone }: { subjectId: string; topics: Topic[]; exam: ExamDate | null; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState(exam?.title ?? '');
  const [date, setDate] = useState(exam?.date ?? '');
  const [picked, setPicked] = useState<Set<string>>(new Set(exam?.topic_ids ?? []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(date);

  async function save() {
    setBusy(true);
    const row = { title: title.trim(), date, topic_ids: topics.filter((t) => picked.has(t.id)).map((t) => t.id) };
    try {
      if (exam) await updateExamDate(exam.id, row); else await createExamDate({ subject_id: subjectId, ...row });
      sfx.place(); onDone();
    } catch (e) { setError(friendlyDates((e as Error).message)); setBusy(false); sfx.error(); }
  }

  return (
    <Modal title={exam ? 'Editar examen' : 'Nuevo examen'} onClose={onClose} footer={<>
      <button className="ghost" onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!ok || busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar'}</button>
    </>}>
      <div className="exam-import">
        <label className="field"><span>Nombre</span><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="p. ej. Parcial de la 1.ª evaluación" maxLength={200} /></label>
        <div className="field"><span>Fecha</span><DatePicker label="Fecha del examen" placeholder="Elegir fecha" value={date || null} onChange={(d) => setDate(d ?? '')} /></div>
        {topics.length > 0 && (
          <div className="field">
            <span>Temas que entran (si no marcas ninguno, todos)</span>
            <div className="chips">
              {topics.map((t, i) => (
                <button key={t.id} type="button" className="chip" aria-pressed={picked.has(t.id)}
                  onClick={() => { sfx.tick(); setPicked((p) => { const n = new Set(p); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; }); }}>
                  {i + 1}. {t.title}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}

export function friendlyDates(msg: string): string {
  return /study_exam_dates/.test(msg) && /(does not exist|schema cache|not find)/i.test(msg)
    ? 'Falta crear la tabla de fechas de examen: ejecuta supabase/05-fechas-examen.sql en el SQL Editor de Supabase.'
    : msg;
}
