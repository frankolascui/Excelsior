// El Mentor IA en el navegador: qué está viendo el estudiante, la conversación y la llamada a la función `mentor`.
// La clave de la IA y la contraseña Pro viven en Supabase (supabase/functions/mentor). Aquí no hay ningún secreto.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { getUserId } from '../../cloud';
import { sb } from '../cloud';

export interface MentorContext {
  /** Lo que se lee arriba del mentor: «Derivadas», «Tarjeta»… */
  label: string;
  /** Conversación propia de este sitio (un tema, una asignatura…). */
  thread: string;
  /** Tema donde se guardan las tarjetas que cree. */
  topicId?: string;
  subjectId?: string;
  /** Temas entre los que elegir si no hay uno claro (un simulacro de varios temas). */
  topics?: { id: string; title: string }[];
  /** Asignatura de otra persona: aquí no hay bandeja donde guardar tarjetas. */
  shared?: boolean;
  /** Lo que se le manda para que sepa de qué hablas. Se calcula al preguntar. */
  text: () => string | Promise<string>;
  /** Preguntas listas. */
  chips: string[];
  /** Si está, el mentor no contesta aquí (p. ej. en mitad de un simulacro). */
  blocked?: string;
}
export interface Turn { role: 'user' | 'assistant'; content: string }

// ---------- Estado compartido (un mentor para todo Academy) ----------
interface Store { open: boolean; ctx: (MentorContext | null)[]; ask: string | null }
let store: Store = { open: false, ctx: [null, null, null], ask: null };
const subs = new Set<() => void>();
const set = (p: Partial<Store>) => { store = { ...store, ...p }; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useMentorStore = () => useSyncExternalStore(subscribe, () => store);
export const openMentor = (ask: string | null = null) => set({ open: true, ask });
export const closeMentor = () => set({ open: false, ask: null });
export const takeAsk = () => { const a = store.ask; if (a) set({ ask: null }); return a; };
export const activeContext = (s: Store): MentorContext | null => s.ctx[2] ?? s.ctx[1] ?? s.ctx[0];

/** Dice al mentor qué hay en pantalla. Nivel 0 = Academy, 1 = tema, 2 = lo abierto dentro (hoja, tarjeta, simulacro…). */
export function useMentorContext(level: 0 | 1 | 2, ctx: MentorContext | null) {
  const latest = useRef(ctx);
  latest.current = ctx;
  const key = ctx ? JSON.stringify([ctx.label, ctx.thread, ctx.topicId, ctx.subjectId, ctx.chips, ctx.blocked, ctx.topics, ctx.shared]) : '';
  useEffect(() => {
    if (!latest.current) return;
    // El texto se lee siempre de lo último pintado, sin volver a registrar el contexto en cada cambio.
    const mine: MentorContext = { ...latest.current, text: () => latest.current?.text() ?? '' };
    set({ ctx: store.ctx.map((c, i) => (i === level ? mine : c)) });
    return () => { if (store.ctx[level] === mine) set({ ctx: store.ctx.map((c, i) => (i === level ? null : c)) }); };
  }, [level, key]);
}

// ---------- Texto que va y viene ----------
/** Quita de los apuntes lo que la IA no puede leer (dibujos, imágenes) y lo recorta. */
export function forMentor(md: string, max = 14_000): string {
  const t = md
    .replace(/```(svg|geometria|pizarra|mermaid)[\s\S]*?(```|$)/g, '[dibujo]')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => (alt ? `[imagen: ${alt}]` : '[imagen]'))
    .replace(/<[a-z/!][^>]*>/gi, ' ')
    .replace(/\n{3,}/g, '\n\n').trim();
  return t.length > max ? `${t.slice(0, max)}\n[…recortado]` : t;
}

export interface Reply { text: string; cards: { front: string; back: string }[]; writingCards: boolean }
/** Separa las tarjetas (bloque ```tarjetas) del resto. Las imágenes y los enlaces los quita `<Markdown safe>` al pintar. */
export function parseReply(raw: string): Reply {
  const cards: Reply['cards'] = [];
  let writingCards = false;
  const text = raw.replace(/```tarjetas[^\n]*\n?([\s\S]*?)(```|$)/g, (_m, body: string, end: string) => {
    if (!end) writingCards = true;
    const lines = body.split('\n');
    if (!end) lines.pop(); // la última línea aún se está escribiendo
    for (const l of lines) {
      const i = l.indexOf(';');
      if (i < 1) continue;
      const front = l.slice(0, i).replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').trim();
      const back = l.slice(i + 1).trim();
      if (front && back) cards.push({ front, back });
    }
    return '';
  });
  return { text: text.trim(), cards, writingCards };
}

