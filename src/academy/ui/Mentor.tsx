// El Mentor IA: un panel al lado de lo que estudias (en el móvil, a pantalla completa). Función Pro.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBackClose } from '../../back';
import { addDrafts } from '../study/drafts';
import { routeToHash } from '../study/logic';
import {
  activeContext, closeMentor, knownStatus, mentorStatus, newChat, openMentor, parseReply, sendChat, setTyped, stopChat, takeAsk, unlockPro, useChat, useMentorStore,
  type MentorContext, type ProStatus,
} from '../study/mentor';
import { sfx } from '../sfx';
import { Icon } from './Icon';

const Markdown = lazy(() => import('./Markdown').then((m) => ({ default: m.Markdown })));

/** Botón que abre el mentor. Va en la barra de Academy y en las pantallas de estudio (hoja, repaso, simulacro). */
export function MentorButton({ small }: { small?: boolean }) {
  const { open } = useMentorStore();
  return (
    <button type="button" className={`mentor-btn${small ? ' small' : ''}`} aria-expanded={open} data-testid="mentor-open"
      onClick={() => { if (open) closeMentor(); else openMentor(); sfx.open(); }}>
      <Icon name="sparkles" size={16} /> Mentor <span className="pro-tag">Pro</span>
    </button>
  );
}

export function Mentor() {
  const store = useMentorStore();
  const ctx = activeContext(store);
  const open = store.open && !!ctx;
  // Al ir a otra pantalla el contexto se queda vacío un instante: el panel no se cierra por eso.
  const last = useRef<MentorContext | null>(null);
  if (ctx) last.current = ctx;
  useEffect(() => {
    document.documentElement.classList.toggle('mentor-open', store.open);
    return () => document.documentElement.classList.remove('mentor-open');
  }, [store.open]);
  useEffect(() => closeMentor, []); // al salir de Academy se cierra
  if (!store.open || !(open || last.current)) return null;
  return createPortal(<Panel ctx={ctx ?? last.current!} />, document.body);
}

const wide = () => matchMedia('(min-width: 1280px)').matches;

function Panel({ ctx }: { ctx: MentorContext }) {
  // En el móvil tapa la pantalla: «atrás» lo cierra. En el ordenador va al lado y puedes seguir navegando.
  const [cover] = useState(() => !wide());
  useBackClose(cover, closeMentor);
  const box = useRef<HTMLElement>(null);
  // El foco entra al abrir y vuelve al botón al cerrar. Si tapa la pantalla, lo de detrás no se puede tocar.
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    const root = document.getElementById('root');
    box.current?.focus();
    if (cover && root) root.inert = true;
    return () => { if (root) root.inert = false; if (from?.isConnected) from.focus({ preventScroll: true }); };
  }, [cover]);
  const [pro, setPro] = useState<ProStatus | null>(knownStatus);
  const [problem, setProblem] = useState<string | null>(null);
  const check = useCallback(() => {
    setProblem(null);
    mentorStatus().then(setPro, (e: Error) => setProblem(e.message));
  }, []);
  useEffect(() => { if (!knownStatus()?.ready) check(); }, [check]);

  return (
    <div className="acad acad-pop mentor-host">
      {cover && <div className="mentor-scrim" aria-hidden="true" onClick={closeMentor} />}
      <aside ref={box} tabIndex={-1} className="mentor" role="dialog" aria-modal={cover || undefined} aria-label="Mentor IA" data-testid="mentor"
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); closeMentor(); } }}>
        {problem ? (
          <>
            <Head label={ctx.label} />
            <div className="mentor-lock">
              <p>{problem}</p>
              <button type="button" className="secondary" onClick={check}><Icon name="undo" size={16} /> Probar otra vez</button>
            </div>
          </>
        ) : !pro ? (
          <><Head label={ctx.label} /><p className="muted mentor-wait">Abriendo el mentor…</p></>
        ) : !pro.pro ? (
          <><Head label={ctx.label} /><Locked onOpen={setPro} /></>
        ) : (
          <Chat ctx={ctx} cover={cover} ready={pro.ready} onLocked={() => setPro({ ...pro, pro: false })} />
        )}
      </aside>
    </div>
  );
}

