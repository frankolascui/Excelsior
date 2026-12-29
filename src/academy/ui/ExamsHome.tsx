// Exámenes: los de todas las asignaturas, cómo llegas a cada uno y los simulacros a medias.
import { useEffect, useState } from 'react';
import { listTopics } from '../study/api';
import { examStatus } from '../study/exams';
import { byPosition, routeToHash } from '../study/logic';
import { useOverviewState, type ExamState } from '../study/overview';
import type { Subject, Topic } from '../study/types';
import { sfx } from '../sfx';
import { ExamDateForm } from './ExamDates';
import { STATUS_LABEL } from './Exams';
import { Icon } from './Icon';
import { Modal } from './Kit';

/** Una línea por examen: días que faltan, si vas bien y el enlace a su plan. */
export function ExamRow({ e }: { e: ExamState }) {
  const { verdict: v, daysLeft, subject, exam } = e;
  return (
    <li style={{ '--spine': subject?.color ?? 'var(--c2)' } as React.CSSProperties}>
      <a href={routeToHash({ view: 'simulacros', subjectId: exam.subject_id })} onClick={() => sfx.open()}>
        <span className={daysLeft <= 3 ? 'countdown small hot' : 'countdown small'}><strong>{daysLeft}</strong><span>{daysLeft === 1 ? 'día' : 'días'}</span></span>
        <span className="exam-row-main">
          <strong>{exam.title}</strong>
          <span className="muted small"><span className="dot" /> {subject?.name ?? 'Examen'} · {new Date(`${exam.date}T12:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        </span>
        <span className={`verdict l-${v.light}`}><span>{v.title}</span>{v.score !== null && <small>{v.score} % · toca {v.expected} %</small>}</span>
      </a>
    </li>
  );
}

export function ExamsHome() {
  const { ov, error, retry } = useOverviewState();
  const [adding, setAdding] = useState<Subject | 'elegir' | null>(null);
  if (!ov) return error
    ? <div className="stack"><p className="error">No se han podido cargar los exámenes. ({error})</p><div className="row"><button type="button" className="secondary" onClick={retry}><Icon name="undo" size={16} /> Probar otra vez</button></div></div>
    : <p className="muted">Cargando exámenes…</p>;
  const open = ov.sims.map((s) => ({ s, st: examStatus(s) })).filter((x) => x.st === 'sin-corregir' || x.st === 'en-curso' || x.st === 'pendiente')
    .sort((a, b) => ['sin-corregir', 'en-curso', 'pendiente'].indexOf(a.st) - ['sin-corregir', 'en-curso', 'pendiente'].indexOf(b.st));
  const nameOf = (id: string) => ov.subjects.find((s) => s.id === id);
  const start = () => { setAdding(ov.subjects.length === 1 ? ov.subjects[0] : 'elegir'); sfx.open(); };
  return (
    <section className="stack">
      <header className="home-head">
        <h1 className="section-title">Exámenes</h1>
        {ov.subjects.length > 0 && <button type="button" className="secondary" onClick={start}><Icon name="plus" /> Añadir examen</button>}
      </header>
      {ov.exams.length
        ? <ul className="exam-list panel">{ov.exams.map((e) => <ExamRow key={e.exam.id} e={e} />)}</ul>
        : <p className="empty-state">{ov.subjects.length ? 'Sin exámenes a la vista. Añade la fecha y Academy te hará un plan hasta ese día.' : 'Crea antes una asignatura.'}</p>}
      {open.length > 0 && (
        <section className="stack">
          <h2 className="home-h2">Simulacros pendientes</h2>
          <ul className="pages">
            {open.map(({ s, st }) => (
              <li key={s.id} className="page-row exam-row" style={{ '--spine': nameOf(s.subject_id)?.color ?? 'var(--c2)' } as React.CSSProperties}>
                <a href={routeToHash({ view: 'simulacro', subjectId: s.subject_id, examId: s.id })} onClick={() => sfx.open()}>
                  <span className="page-name"><Icon name="exam" size={16} /> {s.title}</span>
                  <span className="page-meta">{nameOf(s.subject_id)?.name}{s.time_limit_min ? ` · ${s.time_limit_min} min` : ''}</span>
                </a>
                <span className={`pill ex-${st}`}>{STATUS_LABEL[st]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="muted small">Los planes, las notas y los simulacros hechos están dentro de cada asignatura.</p>
      {adding === 'elegir' && (
        <Modal title="¿De qué asignatura?" onClose={() => setAdding(null)}>
          <div className="chips">
            {byPosition(ov.subjects).map((s) => <button key={s.id} type="button" className="chip" onClick={() => { setAdding(s); sfx.tick(); }}><span className="dot" style={{ background: s.color }} /> {s.name}</button>)}
          </div>
        </Modal>
      )}
      {adding && adding !== 'elegir' && <AddExam subject={adding} onClose={() => setAdding(null)} />}
    </section>
  );
}

function AddExam({ subject, onClose }: { subject: Subject; onClose: () => void }) {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  useEffect(() => { listTopics(subject.id).then((t) => setTopics(byPosition(t)), () => setTopics([])); }, [subject.id]);
  if (!topics) return null;
  return <ExamDateForm subjectId={subject.id} topics={topics} exam={null} onClose={onClose}
    onDone={() => { onClose(); location.hash = routeToHash({ view: 'simulacros', subjectId: subject.id }); }} />;
}
