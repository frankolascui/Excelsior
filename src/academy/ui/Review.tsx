import { getUserId } from '../../cloud';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { dueToRestore, leechNow } from '../study/undodue';
import { countNew, countReviews, getSettings, deleteCard, hasCardExtras, listAllTopics, listExamDates, listReviewsSince, listSubjects, loadDue, loadNew, loadStarted, newTopicsToday, saveReview, undoReview, updateCard } from '../study/api';
import { ensureParams } from '../study/params';
import { allocateNew, BUDGET_OPTIONS, dailyBudget, estimateMinutes, EXAM_BUDGET_OPTIONS, minutesFor, periodOn } from '../study/budget';
import { secondsPerCard } from '../study/stats';
import { examTopics, FINAL_DAYS, finalToday, holdFor, tasksToday, type DayTask, HORIZON_DAYS, loadDominated, newQuota, topicPriority, upcoming, type KeyValue } from '../study/plan';
import { routeToHash } from '../study/logic';
import { answer, buildQueue, countsFor, becomesLeech, GRADES, LEECH_LAPSES, LEVELS, newRoom, previewIntervals, requeueIndex, sessionSummary } from '../study/srs';
import { MIN_REVIEWS } from '../study/optimize';
import type { CardRow, ExamDate, Level, Subject, Topic } from '../study/types';
import type { Grade } from 'ts-fsrs';
import { sfx } from '../sfx';
import { friendly } from './CardsPanel';
import { Icon } from './Icon';
import { studyBridge } from '../bridge';
import { askConfirm } from './Dialog';
import { adminReadOnly } from '../../cloud';
import { ErrorBoundary } from '../../error-boundary';

const Markdown = lazy(() => import('./Markdown').then((m) => ({ default: m.Markdown })));

/**
 * Cola de hoy para un ámbito (unos temas, una asignatura o todo):
 * 1. las tarjetas que ya tocan;
 * 2. si hay examen en los próximos 3 días, el «repaso final» de sus temas (plan.ts);
 * 3. las nuevas de cada asignatura: el límite de su nivel o, si hay examen cerca y no te da tiempo,
 *    las que hagan falta para verlas todas la víspera (pacedNewPerDay);
 * 4. todo ordenado por cercanía del examen e intercalado por temas.
 */
/** Dónde se guarda la cuota del repaso final de cada día (solo ids). */
const LOCAL_KV: KeyValue = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } } };

