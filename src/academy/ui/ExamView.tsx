import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { deleteExam, getExam, listSubjects, listTopics, updateExam } from '../study/api';
import { correctionPrompt, examStatus, formatClock, formatGrade, gradeFromCorrection } from '../study/exams';
import { byPosition, routeToHash } from '../study/logic';
import type { Exam, Subject } from '../study/types';
import { sfx } from '../sfx';
import { studyBridge } from '../bridge';
import { askConfirm, askText } from './Dialog';
import { friendlyExam, gradeClass, STATUS_LABEL } from './Exams';
import { Icon } from './Icon';
import { Menu } from './Kit';
import { MentorButton } from './Mentor';
import { askMentor, forMentor, MentorError, openMentor, useMentorContext } from '../study/mentor';

const Markdown = lazy(() => import('./Markdown').then((m) => ({ default: m.Markdown })));
const Md = ({ text }: { text: string }) => <Suspense fallback={<p className="muted">Cargando…</p>}><Markdown text={text} /></Suspense>;

/**
 * Un simulacro, en tres pasos:
 * 1. Empezar → ves el enunciado, corre el reloj y escribes (se guarda solo).
 * 2. Terminar → copias enunciado + respuestas y lo pegas en el proyecto para que la skill lo corrija.
 * 3. Pegas la corrección → queda guardada con su nota.
 */
export function ExamView({ subjectId, examId }: { subjectId: string; examId: string }) {
  const [exam, setExam] = useState<Exam | null>(null);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [topics, setTopics] = useState<{ id: string; title: string }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getExam(examId).then(setExam).catch((e) => setError(friendlyExam(e.message)));
    listSubjects().then((ss) => setSubject(ss.find((s) => s.id === subjectId) ?? null)).catch(() => {});
    listTopics(subjectId).then((t) => setTopics(byPosition(t).map(({ id, title }) => ({ id, title })))).catch(() => {});
  }, [examId, subjectId]);

  /** Cambia el simulacro en pantalla y en la base de datos. */
  async function patch(p: Partial<Exam>, sound?: () => void): Promise<boolean> {
    if (!exam) return false;
    const before = exam;
    setExam({ ...exam, ...p });
    try {
      await updateExam(exam.id, p);
      // El calendario y las misiones se enteran antes de completar la misión (si no, la «hacían» otra vez).
      if ('finished_at' in p || 'title' in p) studyBridge.onSimPatch?.(exam.id, { ...('finished_at' in p ? { finished_at: p.finished_at ?? null } : {}), ...('title' in p && p.title ? { title: p.title } : {}) });
      sound?.(); return true;
    }
    catch (e) { setExam(before); setError((e as Error).message); sfx.error(); return false; } // si falla, la pantalla vuelve a lo guardado
  }
  const examLabel = () => (subject ? `${subject.name} · ${exam?.title ?? ''}` : exam?.title ?? 'Simulacro');

  const fixed = !!exam && examStatus(exam) === 'corregido';
  useMentorContext(2, exam ? {
    label: exam.title, thread: `simulacro:${examId}`, subjectId,
    // Con un solo tema, las tarjetas van a él; con varios (o ninguno marcado), eliges tú.
    topicId: exam.topic_ids.length === 1 ? exam.topic_ids[0] : undefined,
    topics: exam.topic_ids.length ? topics.filter((t) => exam.topic_ids.includes(t.id)) : topics,
    text: () => fixed ? examText(exam, 9000) : `Simulacro «${exam.title}».`,
    chips: ['Explícame mis fallos', CARDS_OF_FAILS, 'Ponme una pregunta parecida'],
    // Antes de tener la nota no hay ayuda: un simulacro con ayuda no mide nada.
    blocked: fixed ? undefined : 'El mentor no ayuda con un simulacro hasta que tenga nota: si no, no mediría lo que sabes.',
  } : null);

  const back = routeToHash({ view: 'simulacros', subjectId });
  if (!exam) return <p className="muted">{error ?? 'Abriendo simulacro…'}</p>;
  const st = examStatus(exam);

  return (
    <section className="stack" style={{ '--spine': subject?.color ?? 'var(--c2)' } as React.CSSProperties}>
      <nav className="crumbs">
        <a className="back-btn" href={back} onClick={() => sfx.page()}><Icon name="left" size={16} /> Simulacros</a>
        <a href="#academy/asignaturas">Asignaturas</a> <span>›</span>
        <a href={routeToHash({ view: 'asignatura', subjectId })}>{subject?.name ?? '…'}</a>
      </nav>

      <header className="exam-head">
        <div>
          <p className="eyebrow">Simulacro · {STATUS_LABEL[st]}</p>
          <h1 className="page-title">{exam.title}</h1>
        </div>
        {st === 'corregido' && <span className={`grade-badge big ${gradeClass(exam.grade!)}`}>{formatGrade(exam.grade!)}</span>}
        <Menu label="Opciones del simulacro" items={[
          { icon: 'edit', label: 'Renombrar', onSelect: async () => {
            const t = await askText({ title: 'Renombrar simulacro', label: 'Título', initial: exam.title });
            if (t) patch({ title: t }, sfx.saved);
          } },
          ...(st === 'corregido' ? [{ icon: 'undo' as const, label: 'Cambiar la corrección', onSelect: () => patch({ grade: null }, sfx.undo) }] : []),
          { icon: 'trash', label: 'Borrar', danger: true, onSelect: async () => {
            if (await askConfirm({ title: `¿Borrar «${exam.title}»?`, message: 'Se borran también tus respuestas y la corrección.', confirmLabel: 'Borrar simulacro', danger: true })) {
              try { await deleteExam(exam.id); sfx.remove(); location.hash = back; } catch (e) { setError((e as Error).message); sfx.error(); }
            }
          } },
        ]} />
      </header>

      {st === 'pendiente' && <Start exam={exam} onStart={() => patch({ started_at: new Date().toISOString() }, sfx.start)}
        onPaper={async () => {
          if (await patch({ finished_at: new Date().toISOString() }, sfx.page)) studyBridge.onExam?.({ examId, label: examLabel(), startedAt: Date.now(), seconds: null });
        }} />}
      {st === 'en-curso' && <Doing exam={exam} onError={setError} onFinish={async (answers) => {
        const started = new Date(exam.started_at!).getTime();
        const sec = Math.round((Date.now() - started) / 1000);
        if (await patch({ answers, finished_at: new Date().toISOString(), duration_sec: sec }, sfx.done)) studyBridge.onExam?.({ examId, label: examLabel(), startedAt: started, seconds: sec });
      }} />}
      {st === 'sin-corregir' && <Correct exam={exam} subjectName={subject?.name ?? ''} onSave={(correction, grade) => patch({ correction, grade }, sfx.victory)} />}
      {st === 'corregido' && <Result exam={exam} />}

      {error && <p className="error">{error}</p>}
    </section>
  );
}