function Head({ label, onNew }: { label: string; onNew?: () => void }) {
  return (
    <header className="mentor-head">
      <div>
        <h2><Icon name="sparkles" size={18} /> Mentor <span className="pro-tag">Pro</span></h2>
        <p className="muted small">Ve: {label}</p>
      </div>
      {onNew && <button type="button" className="icon-btn" aria-label="Conversación nueva" title="Conversación nueva" onClick={onNew}><Icon name="edit" /></button>}
      <button type="button" className="icon-btn" aria-label="Cerrar el mentor" title="Cerrar" onClick={() => { closeMentor(); sfx.page(); }}><Icon name="close" /></button>
    </header>
  );
}

function Locked({ onOpen }: { onOpen: (s: ProStatus) => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true); setError(null);
    try { onOpen(await unlockPro(password)); sfx.reward(); } catch (err) { setError((err as Error).message); sfx.error(); setBusy(false); }
  }
  return (
    <form className="mentor-lock" onSubmit={unlock} data-testid="mentor-locked">
      <h3>Un tutor que ve lo que estudias</h3>
      <ul>
        <li>Te explica tus apuntes y te pregunta.</li>
        <li>Da pistas antes que soluciones.</li>
        <li>Crea tarjetas y corrige tus simulacros.</li>
      </ul>
      <p className="muted small">Es una función Pro. Por ahora se abre con una contraseña.</p>
      <label className="field"><span>Contraseña Pro</span>
        <input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <button className="primary" disabled={!password || busy}>{busy ? 'Comprobando…' : 'Abrir el mentor'}</button>
      {error && <p className="error" role="alert">{error}</p>}
      <Notice />
    </form>
  );
}

const Notice = () => (
  <p className="muted small mentor-note">Es una IA y puede equivocarse: contrasta lo importante. Lo que preguntas y lo que tienes abierto se envía al servicio de IA. No escribas datos personales. Si eres menor, pide permiso a tus padres.</p>
);

function Chat({ ctx, ready, cover, onLocked }: { ctx: MentorContext; ready: boolean; cover: boolean; onLocked: () => void }) {
  const store = useMentorStore();
  const { turns, live, error, typed, left } = useChat(ctx.thread);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!cover) input.current?.focus(); }, [cover]); // en el móvil abriría el teclado
  // Baja solo si ya estabas abajo: si subes a leer, no te mueve.
  const stick = useRef(true);
  useEffect(() => { stick.current = true; }, [ctx.thread]);
  useEffect(() => { const el = list.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [turns, live, error]);

  const send = async (text: string, mine = false) => {
    if (!text.trim() || live !== null) return;
    stick.current = true;
    if (mine) setTyped('');
    if (await sendChat(ctx, text, onLocked) === 'error') sfx.error();
  };

  // Pregunta pedida desde un botón de la pantalla («Crea tarjetas de mis fallos»). Si está respondiendo, espera su turno.
  useEffect(() => { if (store.ask && ready && !ctx.blocked && live === null) { const a = takeAsk(); if (a) void send(a); } }, [store.ask, live === null, ctx]); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = live !== null;
  const off = !!ctx.blocked || !ready;
  return (
    <>
      <Head label={ctx.label} onNew={turns.length && !busy ? () => { newChat(ctx.thread); sfx.page(); } : undefined} />
      <div className="mentor-list" ref={list} aria-live="polite" aria-busy={busy}
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {ctx.blocked ? <p className="empty-state">{ctx.blocked}</p>
          : !ready ? <p className="empty-state">Pro está abierto, pero falta la clave de la IA en Supabase.</p>
          : !turns.length && !busy ? <><p className="muted">Pregunta lo que quieras de lo que tienes abierto, o empieza por aquí:</p><Notice /></> : null}
        {turns.map((t, i) => t.role === 'user'
          ? <p key={i} className="mentor-me">{t.content}</p>
          : <Answer key={i} raw={t.content} ctx={ctx} />)}
        {busy && (live ? <Answer raw={live} ctx={ctx} live /> : <p className="muted mentor-wait">Pensando…</p>)}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      {!off && !busy && (
        <div className="mentor-chips">
          {ctx.chips.map((c) => <button key={c} type="button" className="chip" onClick={() => { sfx.tick(); void send(c); }}>{c}</button>)}
        </div>
      )}
      <form className="mentor-form" onSubmit={(e) => { e.preventDefault(); void send(typed, true); }}>
        <textarea ref={input} rows={2} value={typed} disabled={off} aria-label="Tu pregunta al mentor" placeholder={off ? 'Ahora no disponible' : 'Pregunta al mentor…'} maxLength={4000}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(typed, true); } }} />
        {/* Con `key` son dos botones distintos: si no, al pulsar «Parar» se convierte en «Enviar» a mitad del clic y pregunta otra vez. */}
        {busy
          ? <button key="parar" type="button" className="secondary" onClick={() => stopChat(ctx.thread)}><Icon name="close" size={16} /> Parar</button>
          : <button key="enviar" className="primary" disabled={off || !typed.trim()} aria-label="Enviar"><Icon name="up" /></button>}
      </form>
      {left !== null && left <= 10 && <p className="muted small mentor-left">{left === 0 ? 'Era tu última pregunta de hoy.' : `Te quedan ${left} preguntas hoy.`}</p>}
    </>
  );
}

