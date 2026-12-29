// Cómo vas en todo Academy, de una vez: lo que hay en cada tema, su dominio, su siguiente paso y cada examen.
// Lo usan Hoy, Asignaturas, los temas y Exámenes. Se guarda en memoria y se refresca por detrás al cambiar algo.
import { useEffect, useRef, useState } from 'react';
import { getUserId } from '../../cloud';
import { listAllExams, listAllTopics, listCardStats, listExamDates, listExerciseMarks, listMaterialTopics, listPageTopics, newTopicsToday, listSubjects, STUDY_CHANGED, type ExamSummary } from './api';
import { examStatus } from './exams';
import { ensureParams } from './params';
import { nextStep, type NextStep, type PathFacts } from './path';
import { examTopics, holdFor, HORIZON_DAYS, loadDominated, newQuota, simsForExam, upcoming } from './plan';
import { topicProgress, verdict, type TopicProgress, type Verdict } from './progress';
import { LEVELS } from './srs';
import type { CardStat } from './stats';
import type { ExamDate, ExerciseSheet, Subject, Topic } from './types';

export interface TopicState { topic: Topic; facts: PathFacts; progress: TopicProgress; next: NextStep; daysLeft: number | null }
export interface ExamState { exam: ExamDate; daysLeft: number; subject?: Subject; verdict: Verdict; topics: TopicProgress[] }
export interface Overview { subjects: Subject[]; topics: Map<string, TopicState>; exams: ExamState[]; sims: ExamSummary[] }

export interface RawOverview {
  subjects: Subject[]; topics: Topic[]; cards: CardStat[];
  marks: Pick<ExerciseSheet, 'topic_id' | 'marks' | 'attempts'>[]; pages: { topic_id: string }[]; sims: ExamSummary[]; dates: ExamDate[];
  material?: { topic_id: string }[];
  /** Tema de cada tarjeta nueva empezada hoy. */
  startedToday?: string[];
  /** Temas dominados cuyas tarjetas esperan a su día (plan del examen). */
  waiting?: ReadonlySet<string>;
  /** Temas dominados: con examen cerca, sus nuevas esperan. */
  dominated?: ReadonlySet<string>;
}

const group = <T,>(list: readonly T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>();
  for (const x of list) { const k = key(x); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }
  return m;
};

/** Junta los datos sueltos (pura: se prueba en overview.test.ts). Los números salen de la misma cuenta que «¿Voy bien?». */
export function buildOverview(raw: RawOverview, now = new Date()): Overview {
  const cards = group(raw.cards.filter((c) => !c.suspended), (c) => c.topic_id);
  const marks = group(raw.marks, (m) => m.topic_id);
  const pages = group(raw.pages, (p) => p.topic_id);
  const ofSubject = (sid: string) => raw.topics.filter((t) => t.subject_id === sid).map((t) => t.id);
  const next = upcoming(raw.dates, now);
  const covers = (s: ExamSummary, id: string) => !s.topic_ids.length || s.topic_ids.includes(id);
  const doneAt = (s: ExamSummary) => s.finished_at ?? s.created_at;

  const facts = new Map<string, { started: CardStat[]; newCount: number; ok: number; fail: number }>();
  for (const t of raw.topics) {
    const mine = cards.get(t.id) ?? [];
    let ok = 0, fail = 0;
    for (const sh of marks.get(t.id) ?? []) {
      // Las marcas de ahora; si no hay, la última vuelta cerrada (igual que el plan del examen).
      const ms = Object.values(sh.marks ?? {});
      if (ms.length) { ok += ms.filter((m) => m === 'ok').length; fail += ms.filter((m) => m === 'fail').length; }
      else { const a = sh.attempts?.[sh.attempts.length - 1]; if (a) { ok += a.ok; fail += a.fail; } }
    }
    facts.set(t.id, { started: mine.filter((c) => c.state !== 0), newCount: mine.filter((c) => c.state === 0).length, ok, fail });
  }
  const progressOf = (t: Topic, sims: readonly ExamSummary[]) => {
    const f = facts.get(t.id)!;
    return topicProgress({ id: t.id, title: t.title, started: f.started, newCount: f.newCount, exercises: { ok: f.ok, fail: f.fail },
      grades: sims.filter((s) => s.grade !== null && covers(s, t.id)).sort((a, b) => doneAt(a).localeCompare(doneAt(b))).map((s) => s.grade as number) }, now);
  };

  const byId = new Map(raw.topics.map((t) => [t.id, t]));
  const exams = next.map((e): ExamState => {
    const sims = simsForExam(raw.sims, e, raw.dates);
    const topics = examTopics(e, ofSubject).flatMap((id) => { const t = byId.get(id); return t ? [progressOf(t, sims)] : []; });
    const { daysLeft, ...exam } = e;
    return { exam, daysLeft, subject: raw.subjects.find((s) => s.id === e.subject_id), topics, verdict: verdict(topics, daysLeft) };
  });

  // Lo mismo que decide la cola de repaso: cuántas nuevas caben hoy en cada asignatura.
  const material = group(raw.material ?? [], (m) => m.topic_id);
  const newDone = group(raw.startedToday ?? [], (id) => byId.get(id)?.subject_id ?? '');
  const full = new Set(raw.subjects.filter((s) => {
    const e = exams.find((x) => x.exam.subject_id === s.id && x.daysLeft <= HORIZON_DAYS);
    const newLeft = e ? e.topics.reduce((n, t) => n + (facts.get(t.id)?.newCount ?? 0), 0) : 0;
    return (newDone.get(s.id)?.length ?? 0) >= newQuota({ levelPerDay: LEVELS[s.level ?? 'equilibrado'].newPerDay, newLeft, daysLeft: e?.daysLeft ?? HORIZON_DAYS });
  }).map((s) => s.id));

  const topics = new Map<string, TopicState>();
  for (const t of raw.topics) {
    const f = facts.get(t.id)!;
    const exam = exams.find((e) => e.exam.subject_id === t.subject_id && e.topics.some((x) => x.id === t.id));
    // Con examen a la vista, el mismo porcentaje que en su página.
    const progress = exam?.topics.find((x) => x.id === t.id) ?? progressOf(t, raw.sims.filter((s) => s.subject_id === t.subject_id));
    const pf: PathFacts = {
      pages: pages.get(t.id)?.length ?? 0, material: material.get(t.id)?.length ?? 0, noNew: full.has(t.subject_id) || !!raw.waiting?.has(t.id) || (!!exam && !!raw.dominated?.has(t.id)), cards: f.started.length + f.newCount, started: f.started.length,
      due: raw.waiting?.has(t.id) ? 0 : f.started.filter((c) => new Date(c.due) <= now).length, sheets: marks.get(t.id)?.length ?? 0, ok: f.ok, fail: f.fail,
      sims: raw.sims.filter((s) => s.subject_id === t.subject_id && covers(s, t.id)).map((s) => ({ id: s.id, title: s.title, status: examStatus(s), grade: s.grade, at: doneAt(s) })),
    };
    topics.set(t.id, { topic: t, facts: pf, progress, next: nextStep(pf), daysLeft: exam?.daysLeft ?? null });
  }
  return { subjects: raw.subjects, topics, exams, sims: raw.sims };
}

