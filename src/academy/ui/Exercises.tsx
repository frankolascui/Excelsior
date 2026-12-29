import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { createExercise, deleteExercise, listExercises, updateExercise } from '../study/api';
import { finishRound, splitExercises, tally, toggleMark, type ExerciseItem, type Mark } from '../study/exercises';
import { byPosition, nextPosition, swapWithNeighbour, titleFromMarkdown } from '../study/logic';
import { stripLeadingTitle, tidyText } from '../study/format';
import type { ExerciseSheet } from '../study/types';
import { sfx } from '../sfx';
import { askConfirm } from './Dialog';
import { Icon } from './Icon';
import { DropZone, Menu, Modal, Toggle } from './Kit';
import { WriteBoard } from './WriteBoard';
import { forMentor, useMentorContext } from '../study/mentor';

const Markdown = lazy(() => import('./Markdown').then((m) => ({ default: m.Markdown })));
const Md = ({ text }: { text: string }) => <Suspense fallback={<p className="muted">Cargando…</p>}><Markdown text={text} /></Suspense>;

/** Si aún no se ha ejecutado 10-ejercicios.sql, la base de datos no conoce la tabla. */
function friendly(msg: string) {
  return /study_exercises|schema cache|does not exist/i.test(msg)
    ? 'Falta crear la tabla de ejercicios: ejecuta supabase/10-ejercicios.sql en el SQL Editor de Supabase.'
    : msg;
}

const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

/** Resumen corto: «7 bien · 3 mal · 2 sin hacer». */
function Score({ ok, fail, todo }: { ok: number; fail: number; todo: number }) {
  return (
    <span className="ex-score">
      <span className="ex-ok"><Icon name="check" size={13} /> {ok}</span>
      <span className="ex-fail"><Icon name="close" size={13} /> {fail}</span>
      {todo > 0 && <span className="muted">{todo} sin hacer</span>}
    </span>
  );
}

/**
 * Pestaña «Ejercicios» de un tema: hojas .md con preguntas numeradas.
 * Como un simulacro pero sin reloj ni panel de respuestas: solo marcas qué aciertas y qué fallas.
 */