// ---------- Conversaciones (en este navegador) ----------
const KEEP_TURNS = 20;
const KEEP_THREADS = 15;
const KEY = () => `excelsior:mentor:${getUserId() ?? 'anon'}`;
type Saved = Record<string, { at: number; turns: Turn[] }>;
const readAll = (): Saved => { try { return (JSON.parse(localStorage.getItem(KEY()) ?? 'null') as Saved | null) ?? {}; } catch { return {}; } };
export const loadThread = (thread: string): Turn[] => readAll()[thread]?.turns ?? [];
export function saveThread(thread: string, turns: readonly Turn[], now = Date.now()) {
  const all = readAll();
  if (turns.length) all[thread] = { at: now, turns: turns.slice(-KEEP_TURNS) }; else delete all[thread];
  const kept = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, KEEP_THREADS);
  try { localStorage.setItem(KEY(), JSON.stringify(Object.fromEntries(kept))); } catch { /* sin espacio: vive mientras la página esté abierta */ }
}

/** Al borrar la cuenta: conversaciones y borradores de tarjetas de este navegador. */
export function clearMentor() {
  stopAll();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('excelsior:mentor:') || k.startsWith('excelsior:acad-drafts:')) localStorage.removeItem(k);
  } catch { /* sin almacenamiento */ }
}

// ---------- Llamadas ----------
export class MentorError extends Error {
  /** `locked`: no tienes Pro. `missing`: la función aún no está en Supabase. */
  kind: 'locked' | 'missing' | 'other';
  constructor(msg: string, kind: 'locked' | 'missing' | 'other' = 'other') { super(msg); this.kind = kind; }
}
const MISSING = 'El mentor aún no está activado: falta crear la función «mentor» en Supabase.';

async function call(body: unknown, signal?: AbortSignal): Promise<unknown> {
  const { data, error } = await sb().functions.invoke('mentor', { body: body as Record<string, unknown>, signal });
  if (!error) return data;
  if (signal?.aborted) throw new DOMException('Parado', 'AbortError');
  const res = (error as { context?: unknown }).context;
  if (!(res instanceof Response)) {
    // Sin respuesta: sin internet, o la función no existe (el navegador bloquea su aviso).
    throw navigator.onLine ? new MentorError(MISSING, 'missing') : new MentorError('Sin conexión: el mentor necesita internet.');
  }
  const j = (await res.json().catch(() => null)) as { error?: string; message?: string; locked?: boolean } | null;
  if (res.status === 404) throw new MentorError(MISSING, 'missing');
  throw new MentorError(j?.error ?? j?.message ?? `El mentor no responde (${res.status}).`, j?.locked ? 'locked' : 'other');
}

export interface ProStatus { pro: boolean; ready: boolean }
let status: { user: string | null; value: ProStatus } | null = null;
export const knownStatus = (): ProStatus | null => (status && status.user === getUserId() ? status.value : null);
const keep = (v: unknown): ProStatus => { const s = v as ProStatus; const value = { pro: !!s?.pro, ready: !!s?.ready }; status = { user: getUserId(), value }; return value; };
export const mentorStatus = async () => keep(await call({ action: 'status' }));
export const unlockPro = async (password: string) => keep(await call({ action: 'unlock', password }));

export interface AskResult { text: string; left: number | null; cut: boolean }
/** Pregunta y va recibiendo la respuesta a trozos. */
export async function askMentor(o: { mode?: 'chat' | 'corregir'; context: string; messages?: Turn[]; signal?: AbortSignal; onText?: (all: string) => void }): Promise<AskResult> {
  const res = await call({ action: 'ask', mode: o.mode ?? 'chat', context: o.context, messages: o.messages ?? [] }, o.signal).catch((e) => {
    if (e instanceof MentorError && e.kind === 'locked') status = null;
    throw e;
  });
  if (!(res instanceof Response) || !res.body) throw new MentorError('El mentor ha respondido algo raro. Inténtalo otra vez.');
  const left = res.headers.get('x-mentor-left');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', text = '', done = false, cut = false;
  const line = (l: string) => {
    if (!l.startsWith('data:')) return;
    const ev = JSON.parse(l.slice(5)) as { t?: string; done?: boolean; stop?: string; error?: string };
    if (ev.error) throw new MentorError(ev.error);
    if (ev.t) { text += ev.t; o.onText?.(text); }
    if (ev.done) { done = true; cut = !!ev.stop; }
  };
  for (;;) {
    const r = await reader.read();
    buf += dec.decode(r.value, { stream: !r.done });
    const parts = buf.split('\n');
    buf = r.done ? '' : parts.pop() ?? '';
    parts.forEach(line);
    if (r.done) break;
  }
  if (!text) throw new MentorError('El mentor no respondió. Inténtalo otra vez.');
  return { text, left: left === null ? null : Number(left), cut: cut || !done };
}