export async function loadQueue(subjectId?: string, topicIds?: string[]) {
  const [topics, subjects, startedToday, exams] = await Promise.all([
    listAllTopics(), listSubjects(), newTopicsToday(), ensureParams(),
    listExamDates().catch(() => [] as ExamDate[]), // si aún no existe la tabla, sin plan
  ]).then(([t, s, n, , e]) => [t, s, n, e] as const);
  const now = new Date();
  const subjectOf = new Map(topics.map((t) => [t.id, t.subject_id]));
  const levelOf = new Map<string, Level>(subjects.map((s) => [s.id, s.level ?? 'equilibrado']));
  const topicsOfSubject = (sid: string) => topics.filter((t) => t.subject_id === sid).map((t) => t.id);

  const inScope = topicIds?.length ? topicIds : subjectId ? topicsOfSubject(subjectId) : null;
  const scopeTopics = inScope ?? topics.map((t) => t.id);
  const scope = new Set(scopeTopics);

  const done = new Map<string, number>();
  for (const tid of startedToday) { const s = subjectOf.get(tid); if (s) done.set(s, (done.get(s) ?? 0) + 1); }
  const room = newRoom(levelOf, done);

  // Exámenes cercanos: prioridad por tema y examen más próximo de cada asignatura.
  const priority = topicPriority(exams, topicsOfSubject, now);
  const nextExam = new Map<string, ReturnType<typeof upcoming<ExamDate>>[number]>();
  for (const e of upcoming(exams, now)) if (e.daysLeft <= HORIZON_DAYS && !nextExam.has(e.subject_id)) nextExam.set(e.subject_id, e);
  const examTopicIds = [...priority.keys()].filter((t) => scope.has(t));
  const newLeft = await countNew(examTopicIds).catch(() => new Map<string, number>());

  // Repaso final de los exámenes de la última semana (repartido día a día).
  const finals = [...nextExam.values()].filter((e) => e.daysLeft <= FINAL_DAYS);
  const finalLoads = finals.map(async (e) => {
    const ts = examTopics(e, topicsOfSubject).filter((t) => scope.has(t));
    return finalToday(await loadStarted(ts), e, now, levelOf.get(e.subject_id) ?? 'equilibrado', e.daysLeft, LOCAL_KV);
  });
  // Tus minutos de hoy: los de siempre o, en periodo de exámenes (3 en 7 días o 5 en 14), los del periodo.
  const examDays = exams.map((e) => e.date);
  const period = periodOn(examDays, now);
  const budgetMin = minutesFor(now, { normal: studyBridge.budgetMin, exam: studyBridge.examBudgetMin, dates: examDays });
  // Temas dominados con examen: sus tarjetas se agrupan en sus días de repaso del plan (Nicolas, 2026-12-07).
  const holds = new Map(topics.map((t) => [t.id, holdFor(t.id, now)] as const).filter(([, h]) => h));
  const waits = (c: CardRow) => { const h = holds.get(c.topic_id); return !!h && !h.until; };
  const heldToday = [...holds].filter(([t, h]) => h!.until && scope.has(t));
  const [dueAll, finalAll, history, allDueAll, heldCards] = await Promise.all([
    scopeTopics.length ? loadDue(inScope) : Promise.resolve([]),
    Promise.all(finalLoads),
    budgetMin ? listReviewsSince(30).catch(() => []) : Promise.resolve([]),
    // El presupuesto es de todo el día: con un solo tema abierto, también cuentan los repasos de los demás.
    budgetMin && inScope ? loadDue(null) : Promise.resolve(null),
    heldToday.length ? loadStarted(heldToday.map(([t]) => t)).catch(() => [] as CardRow[]) : Promise.resolve([] as CardRow[]),
  ]);
  const due = dueAll.filter((c) => !waits(c));
  const allDue = allDueAll && allDueAll.filter((c) => !waits(c));
  // El repaso final de un tema agrupado va en su último día de repaso, no repartido.
  const final = finalAll.map((l) => l.filter((c) => !holds.has(c.topic_id)));
  // Día de repaso de un tema agrupado: también las que vencen antes del siguiente (se adelantan).
  const heldEarly = heldCards.filter((c) => c.state !== 0 && !c.suspended && new Date(c.due) > now && new Date(c.due) < holds.get(c.topic_id)!.until!);
  // Las del repaso final se tratan como si ya tocaran (due = ahora), sin repetir ninguna.
  const seen = new Set(due.map((c) => c.id));
  const earlySrc = [...final.flat(), ...heldEarly];
  const early = earlySrc.filter((c) => !seen.has(c.id) && seen.add(c.id)).map((c) => ({ ...c, due: now.toISOString() }));

  // Minutos al día: los repasos que tocan nunca se esconden; lo que no cabe son las nuevas.
  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const secPerCard = secondsPerCard(history);
  // Tareas del plan de hoy (esquemas, ejercicios, simulacros…): cuentan en tus minutos.
  const tasks = tasksToday(now, undefined, new Set(exams.map((e) => e.id))).filter((t) => !subjectId || t.subjectId === subjectId);
  // Los simulacros son la excepción (Nicolas, 2026-12-07): duran 40 min o más y no gastan tus minutos.
  const planMin = tasks.reduce((a, t) => a + (t.kind === 'simulacro' ? 0 : t.minutes), 0);
  const budget = dailyBudget({
    planMin,
    budgetMin,
    dueCards: (allDue ?? due).length + early.length,
    secPerCard,
    doneSec: history.filter((r) => new Date(r.reviewed_at).getTime() >= today0).reduce((n, r) => n + Math.min(r.duration_ms ?? 0, 120_000), 0) / 1000,
  });

  // Nuevas que quiere cada asignatura: el límite de su nivel o, con examen cerca, las que hagan falta.
  type Want = { key: string; want: number; examTopics: string[] | null; rest: string[]; levelRoom: number; days: number };
  const wants: Want[] = [];
  const dominated = loadDominated(now);
  for (const [sid, levelRoom] of room) {
    const mine = scopeTopics.filter((t) => subjectOf.get(t) === sid);
    if (!mine.length) continue;
    const e = nextExam.get(sid);
    if (!e) { wants.push({ key: sid, want: levelRoom, examTopics: null, rest: mine, levelRoom, days: Infinity }); continue; }
    const eTopics = new Set(examTopics(e, topicsOfSubject));
    // Temas dominados del examen: sus nuevas esperan a después del examen (ni en el examen ni en «el resto»).
    const inExam = mine.filter((t) => eTopics.has(t) && !dominated.has(t));
    const left = inExam.reduce((n, t) => n + (newLeft.get(t) ?? 0), 0);
    const need = Math.max(0, newQuota({ levelPerDay: LEVELS[levelOf.get(sid) ?? 'equilibrado'].newPerDay, newLeft: left, daysLeft: e.daysLeft }) - (done.get(sid) ?? 0));
    wants.push({ key: sid, want: need, examTopics: inExam, rest: mine.filter((t) => !eTopics.has(t)), levelRoom, days: e.daysLeft });
  }
  wants.sort((a, b) => a.days - b.days); // el examen más cercano primero
  const wanted = wants.reduce((n, w) => n + w.want, 0);
  const share = allocateNew(wants, budget ? budget.newCap : Infinity);
  const fresh = await Promise.all(wants.map(async (w) => {
    const n = share.get(w.key) ?? 0;
    if (!w.examTopics) return loadNew(w.rest, n);
    const examNew = await loadNew(w.examTopics, n);
    return [...examNew, ...(await loadNew(w.rest, Math.min(n, w.levelRoom) - examNew.length))];
  }));
  // El límite de nuevas ya se ha aplicado al pedirlas: aquí solo se ordena e intercala.
  const queue = buildQueue([...due, ...early, ...fresh.flat()], now, 0, Infinity, priority);
  const freshCount = countsFor(queue).nuevas; // las de verdad en la cola: ya sin hermanas enterradas
  // Si alguna asignatura con examen no recibe las nuevas que necesita para llegar, se avisa.
  const examShort = !!budget && wants.some((w) => w.examTopics && (share.get(w.key) ?? 0) < w.want && w.days <= HORIZON_DAYS);
  return {
    queue, topics, subjects, exams: upcoming(exams, now), period, tasks,
    earlyIds: new Set(early.map((c) => c.id)),
    earlyDue: new Map(earlySrc.map((c) => [c.id, c.due] as [string, string])),
    budget: budget && { ...budget, wanted, freshCount, examShort, estMin: estimateMinutes((allDue ?? due).length + early.length, freshCount, secPerCard) + planMin, planMin },
    levelOfTopic: (tid: string): Level => levelOf.get(subjectOf.get(tid) ?? '') ?? 'equilibrado',
  };
}