const CARDS_OF_FAILS = 'Crea tarjetas de mis fallos';
const examText = (e: Exam, max: number) => [`Simulacro «${e.title}»${e.grade !== null ? `, nota ${formatGrade(e.grade)}` : ''}.`, `# Enunciado\n${forMentor(e.statement, max)}`, `# Respuestas del estudiante\n${forMentor(e.answers || '(en papel)', max)}`, e.correction.trim() ? `# Corrección\n${forMentor(e.correction, 5000)}` : ''].filter(Boolean).join('\n\n');
/** Tope de lo que lee el mentor al corregir (igual que MAX_CONTEXT en la función). */
const MAX_FIX = 23_000;

function Start({ exam, onStart, onPaper }: { exam: Exam; onStart: () => void; onPaper: () => void }) {
  return (
    <div className="exam-start panel">
      <Icon name="exam" size={34} />
      <p>
        {exam.time_limit_min ? <>Tienes <strong>{exam.time_limit_min} min</strong>. </> : 'Sin límite de tiempo: el reloj solo cuenta. '}
        Sin apuntes, como en el examen de verdad. El enunciado aparece al empezar.
      </p>
      <button className="primary big" onClick={onStart}><Icon name="play" /> Empezar</button>
      <button className="link" onClick={onPaper}>Ya lo he hecho en papel</button>
    </div>
  );
}