export function ExercisesPanel({ topicId }: { topicId: string }) {
  const [sheets, setSheets] = useState<ExerciseSheet[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [writing, setWriting] = useState<{ id?: string; title: string; content: string } | null>(null);

  const reload = () => listExercises(topicId).then((s) => { setSheets(s.map((x) => ({ ...x, marks: x.marks ?? {}, attempts: x.attempts ?? [] }))); setError(null); }).catch((e) => { setSheets([]); setError(friendly(e.message)); });
  useEffect(() => { setOpenId(null); reload(); }, [topicId]);

  async function act(fn: () => Promise<unknown>, sound: () => void = sfx.drop) {
    try { await fn(); sound(); await reload(); } catch (err) { setError(friendly((err as Error).message)); sfx.error(); }
  }

  async function importFiles(files: File[]) {
    if (!sheets) return;
    let pos = nextPosition(sheets);
    await act(async () => {
      for (const f of files) {
        const raw = tidyText(await f.text());
        const title = titleFromMarkdown(f.name, raw);
        await createExercise({ topic_id: topicId, title, content: stripLeadingTitle(raw, title), position: pos++ });
      }
    }, sfx.confirm);
  }

  async function saveWritten() {
    if (!writing || !sheets) return;
    const title = writing.title.trim() || 'Ejercicios';
    const w = writing;
    setWriting(null);
    await act(async () => {
      if (w.id) await updateExercise(w.id, { title, content: w.content });
      else {
        const s = await createExercise({ topic_id: topicId, title, content: w.content, position: nextPosition(sheets) });
        setOpenId(s.id);
      }
    }, sfx.saved);
  }

  const open = sheets?.find((s) => s.id === openId);
  if (open) {
    return <ExerciseRun key={open.id} sheet={open} onBack={() => { setOpenId(null); sfx.page(); }}
      onChange={(p) => setSheets((ss) => ss?.map((s) => (s.id === open.id ? { ...s, ...p } : s)) ?? ss)}
      onError={(m) => setError(friendly(m))} error={error} />;
  }

  return (
    <div className="stack">
      {!sheets ? <p className="muted">Cargando ejercicios…</p> : (
        <ul className="pages">
          {sheets.length === 0 && !error && <li className="empty-state">Sin ejercicios todavía. Importa un .md con preguntas numeradas (1. 2. 3. o «## Ejercicio 1») y, si quieres, «## Soluciones» al final.</li>}
          {byPosition(sheets).map((s) => {
            const items = splitExercises(s.content).items;
            const t = tally(items, s.marks);
            const last = s.attempts[s.attempts.length - 1];
            return (
              <li key={s.id} className="page-row ex-row">
                <a href="#" onClick={(e) => { e.preventDefault(); setOpenId(s.id); sfx.page(); }}>
                  <span className="page-name"><Icon name="pen" size={16} /> {s.title}</span>
                  <span className="page-meta">
                    {t.ok || t.fail ? <Score {...t} /> : `${items.length} ${items.length === 1 ? 'pregunta' : 'preguntas'}`}
                    {last && <span className="muted"> · última vuelta {last.ok}/{last.total}</span>}
                  </span>
                </a>
                <Menu items={[
                  { icon: 'edit', label: 'Editar', onSelect: () => setWriting({ id: s.id, title: s.title, content: s.content }) },
                  { icon: 'up', label: 'Subir', onSelect: () => act(() => Promise.all(swapWithNeighbour(sheets, s.id, -1).map((m) => updateExercise(m.id, { position: m.position })))) },
                  { icon: 'down', label: 'Bajar', onSelect: () => act(() => Promise.all(swapWithNeighbour(sheets, s.id, 1).map((m) => updateExercise(m.id, { position: m.position })))) },
                  { icon: 'trash', label: 'Borrar', danger: true, onSelect: async () => {
                    if (await askConfirm({ title: `¿Borrar «${s.title}»?`, message: 'Se borran también tus aciertos y fallos.', confirmLabel: 'Borrar ejercicios', danger: true })) act(() => deleteExercise(s.id), sfx.remove);
                  } },
                ]} />
              </li>
            );
          })}
        </ul>
      )}
      <div className="row">
        <button className="primary" onClick={() => { setWriting({ title: '', content: '' }); sfx.open(); }}><Icon name="plus" /> Ejercicios nuevos</button>
        <button className="ghost" onClick={() => { setImporting(true); sfx.open(); }}><Icon name="download" /> Importar</button>
      </div>
      {importing && (
        <Modal title="Importar ejercicios" onClose={() => setImporting(false)}>
          <DropZone accept=".md,.markdown,.txt,text/markdown" multiple hint="uno o varios .md o .txt (cada archivo será una hoja de ejercicios)"
            onFiles={(files) => { setImporting(false); importFiles(files); }} />
        </Modal>
      )}
      {writing && (
        <Modal title={writing.id ? 'Editar ejercicios' : 'Ejercicios nuevos'} onClose={() => setWriting(null)}
          footer={<><button className="ghost" onClick={() => setWriting(null)}>Cancelar</button><button className="primary" onClick={saveWritten}>Guardar</button></>}>
          <div className="stack">
            <label className="field"><span>Título</span>
              <input value={writing.title} placeholder="Ejercicios · Derivadas" onChange={(e) => setWriting({ ...writing, title: e.target.value })} />
            </label>
            <label className="field"><span>Preguntas (Markdown)</span>
              <textarea className="ex-text" rows={12} value={writing.content} placeholder={'1. Deriva $x^3$\n2. Deriva $\\sin(2x)$\n\n## Soluciones\n1. $3x^2$\n2. $2\\cos(2x)$'}
                onChange={(e) => setWriting({ ...writing, content: e.target.value })} />
            </label>
          </div>
        </Modal>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** Una hoja de ejercicios abierta: preguntas con «Bien» / «Mal», resumen, vueltas y pizarra. */
function ExerciseRun({ sheet, onBack, onChange, onError, error }: {
  sheet: ExerciseSheet; onBack: () => void; onChange: (p: Partial<ExerciseSheet>) => void; onError: (m: string) => void; error: string | null;
}) {
  const { segments, items } = useMemo(() => splitExercises(sheet.content), [sheet.content]);
  const [onlyFails, setOnlyFails] = useState(false);
  const [board, setBoard] = useState(false);
  const t = tally(items, sheet.marks);
  useMentorContext(2, {
    label: sheet.title, thread: `tema:${sheet.topic_id}`, topicId: sheet.topic_id,
    text: () => `Hace la hoja de ejercicios «${sheet.title}». Marca lo que acierta y lo que falla.\n\n${items.map((i) => `${i.n}. [${sheet.marks[i.key] === 'ok' ? 'bien' : sheet.marks[i.key] === 'fail' ? 'mal' : 'sin hacer'}] ${forMentor(i.question, 1200)}${i.answer && sheet.marks[i.key] ? `\nSolución: ${forMentor(i.answer, 800)}` : ''}`).join('\n').slice(0, 18_000)}`,
    chips: t.fail ? ['Explícame lo que fallé', 'Dame una pista', 'Ponme uno parecido'] : ['Dame una pista', 'Ponme uno parecido'],
  });

  async function save(p: Partial<Pick<ExerciseSheet, 'marks' | 'attempts'>>) {
    onChange(p);
    try { await updateExercise(sheet.id, p); } catch (e) { onError((e as Error).message); sfx.error(); }
  }
  function mark(it: ExerciseItem, m: Mark) {
    const next = toggleMark(sheet.marks, it.key, m);
    if (next[it.key] === 'ok') sfx.check(); else if (next[it.key] === 'fail') sfx.error(); else sfx.undo();
    save({ marks: next });
  }
  async function newRound() {
    if (!(await askConfirm({ title: '¿Empezar otra vuelta?', message: `Esta vuelta (${t.ok} bien, ${t.fail} mal) se guarda en el historial y las marcas se quedan en blanco.`, confirmLabel: 'Otra vuelta' }))) return;
    save({ attempts: finishRound(items, sheet.marks, sheet.attempts), marks: {} });
    sfx.confirm();
  }

  const visible = (it: ExerciseItem) => !onlyFails || sheet.marks[it.key] === 'fail';
  return (
    <div className="ex-layout">
      <div className="stack ex-main">
        <div className="ex-head">
          <button type="button" className="back-btn ghost small" onClick={onBack}><Icon name="left" size={16} /> Ejercicios</button>
          <h3>{sheet.title}</h3>
        </div>
        <div className="ex-bar">
          <Score {...t} />
          <span className="ex-bar-actions">
            <Toggle checked={onlyFails} onChange={setOnlyFails}>Solo los fallados</Toggle>
            <button type="button" className={`ghost small${board ? ' on' : ''}`} aria-pressed={board} onClick={() => { setBoard((v) => !v); sfx.open(); }}><Icon name="pen" size={14} /> Pizarra</button>
            <button type="button" className="ghost small" disabled={!t.ok && !t.fail} onClick={newRound}><Icon name="undo" size={14} /> Otra vuelta</button>
          </span>
        </div>
        {items.length === 0 && <p className="muted">No encuentro preguntas numeradas en esta hoja. Escríbelas como «1. …» o con títulos «## Ejercicio 1». Edítala desde el menú ⋯.</p>}
        {onlyFails && !t.fail && items.length > 0 && <p className="muted">No hay ninguna fallada en esta vuelta.</p>}
        <div className="ex-list">
          {segments.map((s, i) => s.kind === 'md'
            ? (!onlyFails && <div key={i} className="ex-text-block"><Md text={s.text} /></div>)
            : visible(s.item) && <Question key={s.item.key} item={s.item} mark={sheet.marks[s.item.key]} onMark={(m) => mark(s.item, m)} />)}
        </div>
        {sheet.attempts.length > 0 && (
          <details className="ex-history">
            <summary className="muted small">Vueltas anteriores ({sheet.attempts.length})</summary>
            <ul>
              {[...sheet.attempts].reverse().map((a) => (
                <li key={a.at}><span className="muted">{dayLabel(a.at)}</span> <Score ok={a.ok} fail={a.fail} todo={a.total - a.ok - a.fail} /></li>
              ))}
            </ul>
          </details>
        )}
        {error && <p className="error">{error}</p>}
      </div>
      {board && <WriteBoard key={sheet.id} storageKey={`excelsior:pizarra:${sheet.id}`} title={sheet.title} onClose={() => setBoard(false)} />}
    </div>
  );
}

function Question({ item, mark, onMark }: { item: ExerciseItem; mark?: Mark; onMark: (m: Mark) => void }) {
  const [sol, setSol] = useState(false);
  return (
    <article className={`ex-q${mark ? ` is-${mark}` : ''}`} data-key={item.key}>
      <span className="ex-n">{item.n}</span>
      <div className="ex-body">
        <Md text={item.question} />
        {item.answer !== undefined && (
          sol ? <div className="ex-sol"><Md text={item.answer} /></div>
            : <button type="button" className="ghost small ex-sol-btn" onClick={() => { setSol(true); sfx.page(); }}><Icon name="eye" size={14} /> Ver solución</button>
        )}
      </div>
      <div className="ex-marks" role="group" aria-label={`Pregunta ${item.n}`}>
        <button type="button" className="ex-mark ok" aria-pressed={mark === 'ok'} onClick={() => onMark('ok')}><Icon name="check" size={16} /> Bien</button>
        <button type="button" className="ex-mark fail" aria-pressed={mark === 'fail'} onClick={() => onMark('fail')}><Icon name="close" size={16} /> Mal</button>
      </div>
    </article>
  );
}