/** Tarjetas por tanda: entre tanda y tanda, una pausa con su resumen (Nicolas, 2026-11-14). */
export const BATCH = 8;

const SOUND: Record<number, () => void> = { 1: sfx.uncheck, 2: sfx.tick, 3: sfx.check, 4: sfx.confirm };

/** La sesión de repaso: anverso → «Mostrar respuesta» → 4 botones con el intervalo de cada uno. */
/**
 * Repaso extra («Repasar igualmente»): aunque no toque nada.
 * - Hasta 10 nuevas que aún no has visto: estas sí se guardan (empiezan en FSRS como siempre).
 * - Hasta 30 ya empezadas, barajadas: estas NO se guardan (no mueven fechas de FSRS).
 */
async function loadExtra(subjectId?: string, topicIds?: string[]) {
  const [topics, subjects] = await Promise.all([listAllTopics(), listSubjects()]);
  const subjectOf = new Map(topics.map((t) => [t.id, t.subject_id]));
  const levelOf = new Map<string, Level>(subjects.map((s) => [s.id, s.level ?? 'equilibrado']));
  const ids = topicIds?.length ? topicIds : topics.filter((t) => !subjectId || t.subject_id === subjectId).map((t) => t.id);
  const [fresh, started] = await Promise.all([loadNew(ids, 10), loadStarted(ids)]);
  const cards = started.filter((c) => !c.suspended);
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  return { queue: [...fresh, ...cards.slice(0, 30)], topics, levelOfTopic: (tid: string): Level => levelOf.get(subjectOf.get(tid) ?? '') ?? 'equilibrado' };
}