function Doing({ exam, onFinish, onError }: { exam: Exam; onFinish: (answers: string) => Promise<void>; onError: (m: string) => void }) {
  const [answers, setAnswers] = useState(exam.answers);
  const [saved, setSaved] = useState(true);
  const [now, setNow] = useState(Date.now());
  const latest = useRef(answers);
  latest.current = answers;
  const lastSaved = useRef(exam.answers); // lo último que sabemos que está en la base de datos

  // El reloj cuenta desde started_at (guardado en la base de datos): si recargas la página, no se pierde.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  // Guardado automático 1,5 s después de dejar de escribir.
  useEffect(() => {
    if (answers === exam.answers && saved) return;
    setSaved(false);
    const t = setTimeout(() => { const a = latest.current; updateExam(exam.id, { answers: a }).then(() => { lastSaved.current = a; setSaved(true); }).catch((e) => onError(e.message)); }, 1500);
    return () => clearTimeout(t);
  }, [answers]);
  // Al salir de la pantalla (o entregar) con texto sin guardar, se guarda ya: no se pierde lo de los últimos 1,5 s.
  useEffect(() => () => { if (latest.current !== lastSaved.current) void updateExam(exam.id, { answers: latest.current }).catch(() => {}); }, []);

  const elapsed = (now - new Date(exam.started_at!).getTime()) / 1000;
  const limit = exam.time_limit_min ? exam.time_limit_min * 60 : null;
  const over = limit !== null && elapsed > limit;

  async function finish() {
    if (!(await askConfirm({ title: '¿Entregar el simulacro?', message: 'Ya no podrás cambiar las respuestas.', confirmLabel: 'Entregar' }))) return;
    await onFinish(answers);
  }

  return (
    <>
      <div className={over ? 'exam-bar over' : 'exam-bar'}>
        <span className="clock"><Icon name="clock" /> {limit !== null && !over ? formatClock(limit - elapsed) : formatClock(elapsed)}</span>
        <span className="muted small">{limit === null ? 'transcurrido' : over ? `pasado de ${exam.time_limit_min} min` : 'quedan'} · {saved ? 'guardado' : 'guardando…'}</span>
        <button className="primary" onClick={finish}><Icon name="check" /> Entregar</button>
      </div>
      <div className="exam-work">
        <article className="paper exam-paper"><Md text={exam.statement} /></article>
        <div className="exam-answers">
          <label className="muted small" htmlFor="answers">Tus respuestas (pon el número de cada pregunta)</label>
          <textarea id="answers" value={answers} onChange={(e) => setAnswers(e.target.value)} spellCheck placeholder={'1.1. …\n\n1.2. …'} />
        </div>
      </div>
    </>
  );
}