// ---------- La conversación en marcha ----------
// Vive aquí y no en el panel: cambiar de pantalla o cerrar el mentor no corta la respuesta ni borra la pregunta.
export interface ChatState { turns: Turn[]; /** La respuesta mientras llega. */ live: string | null; error: string | null }
const chats = new Map<string, ChatState>();
const running = new Map<string, AbortController>();
let typed = ''; // lo que estás escribiendo: uno para todo el mentor
let left: number | null = null;
let tick = 0;
const chatSubs = new Set<() => void>();
const bump = () => { tick++; chatSubs.forEach((f) => f()); };
const id = (thread: string) => `${getUserId() ?? 'anon'}|${thread}`;
const chatOf = (thread: string): ChatState => {
  const k = id(thread);
  let c = chats.get(k);
  if (!c) { c = { turns: loadThread(thread), live: null, error: null }; chats.set(k, c); }
  return c;
};
export function useChat(thread: string) {
  useSyncExternalStore((f) => { chatSubs.add(f); return () => { chatSubs.delete(f); }; }, () => tick);
  return { ...chatOf(thread), typed, left };
}
export const setTyped = (t: string) => { typed = t; bump(); };
export const stopChat = (thread: string) => running.get(id(thread))?.abort();
function stopAll() { running.forEach((c) => c.abort()); chats.clear(); typed = ''; left = null; bump(); }
export function newChat(thread: string) { stopChat(thread); saveThread(thread, []); chats.set(id(thread), { turns: [], live: null, error: null }); bump(); }

/** Pregunta en la conversación de `ctx`. Si se corta sin respuesta, lo escrito vuelve al cuadro. */
export async function sendChat(ctx: Pick<MentorContext, 'thread' | 'text'>, text: string, onLocked: () => void): Promise<'ok' | 'error' | 'parado'> {
  const q = text.trim();
  const k = id(ctx.thread);
  if (!q || running.has(k)) return 'parado';
  const before = chatOf(ctx.thread).turns;
  const mine: Turn[] = [...before, { role: 'user', content: q }];
  const ctl = new AbortController();
  running.set(k, ctl);
  // Si entre medias cambias de cuenta o empiezas otra conversación, esta ya no escribe nada.
  const put = (p: Partial<ChatState>) => { const c = chats.get(k); if (c && running.get(k) === ctl) { chats.set(k, { ...c, ...p }); bump(); } };
  put({ turns: mine, live: '', error: null });
  let got = '';
  const finish = (extra: string) => {
    const turns: Turn[] = [...mine, { role: 'assistant', content: got + extra }];
    if (chats.has(k) && running.get(k) === ctl && id(ctx.thread) === k) saveThread(ctx.thread, turns);
    put({ turns });
  };
  try {
    const context = await ctx.text();
    const r = await askMentor({ context, messages: mine.slice(-10), signal: ctl.signal, onText: (t) => { got = t; put({ live: t }); } });
    got = r.text;
    finish(r.cut ? '\n\n_(Respuesta cortada. Escribe «sigue» para continuar.)_' : '');
    left = r.left;
    return 'ok';
  } catch (e) {
    const err = e as Error;
    if (got) finish('\n\n_(Respuesta sin terminar.)_');
    else { put({ turns: before }); if (!typed) typed = q; }
    if (ctl.signal.aborted) return 'parado';
    if (err instanceof MentorError && err.kind === 'locked') onLocked(); else put({ error: err.message });
    return 'error';
  } finally {
    put({ live: null });
    if (running.get(k) === ctl) running.delete(k);
    bump();
  }
}
