import { useEffect, useState } from 'react';
import { createCards, createTopic, getPage, listPages, listTopics, type NewCard, type PageSummary } from '../study/api';
import { generateCards, toPlainText } from '../study/ai';
import type { ApkgResult } from '../study/apkg';
import { nextPosition } from '../study/logic';
import { parseCardLines } from '../study/srs';
import { sfx } from '../sfx';
import { friendly } from './CardsPanel';
import { DropZone, Modal, Toggle } from './Kit';

type Source =
  | { kind: 'texto'; cards: { front: string; back: string }[] }
  | { kind: 'anki'; name: string; data: ApkgResult };

/**
 * Ventana para traer muchas tarjetas de golpe. Una sola puerta para todo:
 * - un mazo de Anki (.apkg);
 * - un archivo .csv / .txt con «pregunta;respuesta» por línea (lo que da la skill);
 * - o ese mismo texto pegado.
 */
export function ImportCards({ subjectId, topicId, existing, onClose, onDone, onDrafts }: {
  subjectId: string; topicId: string; existing: { front: string; back: string }[];
  onClose: () => void; onDone: (topicsChanged: boolean) => void;
  /** El texto pegado o el .csv van a la bandeja de revisión, salvo que actives «aprobar sin revisar». */
  onDrafts: (cards: { front: string; back: string }[], source: string) => void;
}) {
  const [text, setText] = useState('');
  const [source, setSource] = useState<Source | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [perDeck, setPerDeck] = useState(false);
  const [keepProgress, setKeepProgress] = useState(true);
  const [fileName, setFileName] = useState<string | null>(null);
  // Opt-in y bien visible: por defecto todo lo pegado pasa por la bandeja (puede venir de una IA y tener errores).
  const [autoApprove, setAutoApprove] = useState(false);

  // Tarjetas con IA (Gemini): siempre van a la bandeja de revisión.
  const [pages, setPages] = useState<PageSummary[]>([]);
  const [pageId, setPageId] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  useEffect(() => { listPages(topicId).then(setPages).catch(() => setPages([])); }, [topicId]);
  async function runAi() {
    setError(null); setAiBusy(true);
    try {
      let src = text.trim();
      if (pageId) src = toPlainText((await getPage(pageId)).content);
      const cards = await generateCards(src, 12);
      onDrafts(cards, 'IA (Gemini)');
      sfx.reward();
    } catch (e) { setError(friendly((e as Error).message)); sfx.error(); }
    finally { setAiBusy(false); }
  }

  async function onFiles([file]: File[]) {
    setError(null);
    if (/\.(apkg|colpkg)$/i.test(file.name)) {
      setBusy('Leyendo el mazo…');
      try {
        const { loadApkg } = await import('../study/apkgImport'); // SQLite solo se descarga ahora
        const data = await loadApkg(file);
        if (!data.cards.length) throw new Error('El mazo no tiene tarjetas.');
        setSource({ kind: 'anki', name: file.name, data });
        setPerDeck(data.decks.length > 1);
        sfx.open();
      } catch (e) { setError(friendly((e as Error).message)); sfx.error(); }
      finally { setBusy(null); }
    } else {
      const cards = parseCardLines(await file.text());
      if (!cards.length) { setError('No he encontrado líneas con el formato pregunta;respuesta.'); sfx.error(); return; }
      setSource({ kind: 'texto', cards }); setFileName(file.name); sfx.open();
    }
  }

  // Lo pegado cuenta mientras no hayas elegido un archivo.
  const pasted = parseCardLines(text);
  const active: Source | null = source ?? (pasted.length ? { kind: 'texto', cards: pasted } : null);
  const total = !active ? 0 : active.kind === 'texto' ? active.cards.length : active.data.cards.filter((c) => !c.suspended).length;

  async function run() {
    if (!active) return;
    setError(null);
    if (active.kind === 'texto' && !autoApprove) {
      onDrafts(active.cards, fileName ?? 'pegado');
      sfx.reward();
      return;
    }
    try {
      const seen = new Set(existing.map((c) => `${c.front}\u0000${c.back}`));
      const rows: NewCard[] = [];
      if (active.kind === 'texto') {
        for (const c of active.cards) {
          const k = `${c.front}\u0000${c.back}`;
          if (!seen.has(k)) { seen.add(k); rows.push({ topic_id: topicId, ...c }); }
        }
      } else {
        // Un tema nuevo por mazo, o todo en este tema. Las suspendidas en Anki no se importan.
        const topicOf = new Map<string, string>();
        if (perDeck) {
          setBusy('Creando temas…');
          let pos = nextPosition(await listTopics(subjectId));
          for (const d of active.data.decks) {
            const t = await createTopic({ subject_id: subjectId, title: d.name.split('::').pop()!.slice(0, 120), position: pos++, exam_date: null });
            topicOf.set(d.id, t.id);
          }
        }
        for (const c of active.data.cards) {
          if (c.suspended) continue;
          const k = `${c.front}\u0000${c.back}`;
          if (!perDeck && seen.has(k)) continue;
          seen.add(k);
          rows.push({
            topic_id: perDeck ? topicOf.get(c.deckId)! : topicId,
            front: c.front.slice(0, 4000), back: c.back.slice(0, 8000), note_key: c.noteKey,
            ...(keepProgress && c.sched ? c.sched : {}),
          });
        }
      }
      setBusy(`Guardando 0 de ${rows.length}…`);
      await createCards(rows, (n) => setBusy(`Guardando ${n} de ${rows.length}…`));
      sfx.reward();
      onDone(active.kind === 'anki' && perDeck);
    } catch (e) {
      setError(friendly((e as Error).message)); setBusy(null); sfx.error();
    }
  }

  return (
    <Modal
      title="Importar tarjetas"
      onClose={onClose}
      footer={<>
        <button className="ghost" onClick={onClose}>Cancelar</button>
        <button className="primary" disabled={!total || !!busy} onClick={run}>{busy ?? (active?.kind === 'texto' && !autoApprove ? `Llevar ${total || ''} a la bandeja` : `Importar ${total || ''} tarjetas`)}</button>
      </>}
    >
      {!source && (
        <>
          <DropZone accept=".apkg,.colpkg,.csv,.txt,.tsv" hint="Anki (.apkg), .csv o .txt" onFiles={onFiles} />
          <div className="or"><span>o pega el texto</span></div>
          <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={'Una tarjeta por línea: pregunta;respuesta\n¿Qué es la mitosis?;División celular en 2 células iguales'} />
        </>
      )}

      {!source && (
        <div className="import-review">
          <strong>Crear con IA (Gemini)</strong>
          <p className="muted small">Elige una hoja de este tema, o pega apuntes arriba. Las tarjetas van a la bandeja para que las revises. Aviso: se envía el texto a Google; en el plan gratuito Google puede usarlo para mejorar sus productos. No envíes datos personales.</p>
          <select value={pageId} onChange={(e) => setPageId(e.target.value)} aria-label="Hoja de apuntes">
            <option value="">Usar el texto pegado</option>
            {pages.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
          <button type="button" className="secondary" disabled={aiBusy || (!pageId && text.trim().length < 40)} onClick={runAi}>
            {aiBusy ? 'Creando…' : 'Crear tarjetas con IA'}
          </button>
        </div>
      )}

      {source?.kind === 'texto' && <p className="import-summary"><strong>{source.cards.length}</strong> tarjetas listas.</p>}
      {active?.kind === 'texto' && (
        <div className="import-review">
          <p className="muted small">{autoApprove
            ? 'Aprobar sin revisar: entran directas al repaso, sin pasar por la bandeja.'
            : 'Irán a la bandeja de revisión del tema: no entran al repaso hasta que las apruebes. Te avisa de duplicadas, parecidas y respuestas largas.'}</p>
          <Toggle checked={autoApprove} onChange={setAutoApprove}>Aprobar sin revisar</Toggle>
        </div>
      )}

      {source?.kind === 'anki' && (
        <div className="import-summary">
          <p><strong>{source.name}</strong> · {total} tarjetas</p>
          <ul className="apkg-decks">
            {source.data.decks.map((d) => <li key={d.id}><span>{d.name.split('::').join(' › ')}</span><span className="muted">{d.count}</span></li>)}
          </ul>
          {source.data.decks.length > 1 && <Toggle checked={perDeck} onChange={setPerDeck}>Un tema nuevo por cada mazo</Toggle>}
          <Toggle checked={keepProgress} onChange={setKeepProgress}>Conservar el progreso de Anki</Toggle>
          <p className="muted small">Las imágenes y los sonidos aún no se importan.</p>
        </div>
      )}

      {source && !busy && <button className="link" onClick={() => { setSource(null); sfx.tick(); }}>Elegir otro archivo</button>}
      {busy && !source && <p className="muted small">{busy}</p>}
      {error && <p className="error">{error}</p>}
    </Modal>
  );
}