function Correct({ exam, subjectName, onSave }: { exam: Exam; subjectName: string; onSave: (correction: string, grade: number) => void }) {
  const [copied, setCopied] = useState(false);
  const [correction, setCorrection] = useState(exam.correction);
  const [grade, setGrade] = useState(exam.correction ? String(gradeFromCorrection(exam.correction) ?? '') : '');
  const n = Number(grade.replace(',', '.'));
  const valid = grade.trim() !== '' && n >= 0 && n <= 10;

  const [fixing, setFixing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const fill = (text: string) => {
    setCorrection(text);
    const g = gradeFromCorrection(text);
    if (g !== null) setGrade(String(g).replace('.', ','));
  };
  const typed = exam.answers.trim().length > 0;
  const paper = `# Enunciado\n${exam.statement}\n\n# Respuestas del estudiante\n${exam.answers}`;
  /** El mentor corrige aquí mismo; tú revisas la nota y la guardas. */
  async function fix() {
    if (paper.length > MAX_FIX) { setProblem('Es demasiado largo para el mentor. Cópialo y corrígelo en tu IA.'); return; }
    if (correction.trim() && !(await askConfirm({ title: '¿Cambiar la corrección que hay escrita?', message: 'El mentor la sustituye por la suya.', confirmLabel: 'Cambiarla' }))) return;
    abort.current = new AbortController();
    setFixing(true); setProblem(null);
    const before = correction;
    try {
      const r = await askMentor({ mode: 'corregir', context: `Asignatura: ${subjectName}\n\n${paper}`, signal: abort.current.signal, onText: setCorrection });
      fill(r.text);
      if (r.cut) setProblem('La corrección ha llegado cortada. Pídela otra vez o revísala a mano.');
      sfx.confirm();
    } catch (e) {
      setCorrection(before);
      if (e instanceof MentorError && e.kind === 'locked') openMentor();
      if ((e as Error).name !== 'AbortError') { setProblem((e as Error).message); sfx.error(); }
    }
    setFixing(false);
  }

  async function copy() {
    const text = correctionPrompt(exam, subjectName);
    try { await navigator.clipboard.writeText(text); } catch {
      // Sin permiso para el portapapeles: se descarga como archivo.
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
      a.download = `${exam.title}.md`;
      a.click();
    }
    setCopied(true); sfx.confirm();
  }

  return (
    <div className="stack">
      <div className="mentor-fix">
        <div>
          <strong>Que lo corrija el mentor <span className="pro-tag">Pro</span></strong>
          <p className="muted small">{typed ? 'Puntúa cada pregunta. Tú revisas la nota antes de guardarla: puede equivocarse.' : 'Solo lee respuestas escritas aquí. Si lo hiciste en papel, usa los pasos de abajo.'}</p>
        </div>
        <button type="button" className="primary" disabled={!typed || fixing} onClick={() => void fix()}><Icon name="sparkles" /> {fixing ? 'Corrigiendo…' : 'Corregir con el mentor'}</button>
      </div>
      {problem && <p className="error" role="alert">{problem}</p>}
      <p className="muted small">O corrígelo con tu IA de siempre:</p>
      <ol className="steps">
        <li className={copied ? 'done' : ''}>
          <div>
            <strong>Copia el simulacro con tus respuestas</strong>
            <p className="muted small">{exam.answers.trim() ? 'Pégalo en el proyecto Protocolo Excelsior.' : 'Pégalo en el proyecto Protocolo Excelsior y añade las fotos de tus respuestas.'}</p>
          </div>
          <button className={copied ? 'ghost' : 'secondary'} onClick={copy}><Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Copiado' : 'Copiar para corregir'}</button>
        </li>
        <li>
          <div>
            <strong>Pega aquí la corrección</strong>
            <p className="muted small">La nota se lee sola si la corrección dice «Nota: X / 10».</p>
          </div>
        </li>
      </ol>
      <textarea className="correction-input" rows={8} value={correction} readOnly={fixing} placeholder="Aquí va la corrección…"
        onChange={(e) => fill(e.target.value)} />
      <div className="row correction-foot">
        <label className="grade-field">Nota <input value={grade} onChange={(e) => setGrade(e.target.value)} inputMode="decimal" placeholder="—" aria-label="Nota sobre 10" /> / 10</label>
        <button className="primary" disabled={!valid || fixing} onClick={() => onSave(correction.trim(), Math.round(n * 100) / 100)}><Icon name="check" /> Guardar corrección</button>
      </div>
      <Details exam={exam} />
    </div>
  );
}

function Result({ exam }: { exam: Exam }) {
  return (
    <div className="stack">
      <p className="muted small exam-meta">
        {exam.finished_at && new Date(exam.finished_at).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}
        {exam.duration_sec ? ` · ${Math.max(1, Math.round(exam.duration_sec / 60))} min` : ' · en papel'}
        {exam.time_limit_min ? ` de ${exam.time_limit_min}` : ''}
      </p>
      {exam.correction.trim()
        ? <article className="paper"><Md text={exam.correction} /></article>
        : <p className="empty-state">Guardaste solo la nota.</p>}
      {exam.correction.trim() && <div className="row"><MentorButton small /><button type="button" className="ghost small" onClick={() => { openMentor(CARDS_OF_FAILS); sfx.open(); }}><Icon name="cards" size={16} /> {CARDS_OF_FAILS}</button></div>}
      <Details exam={exam} />
    </div>
  );
}

function Details({ exam }: { exam: Exam }) {
  return (
    <>
      <details className="fold">
        <summary><Icon name="exam" size={16} /> Enunciado</summary>
        <div className="paper"><Md text={exam.statement} /></div>
      </details>
      {exam.answers.trim() && (
        <details className="fold">
          <summary><Icon name="edit" size={16} /> Tus respuestas</summary>
          <pre className="answers-text">{exam.answers}</pre>
        </details>
      )}
    </>
  );
}