function Answer({ raw, ctx, live }: { raw: string; ctx: MentorContext; live?: boolean }) {
  const r = parseReply(raw);
  return (
    <div className="mentor-it">
      {r.text && <Suspense fallback={<p>{r.text}</p>}><Markdown safe text={r.text} /></Suspense>}
      {r.cards.length > 0 && <Cards cards={r.cards} ctx={ctx} live={live} />}
      {r.writingCards && <p className="muted small">Escribiendo tarjetas…</p>}
    </div>
  );
}

function Cards({ cards, ctx, live }: { cards: { front: string; back: string }[]; ctx: MentorContext; live?: boolean }) {
  const [saved, setSaved] = useState(false);
  const [picked, setPicked] = useState<string>();
  const { subjectId, topics } = ctx;
  const topicId = ctx.topicId ?? picked;
  const save = (to: string) => {
    setPicked(to);
    addDrafts(to, cards, 'Mentor IA');
    setSaved(true);
    sfx.saved();
  };
  return (
    <div className="mentor-cards">
      <ul>
        {cards.map((c, i) => <li key={i}><Suspense fallback={c.front}><Markdown safe text={c.front} /><div className="muted"><Markdown safe text={c.back} /></div></Suspense></li>)}
      </ul>
      {!live && (saved
        ? <p className="small"><Icon name="check" size={14} /> En la bandeja, sin entrar aún en tus repasos. {subjectId && <a className="link" href={routeToHash({ view: 'asignatura', subjectId, topicId, step: 'recordar' })} onClick={() => { if (!wide()) closeMentor(); }}>Revísalas</a>}</p>
        : ctx.shared ? <p className="muted small">Esta asignatura es de otra persona. Cópiala a las tuyas para guardar tarjetas.</p>
          : ctx.topicId
            ? <button type="button" className="secondary small" onClick={() => save(ctx.topicId!)}><Icon name="cards" size={16} /> Llevar {cards.length} a la bandeja</button>
            : topics?.length
              ? <div className="mentor-chips" role="group" aria-label="Tema donde guardarlas"><span className="muted small">¿A qué tema las llevo?</span>
                {topics.map((t) => <button key={t.id} type="button" className="chip" onClick={() => save(t.id)}>{t.title}</button>)}</div>
              : <p className="muted small">Abre un tema y pídelas allí para poder guardarlas.</p>)}
    </div>
  );
}
