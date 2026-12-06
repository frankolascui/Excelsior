import { useContext, useEffect, useMemo, useState } from 'react';
import { parseLamina, parsePinCard, pinCards, sameAnswer, type Lamina as LaminaData } from '../study/lamina';
import { createCards, getPage, listCards } from '../study/api';
import { getUserId } from '../../cloud';
import { PageImagesCtx, useStudyImage } from './Figures';
import { Icon } from './Icon';
import { sfx } from '../sfx';

/** Un bloque ```lamina: imagen con chinchetas. Estudiar = ves los nombres; Practicar = te pregunta chincheta a chincheta. */
export function LaminaFigure({ code }: { code: string }) {
  const parsed = useMemo(() => { try { return { l: parseLamina(code) }; } catch (e) { return { error: (e as Error).message }; } }, [code]);
  if (!parsed.l) {
    return (
      <figure className="diagram diagram-error">
        <pre className="esquema"><code>{code}</code></pre>
        <figcaption className="muted small">Lámina con error. {parsed.error}</figcaption>
      </figure>
    );
  }
  return <LaminaView l={parsed.l} />;
}

function shuffled(n: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** En una tarjeta de repaso: la imagen de la hoja con UNA chincheta marcada. */
export function PinQuestion({ code }: { code: string }) {
  const spec = useMemo(() => parsePinCard(code), [code]);
  const me = getUserId();
  // La imagen vive en la carpeta del DUEÑO de la hoja (en una asignatura compartida no eres tú).
  const [owner, setOwner] = useState<string | null>(null);
  useEffect(() => {
    if (!spec) return;
    let alive = true;
    getPage(spec.pageId).then((p) => alive && setOwner(p.user_id ?? me)).catch(() => alive && setOwner(me));
    return () => { alive = false; };
  }, [spec?.pageId]);
  if (!spec || !me) return <p className="muted small">Tarjeta de lámina con datos incorrectos.</p>;
  if (!owner) return <span className="img-loading" />;
  return (
    <PageImagesCtx.Provider value={{ ownerId: owner, pageId: spec.pageId }}>
      <PinImage image={spec.image} pins={spec.pins} />
    </PageImagesCtx.Provider>
  );
}
function PinImage({ image, pins }: { image: string; pins: { n: number; x: number; y: number }[] }) {
  const { url, missing, name, onError } = useStudyImage(image);
  if (missing) return <span className="md-figure img-missing"><Icon name="alert" size={16} /> Falta la imagen «{name}».</span>;
  return (
    <div className="lamina-stage small">
      {url ? <img src={url} alt="Lámina con partes numeradas" onError={onError} /> : <span className="img-loading" />}
      {url && pins.map((p) => <span key={p.n} className="lamina-pin ask static" style={{ left: `${p.x}%`, top: `${p.y}%` }}>{p.n}</span>)}
    </div>
  );
}

function LaminaView({ l }: { l: LaminaData }) {
  const { url, missing, name, onError } = useStudyImage(l.image);
  const ctx = useContext(PageImagesCtx);
  const [made, setMade] = useState<string | null>(null);
  const mine = !!ctx && ctx.ownerId === getUserId();
  async function makeCards() {
    if (!ctx) return;
    setMade('Creando…');
    try {
      const page = await getPage(ctx.pageId);
      const old = await listCards(page.topic_id);
      const rows = pinCards(ctx.pageId, l.image, l.pins)
        .filter((c) => !old.some((o) => o.front.includes(c.spec)))
        .map((c) => ({ topic_id: page.topic_id, front: c.front, back: c.back }));
      if (rows.length) await createCards(rows);
      setMade(rows.length ? `${rows.length} ${rows.length === 1 ? 'tarjeta creada' : 'tarjetas creadas'} en este tema` : 'Ya tenías todas las tarjetas de esta lámina');
      sfx.saved();
    } catch (e) { setMade(`No se pudo: ${(e as Error).message}`); sfx.error(); }
  }
  const [mode, setMode] = useState<'ver' | 'practicar'>('ver');
  const [sel, setSel] = useState<number | null>(null);
  const [order, setOrder] = useState(() => shuffled(l.pins.length));
  const [pos, setPos] = useState(0);
  const [answer, setAnswer] = useState('');
  const [res, setRes] = useState<null | 'ok' | 'no'>(null);
  const [score, setScore] = useState(0);
  const done = mode === 'practicar' && pos >= order.length;
  const cur = mode === 'practicar' && !done ? l.pins[order[pos]] : null;

  const restart = () => { setOrder(shuffled(l.pins.length)); setPos(0); setScore(0); setAnswer(''); setRes(null); };
  const check = () => {
    if (!cur || res) return;
    const ok = sameAnswer(answer, cur.label);
    setRes(ok ? 'ok' : 'no');
    if (ok) { setScore((s) => s + 1); sfx.tick(); }
  };
  const next = () => { setPos((p) => p + 1); setAnswer(''); setRes(null); };

  if (missing) return <span className="md-figure img-missing"><Icon name="alert" size={16} /> Falta la imagen «{name}». Súbela con Importar (junto al .md) o pégala en el editor.</span>;
  const shownPins = mode === 'ver' ? l.pins : cur ? [cur] : [];
  const picked = mode === 'ver' && sel !== null ? l.pins.find((p) => p.n === sel) : null;
  return (
    <figure className="svg-figure lamina">
      <div className="figure-tools">
        {l.title && <strong className="lamina-title">{l.title}</strong>}
        {mine && <button type="button" className="ghost small" onClick={() => void makeCards()} title="Una tarjeta con todas las partes (si son más de 10, dos o más)"><Icon name="cards" size={14} /> Crear tarjetas</button>}
        <div className="segmented" role="radiogroup" aria-label="Modo de la lámina">
          <button type="button" role="radio" aria-checked={mode === 'ver'} onClick={() => { setMode('ver'); }}>Estudiar</button>
          <button type="button" role="radio" aria-checked={mode === 'practicar'} onClick={() => { setMode('practicar'); restart(); }}>Practicar</button>
        </div>
      </div>
      {made && <p className="muted small" aria-live="polite">{made}</p>}
      <div className={`lamina-body${mode === 'ver' ? ' with-list' : ''}`}>
      <div className="lamina-stage">
        {url ? <img src={url} alt={l.title ?? 'Lámina'} onError={onError} /> : <span className="img-loading" />}
        {url && shownPins.map((p) => (
          <button key={p.n} type="button" className={`lamina-pin${mode === 'practicar' ? ' ask' : ''}${sel === p.n ? ' on' : ''}`}
            style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-label={mode === 'ver' ? `${p.n}: ${p.label}` : 'Chincheta a adivinar'}
            onClick={() => { if (mode === 'ver') setSel(sel === p.n ? null : p.n); }}>
            {mode === 'ver' ? p.n : '?'}
          </button>
        ))}
      </div>
      {mode === 'ver' && (
        <div className="lamina-side">
          {picked && <p className="lamina-pick"><strong>{picked.n}. {picked.label}</strong>{picked.note ? ` — ${picked.note}` : ''}</p>}
          <ol className="lamina-list">
            {l.pins.map((p) => (
              <li key={p.n}><button type="button" className={sel === p.n ? 'on' : ''} onClick={() => setSel(sel === p.n ? null : p.n)}>
                <span className="lamina-n">{p.n}</span> {p.label}</button></li>
            ))}
          </ol>
        </div>
      )}
      </div>
      {mode === 'practicar' && (
        <div className="lamina-quiz">
          {done ? (
            <p>Has acertado <strong>{score} de {order.length}</strong>. <button type="button" className="ghost small" onClick={restart}><Icon name="undo" size={14} /> Otra vez</button></p>
          ) : (
            <>
              <p className="muted small">Chincheta {pos + 1} de {order.length}: ¿qué es?</p>
              <div className="lamina-answer">
                <input value={answer} placeholder="Escribe el nombre…" aria-label="Tu respuesta" disabled={!!res}
                  onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (res ? next() : check()); }} />
                {!res && <button type="button" className="ghost small" onClick={check}>Comprobar</button>}
                {!res && <button type="button" className="ghost small" onClick={() => setRes('no')}>No lo sé</button>}
                {res && <button type="button" className="ghost small" onClick={next}>Siguiente</button>}
              </div>
              {res && <p className={`lamina-res ${res}`}>{res === 'ok' ? 'Correcto: ' : 'Era: '}<strong>{cur!.label}</strong>{cur!.note ? ` — ${cur!.note}` : ''}</p>}
            </>
          )}
        </div>
      )}
    </figure>
  );
}