/** Dominio de una asignatura: la media de los temas con datos. */
export function subjectScore(ov: Overview, subjectId: string): number | null {
  const l = [...ov.topics.values()].filter((t) => t.topic.subject_id === subjectId && t.progress.score !== null);
  return l.length ? Math.round(l.reduce((a, t) => a + (t.progress.score as number), 0) / l.length) : null;
}

let mem: { user: string; data: Overview } | null = null;
let loading: Promise<Overview> | null = null;
const who = () => getUserId() ?? 'anon';
export function cachedOverview(): Overview | null { return mem?.user === who() ? mem.data : null; }

/** Sube con cada cambio: si algo cambia mientras se carga, lo cargado ya no vale y se vuelve a pedir. */
let changes = 0;
if (typeof window !== 'undefined') window.addEventListener(STUDY_CHANGED, () => { changes++; });

export function loadOverview(): Promise<Overview> {
  loading ??= (async () => {
    const soft = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[]); // tablas que quizá aún no existen
    for (let turn = 0; ; turn++) {
      const user = who();
      const seen = changes;
      const [subjects, topics, cards, marks, pages, sims, dates, material, startedToday] = await Promise.all([
        listSubjects(), listAllTopics(), listCardStats(), soft(listExerciseMarks()), listPageTopics(), soft(listAllExams()), soft(listExamDates()), soft(listMaterialTopics()), soft(newTopicsToday()), ensureParams(),
      ]);
      if (user !== who() || (seen !== changes && turn < 3)) continue;
      const now = new Date();
      const dominated = loadDominated(now);
      const waiting = new Set(topics.map((t) => t.id).filter((id) => { const h = holdFor(id, now); return !!h && !h.until; }));
      const data = buildOverview({ subjects, topics, cards, marks, pages, sims, dates, material, startedToday, waiting, dominated }, now);
      mem = { user, data };
      return data;
    }
  })().finally(() => { loading = null; });
  return loading;
}

/** Sale al instante lo último calculado, se refresca al abrir y cada vez que cambias algo. */
export function useOverviewState(): { ov: Overview | null; error: string | null; retry: () => void } {
  const [ov, setOv] = useState<Overview | null>(cachedOverview);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(() => {});
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Sin red queda lo anterior; el error solo importa si no hay nada que enseñar.
    run.current = () => { setError(null); loadOverview().then((d) => { if (alive) setOv(d); }, (e: Error) => { if (alive) setError(e.message); }); };
    const on = () => { clearTimeout(timer); timer = setTimeout(run.current, 500); };
    run.current();
    addEventListener(STUDY_CHANGED, on);
    return () => { alive = false; clearTimeout(timer); removeEventListener(STUDY_CHANGED, on); };
  }, []);
  return { ov, error, retry: () => run.current() };
}
export const useOverview = (): Overview | null => useOverviewState().ov;