export function Review({ subjectId, topicIds, extra }: { subjectId?: string; topicIds?: string[]; extra?: boolean }) {
  const [queue, setQueue] = useState<CardRow[] | null>(null);
  const realIds = useRef<Set<string>>(new Set()); // repaso extra: las nuevas, que sí se guardan
  const [pause, setPause] = useState(false);
  const [topics, setTopics] = useState<Map<string, Topic>>(new Map());
  const levelOf = useRef<(topicId: string) => Level>(() => 'equilibrado');
  const early = useRef<Set<string>>(new Set());
  const earlyDue = useRef<Map<string, string>>(new Map()); // fecha real de las tarjetas del repaso final (la cola usa «ahora»)
  const [revealed, setRevealed] = useState(false);
  const [ratings, setRatings] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(Date.now());
  const startedAt = useRef(Date.now());
  // Para deshacer: cómo estaban la cola y la tarjeta antes de cada respuesta.
  const history = useRef<{ queue: CardRow[]; card: CardRow; reviewId: Promise<string | null> }[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [leech, setLeech] = useState<CardRow | null>(null);
  const [editing, setEditing] = useState<{ front: string; back: string } | null>(null);
  // Para el juego: lo que tardaste en cada respuesta. Se entrega una vez, al vaciar la cola o al salir.
  const durations = useRef<number[]>([]);
  const reported = useRef(false);
  const report = useCallback((cleared: boolean) => {
    if (extra || reported.current || durations.current.length === 0) return;
    reported.current = true;
    studyBridge.onStudy?.({ startedAt: startedAt.current, durations: [...durations.current], cleared: cleared && !subjectId && !topicIds?.length, label: subjectId ? 'Asignatura' : 'Todo' });
  }, [subjectId, topicIds, extra]);
  const reportRef = useRef(report);
  reportRef.current = report;
  useEffect(() => () => reportRef.current(false), []);

  useEffect(() => {
    (extra ? loadExtra(subjectId, topicIds).then((r) => ({ ...r, earlyIds: new Set<string>(), earlyDue: new Map<string, string>() })) : loadQueue(subjectId, topicIds))
      .then(({ queue, topics, levelOfTopic, earlyIds, earlyDue: realDue }) => { levelOf.current = levelOfTopic; early.current = earlyIds; earlyDue.current = realDue; realIds.current = new Set(queue.filter((c) => c.state === 0).map((c) => c.id)); setQueue(queue); setTopics(new Map(topics.map((t) => [t.id, t]))); shownAt.current = Date.now(); })
      .catch((e) => setError(friendly(e.message)));
  }, [subjectId, topicIds?.join(','), extra]);

  const card = queue?.[0];
  // En el repaso extra solo cuentan de verdad las nuevas (las que llegaron con state 0).
  const isReal = (c: CardRow) => !extra || realIds.current.has(c.id);

  const reveal = useCallback(() => { if (card && !revealed) { setRevealed(true); sfx.page(); } }, [card, revealed]);

  const rate = useCallback((grade: Grade) => {
    if (!card || !queue || !revealed) return;
    const now = new Date();
    const next: Partial<CardRow> & ReturnType<typeof answer> = answer(card, grade, now, levelOf.current(card.topic_id));
    // Sanguijuela: al fallarla por 8.ª vez se aparta de los repasos (si ya existe la columna).
    const becameLeech = isReal(card) && leechNow(grade, card.lapses ?? 0, next.lapses ?? 0, becomesLeech) && hasCardExtras();
    if (becameLeech) next.suspended = true;
    const rest = queue.slice(1);
    // Si vuelve en pocos minutos (pasos de aprendizaje), se queda en esta sesión.
    const at = becameLeech ? -1 : requeueIndex(new Date(next.due), now, rest.length);
    if (at >= 0 && isReal(card)) rest.splice(at, 0, { ...card, ...next });
    const ms = Math.min(Date.now() - shownAt.current, 600_000);
    durations.current.push(ms);
    const reviewId = !isReal(card) ? Promise.resolve<string | null>(null) : saveReview(card.id, next, {
      rating: grade, state: card.state, scheduled_days: next.scheduled_days, duration_ms: ms,
    }).catch((e) => { if (!adminReadOnly()) setError(`No se ha podido guardar una respuesta: ${friendly(e.message)}`); return null; }); // en modo admin no se guarda a propósito
    history.current.push({ queue, card, reviewId });
    if (history.current.length > 30) history.current.shift();
    setCanUndo(true);
    setLeech(becameLeech ? card : null);
    SOUND[grade]();
    if (rest.length === 0) setTimeout(() => { sfx.reward(); reportRef.current(true); }, 250);
    setRatings((r) => [...r, grade]);
    // Tandas de 8: al acabar una, una pausa corta con su resumen (si aún quedan tarjetas).
    if (rest.length > 0 && (ratings.length + 1) % BATCH === 0) setPause(true);
    setQueue(rest);
    setRevealed(false);
    shownAt.current = Date.now();
  }, [card, queue, revealed, ratings.length]);

  /**
   * Deshacer la última respuesta: la tarjeta vuelve a la pantalla y a como estaba en la base de datos.
   * Con `change`, vuelve ya con la respuesta a la vista para elegir otro botón («Cambiar la anterior»).
   */
  const undo = useCallback(async (change = false) => {
    const last = history.current.pop();
    if (!last) return;
    setCanUndo(history.current.length > 0);
    setPause(false);
    setQueue(last.queue);
    setRatings((r) => r.slice(0, -1));
    if (!reported.current) durations.current.pop();
    setRevealed(change);
    setLeech(null);
    shownAt.current = Date.now();
    sfx.undo();
    const { id: _id, topic_id: _t, front: _f, back: _b, created_at: _c, ...before } = last.card;
    const realDue = earlyDue.current.get(last.card.id);
    before.due = dueToRestore(before.due, realDue, new Date()); // no guardar el «ahora» falso del repaso final
    if (isReal(last.card)) undoReview(last.card.id, { ...before, suspended: last.card.suspended ?? false }, last.reviewId).catch((e) => setError(`No se ha podido deshacer: ${friendly(e.message)}`));
  }, []);

  /** Borrar la tarjeta que está en pantalla (con «¿Seguro?»): sale de la cola y de la base de datos. */
  const removeCard = useCallback(async () => {
    if (!card) return;
    const ok = await askConfirm({ title: '¿Borrar esta tarjeta?', message: 'Se borra para siempre, con su historial de repasos.', confirmLabel: 'Borrar tarjeta', danger: true });
    if (!ok) return;
    try {
      await deleteCard(card.id);
      history.current = history.current.filter((h) => h.card.id !== card.id).map((h) => ({ ...h, queue: h.queue.filter((c) => c.id !== card.id) }));
      setCanUndo(history.current.length > 0);
      setQueue((q) => (q ?? []).filter((c) => c.id !== card.id));
      setRevealed(false);
      shownAt.current = Date.now();
      sfx.remove();
    } catch (e) {
      setError(`No se ha podido borrar: ${friendly((e as Error).message)}`);
    }
  }, [card]);

  /** Corregir la tarjeta que está en pantalla sin salir del repaso: se guarda y sigue en la cola. */
  const saveEdit = useCallback(async (front: string, back: string) => {
    if (!card) return;
    try {
      await updateCard(card.id, { front, back });
      const fix = (c: CardRow) => (c.id === card.id ? { ...c, front, back } : c);
      history.current = history.current.map((h) => ({ ...h, card: fix(h.card), queue: h.queue.map(fix) }));
      setQueue((q) => (q ?? []).map(fix));
      setEditing(null);
      sfx.saved();
    } catch (e) {
      setError(`No se ha podido guardar: ${friendly((e as Error).message)}`);
    }
  }, [card]);

  // Teclado: espacio o Enter muestra la respuesta; 1-4 la puntúa; Z o Ctrl+Z deshace.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (editing) return;
      if (document.querySelector('.dialog-backdrop, [data-testid="sure-dialog"]')) return; // con una ventana abierta, las teclas son suyas
      if (pause) {
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPause(false); shownAt.current = Date.now(); sfx.open(); }
        if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); void undo(true); }
        return;
      }
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!revealed) reveal(); else rate(3 as Grade);
      }
      if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); void undo(true); return; }
      if ((e.key === 'e' || e.key === 'E') && card && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setEditing({ front: card.front, back: card.back }); return; }
      const g = GRADES.find((x) => x.key === e.key);
      if (g && revealed) rate(g.grade);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [reveal, rate, revealed, undo, pause, editing, card]);

  const back = subjectId
    ? routeToHash({ view: 'asignatura', subjectId, topicId: topicIds?.length === 1 ? topicIds[0] : undefined })
    : '#academy/';

  if (error && !queue) return <p className="error">{error}</p>;
  if (!queue) return <p className="muted">Barajando tarjetas…</p>;

  if (!card) {
    const s = sessionSummary(ratings);
    const mins = Math.max(1, Math.round((Date.now() - startedAt.current) / 60_000));
    return (
      <section className="review-done panel">
        <p className="eyebrow">Repaso</p>
        {s.total === 0 ? (
          <>
            <h1 className="section-title">{extra ? 'Sin tarjetas para repasar' : 'Nada pendiente'}</h1>
            <p className="muted">{extra ? 'No hay tarjetas aquí todavía.' : 'No hay tarjetas que toquen ahora aquí. Vuelve más tarde o añade tarjetas nuevas.'}</p>
            {!extra && <p><a className="secondary" href={routeToHash({ view: 'repasar', subjectId, topicIds, extra: true })} onClick={() => sfx.open()}><Icon name="play" /> Repasar igualmente</a></p>}
          </>
        ) : (
          <>
            <h1 className="section-title">¡Sesión completada!</h1>
            <div className="stats">
              <div><strong>{s.total}</strong><span>respuestas</span></div>
              <div><strong>{s.retention}%</strong><span>recordadas</span></div>
              <div><strong>{mins} min</strong><span>de estudio</span></div>
            </div>
            {s.again > 0 && <p className="muted">Fallaste {s.again}: volverán pronto, es normal. Así se fija la memoria.</p>}
          </>
        )}
        <div className="row">
          <a className="primary" href={back}><Icon name="left" /> Volver</a>
          {canUndo && <button className="ghost" onClick={() => void undo(true)}><Icon name="undo" /> Cambiar la última respuesta</button>}
        </div>
        {leech && <LeechNote card={leech} onClose={() => setLeech(null)} />}
        {error && <p className="error">{error}</p>}
      </section>
    );
  }

  if (pause) {
    const round = ratings.slice(-BATCH);
    const s = sessionSummary(round);
    const n = Math.round(ratings.length / BATCH);
    return (
      <section className="review-done panel batch-done" data-testid="batch-done">
        <p className="eyebrow">Tanda {n} hecha</p>
        <h1 className="section-title">{s.total - s.again} de {s.total} recordadas</h1>
        <p className="muted">{s.again ? (s.again === 1 ? "La que fallaste volverá dentro de un rato." : `Las ${s.again} que fallaste volverán dentro de un rato.`) : 'Ni un fallo en esta tanda.'} {queue.length === 1 ? 'Queda 1 tarjeta' : `Quedan ${queue.length} tarjetas`} hoy.</p>
        <div className="row">
          <button className="primary" autoFocus onClick={() => { setPause(false); shownAt.current = Date.now(); sfx.open(); }}>
            <Icon name="play" /> Siguiente tanda ({Math.min(BATCH, queue.length)}) <kbd>espacio</kbd>
          </button>
          <a className="ghost" href={back}><Icon name="left" /> Terminar aquí</a>
          {canUndo && <button className="ghost" onClick={() => void undo(true)}><Icon name="undo" /> Cambiar la última</button>}
        </div>
      </section>
    );
  }

  const c = countsFor(queue);
  const topic = topics.get(card.topic_id);
  const intervals = revealed ? previewIntervals(card, new Date(), levelOf.current(card.topic_id)) : null;

  return (
    <section className="review">
      <nav className="crumbs">
        <a className="back-btn" href={back}><Icon name="left" size={16} /> Salir</a>
        <button className="ghost small undo-btn" onClick={() => void undo()} disabled={!canUndo} title="Deshacer la última respuesta"><Icon name="undo" size={16} /> Deshacer</button>
        <button className="ghost small edit-card" onClick={() => card && setEditing({ front: card.front, back: card.back })} title="Corregir esta tarjeta (E)"><Icon name="edit" size={16} /> Editar</button>
        <button className="ghost small danger delete-card" onClick={() => void removeCard()} title="Borrar esta tarjeta para siempre"><Icon name="trash" size={16} /> Borrar tarjeta</button>
        <span className="batch-dots" aria-label={`Tanda: ${ratings.length % BATCH} de ${BATCH}`} title="Tanda de 8">
          {Array.from({ length: BATCH }, (_, i) => <i key={i} className={i < ratings.length % BATCH ? 'on' : undefined} />)}
        </span>
        <span className="counts" title="Nuevas · Aprendiendo · Repaso">
          <span className="pill new">{c.nuevas}</span>
          <span className="pill learn">{c.aprendiendo}</span>
          <span className="pill due">{c.repaso}</span>
        </span>
      </nav>
      {extra && <p className="muted small extra-note" data-testid="extra-note">{isReal(card) ? 'Repaso extra · tarjeta nueva: esta sí cuenta para tus repasos.' : 'Repaso extra: esta respuesta no cambia sus fechas.'}</p>}

      {leech && <LeechNote card={leech} onClose={() => setLeech(null)} />}
      {editing ? (
        <form className="flashcard card-form fc-edit" onSubmit={(e) => { e.preventDefault(); if (editing.front.trim()) void saveEdit(editing.front.trim(), editing.back.trim()); }}>
          <textarea aria-label="Pregunta" value={editing.front} rows={3} autoFocus onChange={(e) => setEditing({ ...editing, front: e.target.value })} />
          <textarea aria-label="Respuesta" value={editing.back} rows={4} onChange={(e) => setEditing({ ...editing, back: e.target.value })} />
          <div className="row">
            <button className="primary" disabled={!editing.front.trim()}><Icon name="check" /> Guardar</button>
            <button type="button" className="ghost" onClick={() => setEditing(null)}>Cancelar</button>
          </div>
        </form>
      ) : (
      <article className="flashcard" onClick={reveal}>
        {topic && <p className="eyebrow">{topic.title}{early.current.has(card.id) && <span className="pill learn early-pill">repaso final</span>}</p>}
        <ErrorBoundary key={card.id} label="esta tarjeta">
        <Suspense fallback={<p>{card.front}</p>}>
          <div className="fc-front"><Markdown text={card.front} /></div>
          {revealed && <><hr /><div className="fc-back"><Markdown text={card.back || '_(sin respuesta)_'} /></div></>}
        </Suspense>
        </ErrorBoundary>
      </article>
      )}

      {!revealed ? (
        <div className="reveal-row">
          {canUndo && (
            <button className="ghost change-answer" onClick={() => void undo(true)} title="Vuelve a la tarjeta anterior para elegir otra dificultad (Z)">
              <Icon name="undo" /> Cambiar la anterior <kbd>Z</kbd>
            </button>
          )}
          <button className="primary reveal" onClick={reveal}>Mostrar respuesta <kbd>espacio</kbd></button>
        </div>
      ) : (
        <div className="grades">
          {GRADES.map((g) => (
            <button key={g.grade} className={`grade g${g.grade}`} onClick={() => rate(g.grade)}>
              <span className="when">{intervals?.[g.grade]}</span>
              <span>{g.label}</span>
              <kbd>{g.key}</kbd>
            </button>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** Aviso al apartar una sanguijuela, con enlace para reescribirla. */
function LeechNote({ card, onClose }: { card: CardRow; onClose: () => void }) {
  return (
    <div className="leech-note" role="status">
      <p>
        <strong>Has fallado esta tarjeta {LEECH_LAPSES} veces</strong> («{card.front.slice(0, 60)}{card.front.length > 60 ? '…' : ''}»). La he apartado:
        repasarla más no sirve. Reescríbela más corta o divídela en dos, y vuelve a activarla desde su tema.
      </p>
      <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" size={16} /></button>
    </div>
  );
}

/** Panel «Hoy» de la estantería: cuántas tarjetas tocan, en total y por asignatura. */
type TodayData = {
  total: ReturnType<typeof countsFor>; bySubject: { s: Subject; n: number }[];
  exams: { e: ExamDate; daysLeft: number; s?: Subject }[]; budget: Awaited<ReturnType<typeof loadQueue>>['budget'];
  period?: { from: string; until: string } | null;
  tasks?: DayTask[];
  /** Tareas del plan de los próximos 6 días (todas las asignaturas), por día YYYY-MM-DD. */
  week?: { day: string; tasks: DayTask[] }[];
  /** Ya tienes respuestas para ajustar FSRS a tu memoria (y aún no lo has hecho, o tienes el doble que la última vez). */
  tune?: boolean;
};

/**
 * «Hoy» sale al instante: se pinta lo último que se calculó (de hoy) y se refresca por detrás.
 * La cuenta tarda varias consultas a la base de datos; sin esto el panel aparecía con retraso y movía la estantería.
 */
const todayKey = () => `excelsior:acad-today:${getUserId() ?? 'anon'}`; // por cuenta: otra persona en el mismo navegador no ve tu «Hoy»
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
let todayMem: { day: string; data: TodayData } | null = null;
let todayLoad: Promise<TodayData> | null = null;

function cachedToday(): TodayData | null {
  if (!todayMem) {
    try { todayMem = JSON.parse(localStorage.getItem(todayKey()) ?? 'null'); } catch { todayMem = null; }
  }
  return todayMem?.day === localDay() ? todayMem.data : null;
}

/** Olvida el «Hoy» guardado (p. ej. tras mover las fechas al terminar una pausa). */
export function resetTodayCache() {
  todayMem = null;
  todayLoad = null;
  try { localStorage.removeItem(todayKey()); } catch { /* sin almacenamiento */ }
}

/** ¿Toca ajustar FSRS? Con 1000 respuestas y sin ajustar, o con el doble de las que usaste la última vez. */
async function tuneDue(): Promise<boolean> {
  try {
    const [n, st] = await Promise.all([countReviews(), getSettings()]);
    return n >= MIN_REVIEWS && (!st?.fsrs_params || n >= 2 * (st.params_reviews ?? 0));
  } catch { return false; }
}

/** Empieza a calcular «Hoy» (la estantería lo llama al abrirse, a la vez que carga las asignaturas). */
export function prefetchToday(): Promise<TodayData> {
  todayLoad ??= Promise.all([loadQueue(), listSubjects(), tuneDue()])
    .then(([{ queue, topics, exams, budget, period, tasks }, subjects, tune]) => {
      const subjectOf = new Map(topics.map((t) => [t.id, t.subject_id]));
      const bySubject = subjects
        .map((s) => ({ s, n: queue.filter((c) => subjectOf.get(c.topic_id) === s.id).length }))
        .filter((x) => x.n > 0);
      const soon = exams.filter((e) => e.daysLeft <= 14).map((e) => ({ e, daysLeft: e.daysLeft, s: subjects.find((s) => s.id === e.subject_id) }));
      const named = (tasks ?? []).map((t) => { const s = subjects.find((x) => x.id === t.subjectId); return { ...t, subjectName: s?.name, color: s?.color }; });
      const nameIt = (t: DayTask) => { const s = subjects.find((x) => x.id === t.subjectId); return { ...t, subjectName: s?.name, color: s?.color }; };
      const live = new Set(exams.map((x) => x.id));
      const now = new Date();
      const week = [1, 2, 3, 4, 5, 6].map((i) => {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
        return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, tasks: tasksToday(d, undefined, live).map(nameIt) };
      }).filter((w) => w.tasks.length);
      const data: TodayData = { total: countsFor(queue), bySubject, exams: soon, budget, period, tasks: named, week, tune };
      todayMem = { day: localDay(), data };
      try { localStorage.setItem(todayKey(), JSON.stringify(todayMem)); } catch { /* sin espacio: solo memoria */ }
      return data;
    })
    .finally(() => { todayLoad = null; });
  return todayLoad;
}

export function TodayPanel() {
  const [data, setData] = useState<TodayData | null>(cachedToday);
  const [error, setError] = useState<string | null>(null);
  const [editBudget, setEditBudget] = useState(false);
  const [budgetMin, setBudgetMin] = useState(studyBridge.budgetMin);
  const [examBudget, setExamBudget] = useState(studyBridge.examBudgetMin);
  const first = useRef(true);

  useEffect(() => {
    let alive = true;
    // Al cambiar los minutos hay que recalcular aunque ya hubiera una cuenta en marcha.
    if (!first.current) todayLoad = null;
    first.current = false;
    prefetchToday()
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e) => { if (alive) setError(friendly(e.message)); });
    return () => { alive = false; };
  }, [budgetMin, examBudget]);

  function pickBudget(min: number | null) {
    studyBridge.setBudget?.(min);
    studyBridge.budgetMin = min;
    setBudgetMin(min);
    setEditBudget(false);
    sfx.tick();
  }
  function pickExamBudget(min: number | null) {
    studyBridge.setExamBudget?.(min);
    studyBridge.examBudgetMin = min;
    setExamBudget(min);
    setEditBudget(false);
    sfx.tick();
  }

  const pause = studyBridge.pause;
  if (pause) return (
    <div className="today panel" data-testid="today-paused">
      <div className="today-main">
        <div>
          <p className="eyebrow">Hoy</p>
          <p className="today-num">Tarjetas en pausa</p>
          <p className="small muted">{pause.until ? `Vuelven el ${new Date(new Date(`${pause.until}T12:00:00`).getTime() + 86_400_000).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}.` : 'Hasta que la reanudes.'} Al volver, las fechas de repaso se mueven los días de pausa.</p>
        </div>
        <a className="secondary" href={routeToHash({ view: 'repasar', extra: !data || data.total.nuevas + data.total.aprendiendo + data.total.repaso === 0 })} onClick={() => sfx.open()}><Icon name="play" /> Repasar igualmente</a>
      </div>
    </div>
  );
  if (error && !data) return <div className="today panel"><p className="eyebrow">Hoy</p><p className="muted small">{error}</p></div>;
  if (!data) return (
    <div className="today panel" aria-busy="true" data-testid="today-loading">
      <div className="today-main"><div><p className="eyebrow">Hoy</p><p className="today-num muted">Contando tarjetas…</p></div></div>
    </div>
  );
  const sum = data.total.nuevas + data.total.aprendiendo + data.total.repaso;
  const tasks = data.tasks ?? [];
  const taskHref = (t: DayTask) => t.kind === 'simulacro' && t.examId ? routeToHash({ view: 'simulacro', subjectId: t.subjectId, examId: t.examId })
    : t.kind === 'simulacro' || t.kind === 'fallos' ? routeToHash({ view: 'simulacros', subjectId: t.subjectId })
    : routeToHash({ view: 'asignatura', subjectId: t.subjectId, topicId: t.topicId });

  return (
    <div className="today panel">
      <div className="today-main">
        <div>
          <p className="eyebrow">Hoy</p>
          <p className="today-num">{sum === 0 ? (tasks.length ? `${tasks.length} ${tasks.length === 1 ? 'tarea' : 'tareas'} del plan` : 'Todo repasado') : `${sum} tarjetas`}</p>
          {sum > 0 && (
            <p className="small">
              <span className="pill new">{data.total.nuevas} nuevas</span>{' '}
              <span className="pill learn">{data.total.aprendiendo} aprendiendo</span>{' '}
              <span className="pill due">{data.total.repaso} repaso</span>
            </p>
          )}
        </div>
        {sum > 0
          ? <a className="primary" href={routeToHash({ view: 'repasar' })} onClick={() => sfx.open()}><Icon name="play" /> Repasar todo</a>
          : <a className="secondary" href={routeToHash({ view: 'repasar', extra: true })} onClick={() => sfx.open()}><Icon name="play" /> Repasar igualmente</a>}
      </div>
      <BudgetLine budget={data.budget} budgetMin={budgetMin} examBudget={examBudget} period={data.period ?? null} editing={editBudget} onEdit={() => { setEditBudget(!editBudget); sfx.tick(); }} onPick={pickBudget} onPickExam={pickExamBudget} />
      {tasks.length > 0 && (
        <ul className="today-list" data-testid="today-tasks">
          {tasks.map((t, i) => {
            return (
              <li key={i} style={{ '--spine': t.color ?? 'var(--c2)' } as React.CSSProperties}>
                <a href={taskHref(t)} onClick={() => sfx.open()}>
                  <span className="dot" /> {t.subjectName ? `${t.subjectName}: ` : ''}{t.text} <span className="muted small">· {t.minutes} min{t.kind === 'simulacro' ? ', aparte de tus minutos' : ''}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {data.week && data.week.length > 0 && (
        <details className="today-week" data-testid="today-week">
          <summary>Esta semana · {data.week.reduce((a, w) => a + w.tasks.length, 0)} tareas del plan</summary>
          <ul>
            {data.week.map((w) => (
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
      )}
      {data.tune && (
        <p className="small today-tune"><Icon name="chart" size={14} /> Ya tienes respuestas para ajustar las tarjetas a tu memoria. <a href={routeToHash({ view: 'ajustar' })} onClick={() => sfx.open()}>Ajustar FSRS</a></p>
      )}
      {data.exams.length > 0 && (
        <ul className="today-exams">
          {data.exams.map(({ e, daysLeft, s }) => (
            <li key={e.id} style={{ '--spine': s?.color ?? 'var(--c2)' } as React.CSSProperties}>
              <a href={routeToHash({ view: 'simulacros', subjectId: e.subject_id })} onClick={() => sfx.open()}>
                <span className={daysLeft <= 3 ? 'countdown small hot' : 'countdown small'}><strong>{daysLeft}</strong><span>{daysLeft === 1 ? 'día' : 'días'}</span></span>
                <span><strong>{s?.name ?? 'Examen'}</strong> · {e.title}</span>
                <span className="muted small">{daysLeft <= FINAL_DAYS ? 'repaso final activo' : 'ver plan'}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {data.bySubject.length > 1 && (
        <ul className="today-list">
          {data.bySubject.map(({ s, n }) => (
            <li key={s.id} style={{ '--spine': s.color } as React.CSSProperties}>
              <a href={routeToHash({ view: 'repasar', subjectId: s.id })} onClick={() => sfx.open()}>
                <span className="dot" /> {s.name} <strong>{n}</strong>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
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
          : budget ? <span>Hoy: unos <strong>{budget.estMin} min</strong> de tus <strong>{todayMin} min</strong>{budget.doneMin >= 1 ? ` · llevas ${Math.round(budget.doneMin)} min` : ''} <span className="muted">(estimación con tu tiempo real por tarjeta: {budget.secPerCard} s)</span></span>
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
