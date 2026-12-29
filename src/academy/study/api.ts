// Todo lo que el archivador lee y escribe en Supabase.
// No hace falta enviar user_id: la base de datos lo pone sola (default auth.uid())
// y las reglas por fila impiden tocar filas de otro alumno.
import { sb } from '../cloud';
import { getUserId } from '../../cloud';

/**
 * Con los grupos de estudio, las reglas por fila también dejan ver asignaturas compartidas por otros.
 * Las consultas de «lo mío» (estantería, repaso, estadísticas, pausa) se quedan solo con tus filas.
 */
const me = () => getUserId() ?? '00000000-0000-0000-0000-000000000000';
import { inCardOrder } from './order';
import type { CardRow, Exam, ExamDate, ExerciseSheet, Material, Page, Subject, Topic } from './types';

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

/** Aviso de «tus datos de estudio han cambiado aquí»: Hoy, los temas y su siguiente paso se rehacen sin recargar. */
export const STUDY_CHANGED = 'academy:changed';
function touched<T>(x: T): T {
  try { window.dispatchEvent(new Event(STUDY_CHANGED)); } catch { /* sin ventana (tests) */ }
  return x;
}

/**
 * Supabase devuelve como mucho 1000 filas por consulta (ajuste «Max rows» del proyecto).
 * Para listas largas (historial, todas las tarjetas) se piden de 1000 en 1000 con range().
 * La consulta debe tener un orden fijo para que las páginas no se solapen.
 */
async function paged(make: () => { range: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }> }, max = 100_000) {
  const out: unknown[] = [];
  for (let from = 0; from < max; from += 1000) {
    const res = await make().range(from, from + 999);
    if (res.error) return { data: null, error: res.error };
    const rows = (res.data ?? []) as unknown[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return { data: out, error: null };
}

// ---------- Asignaturas ----------
const SUBJECT_COLS = 'id, name, color, position, level';
export async function listSubjects(): Promise<Subject[]> {
  const res = await sb().from('study_subjects').select(SUBJECT_COLS).eq('user_id', me()).order('position');
  // Si aún no se ha ejecutado 03-niveles.sql, la columna «level» no existe: seguimos con el nivel por defecto.
  if (res.error && /level/.test(res.error.message)) {
    const old = check(await sb().from('study_subjects').select('id, name, color, position').eq('user_id', me()).order('position')) as Omit<Subject, 'level'>[];
    return old.map((x) => ({ ...x, level: 'equilibrado' as const }));
  }
  return check(res);
}
/** Una asignatura (tuya o compartida contigo), con su dueño. null si no la puedes ver. */
export async function getSubject(id: string): Promise<(Subject & { user_id: string }) | null> {
  let res = await sb().from('study_subjects').select(`${SUBJECT_COLS}, user_id`).eq('id', id).maybeSingle();
  if (res.error && /level/.test(res.error.message)) {
    res = await sb().from('study_subjects').select('id, name, color, position, user_id').eq('id', id).maybeSingle() as typeof res;
    const row = check(res) as (Subject & { user_id: string }) | null;
    return row ? { ...row, level: 'equilibrado' } : null;
  }
  return check(res) as (Subject & { user_id: string }) | null;
}
export async function createSubject(s: Omit<Subject, 'id' | 'level'>): Promise<Subject> {
  return touched(check(await sb().from('study_subjects').insert(s).select(SUBJECT_COLS).single()));
}
export async function updateSubject(id: string, patch: Partial<Omit<Subject, 'id'>>) {
  check(await sb().from('study_subjects').update(patch).eq('id', id));
  touched(null);
}
export async function deleteSubject(id: string) {
  check(await sb().from('study_subjects').delete().eq('id', id));
  touched(null);
}

// ---------- Temas (separadores) ----------
const TOPIC_COLS = 'id, subject_id, title, position, exam_date';
export async function listTopics(subjectId: string): Promise<Topic[]> {
  return check(await sb().from('study_topics').select(TOPIC_COLS).eq('subject_id', subjectId).order('position'));
}
export async function createTopic(t: Omit<Topic, 'id'>): Promise<Topic> {
  return touched(check(await sb().from('study_topics').insert(t).select(TOPIC_COLS).single()));
}
export async function updateTopic(id: string, patch: Partial<Omit<Topic, 'id' | 'subject_id'>>) {
  check(await sb().from('study_topics').update(patch).eq('id', id));
  touched(null);
}
export async function deleteTopic(id: string) {
  // Antes, las imágenes de sus hojas (si no se borrasen, se quedarían ocupando espacio).
  try { for (const p of await listPages(id)) await deletePageImages(p.id); } catch { /* sin imágenes o sin permiso */ }
  check(await sb().from('study_topics').delete().eq('id', id));
  touched(null);
}

// ---------- Hojas ----------
// En la lista no se descarga el contenido (puede ser largo); solo al abrir la hoja.
export type PageSummary = Omit<Page, 'content'>;
export async function listPages(topicId: string): Promise<PageSummary[]> {
  return check(await sb().from('study_pages').select('id, topic_id, title, position, updated_at').eq('topic_id', topicId).order('position'));
}
const PAGE_COLS = 'id, user_id, topic_id, title, content, position, updated_at';
/** La columna prev_content solo existe tras ejecutar 08-hojas-version.sql; si falta, se recuerda y no se vuelve a pedir. */
let noPrevColumn = false;
const missingPrev = (e: { message: string } | null) => !!e && /prev_content/.test(e.message);

export async function getPage(id: string): Promise<Page> {
  if (!noPrevColumn) {
    const res = await sb().from('study_pages').select(`${PAGE_COLS}, prev_content`).eq('id', id).single();
    if (!missingPrev(res.error)) return check(res) as Page;
    noPrevColumn = true;
  }
  return check(await sb().from('study_pages').select(PAGE_COLS).eq('id', id).single());
}

/**
 * Actualiza una hoja con un archivo importado y guarda lo que había en prev_content, para poder deshacer.
 * Devuelve false si la base de datos aún no tiene esa columna (se actualiza igual, pero sin deshacer).
 */
export async function replacePageContent(id: string, patch: { title?: string; content: string }, previous: string): Promise<boolean> {
  if (!noPrevColumn) {
    const res = await sb().from('study_pages').update({ ...patch, prev_content: previous }).eq('id', id);
    if (!missingPrev(res.error)) { check(res); return true; }
    noPrevColumn = true;
  }
  check(await sb().from('study_pages').update(patch).eq('id', id));
  return false;
}
export async function createPage(p: Pick<Page, 'topic_id' | 'title' | 'content' | 'position'>): Promise<PageSummary> {
  return touched(check(await sb().from('study_pages').insert(p).select('id, topic_id, title, position, updated_at').single()));
}
export async function updatePage(id: string, patch: Partial<Pick<Page, 'title' | 'content' | 'position'>>) {
  check(await sb().from('study_pages').update(patch).eq('id', id));
}
export async function deletePage(id: string) {
  await deletePageImages(id);
  check(await sb().from('study_pages').delete().eq('id', id));
  touched(null);
}

// ---------- Imágenes de las hojas (Supabase Storage, supabase/09-imagenes.sql) ----------
// Cada imagen vive en el bucket privado «study-images», en <dueño de la hoja>/<id de la hoja>/<nombre>.
// En el .md se escribe solo el nombre: ![Estómago](estomago.png). Para verla se pide una dirección firmada
// que caduca a los 10 minutos (se guarda 9 en memoria para no pedirla en cada dibujo).
const BUCKET = 'study-images';
const signed = new Map<string, { url: string; until: number }>();
const imagePath = (ownerId: string, pageId: string, name: string) => `${ownerId}/${pageId}/${name}`;

/** Dirección firmada de una imagen de una hoja. Lanza un error si no existe o no tienes permiso. */
export async function imageUrl(ownerId: string, pageId: string, name: string): Promise<string> {
  const path = imagePath(ownerId, pageId, name);
  const hit = signed.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await sb().storage.from(BUCKET).createSignedUrl(path, 600);
  if (error || !data) throw new Error(error?.message ?? 'Imagen no encontrada');
  signed.set(path, { url: data.signedUrl, until: Date.now() + 9 * 60_000 });
  return data.signedUrl;
}

/** Pide otra dirección firmada: la anterior pudo caducar con la hoja abierta (10 min). */
export function refreshImageUrl(ownerId: string, pageId: string, name: string): Promise<string> {
  signed.delete(imagePath(ownerId, pageId, name));
  return imageUrl(ownerId, pageId, name);
}

/** Sube (o reemplaza) una imagen de una hoja tuya. */
export async function uploadImage(pageId: string, name: string, file: Blob): Promise<void> {
  const path = imagePath(me(), pageId, name);
  const { error } = await sb().storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type || undefined });
  if (error) {
    throw new Error(/bucket not found|not found/i.test(error.message)
      ? 'Para guardar imágenes, ejecuta antes supabase/09-imagenes.sql en el SQL Editor de Supabase.'
      : /row-level security|unauthorized|403/i.test(error.message)
        ? 'Solo quien creó la asignatura puede subir imágenes a sus hojas.'
        : error.message);
  }
  signed.delete(path);
}

/** Borra todas las imágenes de una hoja tuya (al borrar la hoja). Si no hay bucket o imágenes, no pasa nada. */
export async function deletePageImages(pageId: string): Promise<void> {
  try {
    const folder = `${me()}/${pageId}`;
    const { data } = await sb().storage.from(BUCKET).list(folder, { limit: 1000 });
    if (data?.length) await sb().storage.from(BUCKET).remove(data.map((f) => `${folder}/${f.name}`));
  } catch { /* sin bucket todavía */ }
}

/** Guarda varias posiciones nuevas (al mover arriba o abajo). */
export async function savePositions(table: 'study_subjects' | 'study_topics' | 'study_pages', moves: { id: string; position: number }[]) {
  await Promise.all(moves.map((m) => sb().from(table).update({ position: m.position }).eq('id', m.id).then(check)));
  touched(null);
}

// ---------- Flashcards ----------
const BASE_CARD_COLS = 'id, topic_id, front, back, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review, created_at';
// Columnas de 06-repaso.sql. Si aún no lo has ejecutado, la web sigue funcionando sin ellas (sin apartar ni hermanas).
let phaseA = true;
export const hasCardExtras = () => phaseA;
const missingExtras = (msg: string) => /suspended|note_key/.test(msg);

/** Pide tarjetas con las columnas nuevas; si la tabla aún no las tiene, repite sin ellas. */
async function selectCards(build: (cols: string, extras: boolean) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<CardRow[]> {
  let res = await build(phaseA ? `${BASE_CARD_COLS}, suspended, note_key` : BASE_CARD_COLS, phaseA);
  if (res.error && phaseA && missingExtras(res.error.message)) {
    phaseA = false;
    res = await build(BASE_CARD_COLS, false);
  }
  return (check(res) as CardRow[]).map((c) => ({ suspended: false, note_key: null, ...c }));
}

export async function listAllTopics(): Promise<Topic[]> {
  return check(await sb().from('study_topics').select(TOPIC_COLS).eq('user_id', me()));
}
export async function listCards(topicId: string): Promise<CardRow[]> {
  return selectCards((cols) => sb().from('study_cards').select(cols).eq('topic_id', topicId).order('created_at'));
}
export type NewCard = { topic_id: string; front: string; back: string } & Partial<Omit<CardRow, 'id' | 'topic_id' | 'front' | 'back' | 'created_at'>>;
/** Crea tarjetas en tandas de 500 (un mazo grande puede tener miles). `onProgress` recibe cuántas van. */
export async function createCards(cards: NewCard[], onProgress?: (done: number) => void): Promise<void> {
  for (let i = 0; i < cards.length; i += 500) {
    // defaultToNull: false → si a una tarjeta le falta una columna (p. ej. las nuevas no traen «due»), se usa el valor por defecto de la tabla.
    const batch = phaseA ? cards.slice(i, i + 500) : cards.slice(i, i + 500).map(stripExtras);
    const res = await sb().from('study_cards').insert(batch, { defaultToNull: false });
    if (res.error && phaseA && missingExtras(res.error.message)) {
      phaseA = false;
      check(await sb().from('study_cards').insert(batch.map(stripExtras), { defaultToNull: false }));
    } else check(res);
    onProgress?.(Math.min(i + 500, cards.length));
  }
  touched(null);
}
const stripExtras = <T extends object>(c: T) => { const { suspended: _s, note_key: _n, ...rest } = c as T & { suspended?: unknown; note_key?: unknown }; return rest; };

export async function updateCard(id: string, patch: Partial<Omit<CardRow, 'id' | 'created_at'>>) {
  if (!phaseA) {
    if ('suspended' in patch && patch.suspended) throw new Error('Para apartar tarjetas, ejecuta antes supabase/06-repaso.sql en el SQL Editor de Supabase.');
    patch = stripExtras(patch);
  }
  check(await sb().from('study_cards').update(patch).eq('id', id));
  touched(null);
}
export async function deleteCard(id: string) {
  check(await sb().from('study_cards').delete().eq('id', id));
  touched(null);
}
/** Borra todas TUS tarjetas de un tema (con su historial de repasos). */
export async function deleteTopicCards(topicId: string) {
  check(await sb().from('study_cards').delete().eq('topic_id', topicId).eq('user_id', me()));
  touched(null);
}

/** Medianoche de hoy en tu hora local: el «día» de estudio empieza ahí. */
export function startOfToday(now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Tema de cada tarjeta NUEVA que has empezado hoy (para el límite diario de cada asignatura). */
export async function newTopicsToday(): Promise<string[]> {
  // study_cards(topic_id) trae el tema de la tarjeta de cada repaso, en la misma consulta.
  const rows = check(await sb().from('study_reviews').select('card_id, study_cards(topic_id)')
    .eq('state', 0).gte('reviewed_at', startOfToday().toISOString())) as unknown as { study_cards: { topic_id: string } | null }[];
  return rows.map((r) => r.study_cards?.topic_id).filter((t): t is string => !!t);
}

/** Tarjetas ya empezadas que tocan ahora. topicIds = null → de todas tus asignaturas. */
export async function loadDue(topicIds: string[] | null, now = new Date()): Promise<CardRow[]> {
  return selectCards((cols, extras) => {
    let q = sb().from('study_cards').select(cols).eq('user_id', me()).neq('state', 0).lte('due', now.toISOString()).order('due').limit(1000);
    if (extras) q = q.eq('suspended', false);
    if (topicIds) q = q.in('topic_id', topicIds);
    return q;
  });
}

/** Las `limit` tarjetas nuevas más antiguas de esos temas. */
export async function loadNew(topicIds: string[], limit: number): Promise<CardRow[]> {
  if (limit <= 0 || topicIds.length === 0) return [];
  return selectCards((cols, extras) => {
    const q = sb().from('study_cards').select(cols).eq('user_id', me()).eq('state', 0).in('topic_id', topicIds);
    return (extras ? q.eq('suspended', false) : q).order('created_at').limit(limit);
  });
}

/** Guarda una respuesta: el nuevo estado de la tarjeta y una línea en el historial. Devuelve el id de esa línea (para deshacer). */
/**
 * Guarda una respuesta: primero la línea del historial y luego la tarjeta. Si la tarjeta no se puede guardar,
 * se borra esa línea: no queda historial sin tarjeta (ni al revés).
 */
export function saveReview(
  cardId: string,
  update: Partial<CardRow>,
  log: { rating: number; state: number; scheduled_days: number; duration_ms: number },
): Promise<string> {
  return inCardOrder(cardId, async () => {
    const review = check(await sb().from('study_reviews').insert({ card_id: cardId, ...log }).select('id').single()) as { id: string };
    try { await updateCard(cardId, update); }
    catch (e) { await sb().from('study_reviews').delete().eq('id', review.id); throw e; }
    return review.id;
  });
}

/**
 * Deshacer: la tarjeta vuelve a como estaba y se borra la línea del historial.
 * Se pone en la cola de la tarjeta en el momento de pulsar (aunque el id de la respuesta aún no haya llegado).
 */
export function undoReview(cardId: string, before: Partial<CardRow>, reviewId: Promise<string | null> | string) {
  return inCardOrder(cardId, async () => {
    const id = await reviewId;
    if (!id) return;
    await updateCard(cardId, before);
    check(await sb().from('study_reviews').delete().eq('id', id));
  });
}

// ---------- Simulacros ----------
// En la lista no se descargan enunciado, respuestas ni corrección (pueden ser largos).
export type ExamSummary = Omit<Exam, 'statement' | 'answers' | 'correction'>;
const EXAM_SUMMARY = 'id, subject_id, title, topic_ids, time_limit_min, started_at, finished_at, duration_sec, grade, created_at';
export async function listExams(subjectId: string): Promise<ExamSummary[]> {
  return check(await sb().from('study_exams').select(EXAM_SUMMARY).eq('subject_id', subjectId).order('created_at', { ascending: false }));
}
/** Todos los simulacros (de todas las asignaturas), para convertirlos en misiones en el RPG. */
export async function listAllExams(): Promise<ExamSummary[]> {
  return check(await sb().from('study_exams').select(EXAM_SUMMARY).order('created_at'));
}
export async function getExam(id: string): Promise<Exam> {
  return check(await sb().from('study_exams').select('*').eq('id', id).single());
}
/** Aviso de «los simulacros han cambiado»: el plan y «¿Voy bien?» se recalculan sin recargar (Nicolas, 2026-12-11). */
export const SIMS_CHANGED = 'academy:sims-changed';
const simsChanged = () => { touched(null); try { window.dispatchEvent(new Event(SIMS_CHANGED)); } catch { /* sin ventana (tests) */ } };
export async function createExam(e: Pick<Exam, 'subject_id' | 'title' | 'statement' | 'topic_ids' | 'time_limit_min'>): Promise<ExamSummary> {
  const row = check(await sb().from('study_exams').insert(e).select(EXAM_SUMMARY).single()) as ExamSummary;
  simsChanged();
  return row;
}
export async function updateExam(id: string, patch: Partial<Omit<Exam, 'id' | 'subject_id' | 'created_at'>>) {
  check(await sb().from('study_exams').update(patch).eq('id', id));
  simsChanged();
}
export async function deleteExam(id: string) {
  check(await sb().from('study_exams').delete().eq('id', id));
  simsChanged();
}

// ---------- Fechas de examen ----------
const DATE_COLS = 'id, subject_id, title, date, topic_ids, created_at';
export async function listExamDates(): Promise<ExamDate[]> {
  return check(await sb().from('study_exam_dates').select(DATE_COLS).order('date'));
}
export async function createExamDate(e: Pick<ExamDate, 'subject_id' | 'title' | 'date' | 'topic_ids'>): Promise<ExamDate> {
  return touched(check(await sb().from('study_exam_dates').insert(e).select(DATE_COLS).single()));
}
export async function updateExamDate(id: string, patch: Partial<Pick<ExamDate, 'title' | 'date' | 'topic_ids'>>) {
  check(await sb().from('study_exam_dates').update(patch).eq('id', id));
  touched(null);
}
export async function deleteExamDate(id: string) {
  check(await sb().from('study_exam_dates').delete().eq('id', id));
  touched(null);
}

/** Cuántas tarjetas nuevas (sin empezar) quedan en cada tema. */
export async function countNew(topicIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!topicIds.length) return out;
  const rows = (await selectCards((_c, extras) => paged(() => {
    const q = sb().from('study_cards').select('id, topic_id').eq('user_id', me()).eq('state', 0).in('topic_id', topicIds);
    return (extras ? q.eq('suspended', false) : q).order('id');
  }))) as unknown as { topic_id: string }[];
  for (const r of rows) out.set(r.topic_id, (out.get(r.topic_id) ?? 0) + 1);
  return out;
}

/** Tarjetas ya empezadas de esos temas (para el repaso final antes de un examen). */
export async function loadStarted(topicIds: string[]): Promise<CardRow[]> {
  if (!topicIds.length) return [];
  return selectCards((cols, extras) => {
    const q = () => { const b = sb().from('study_cards').select(cols).eq('user_id', me()).neq('state', 0).in('topic_id', topicIds); return (extras ? b.eq('suspended', false) : b).order('id'); };
    return paged(q, 5000);
  });
}

// ---------- Estadísticas ----------
/** Tus respuestas de los últimos `days` días, con el tema de cada tarjeta. */
export async function listReviewsSince(days: number): Promise<import('./stats').ReviewLog[]> {
  const since = new Date(startOfToday().getTime() - (days - 1) * 86_400_000).toISOString();
  const rows = check(await paged(() => sb().from('study_reviews').select('rating, state, reviewed_at, duration_ms, study_cards(topic_id)')
    .gte('reviewed_at', since).order('reviewed_at').order('id'))) as unknown as { rating: number; state: number; reviewed_at: string; duration_ms: number | null; study_cards: { topic_id: string } | null }[];
  return rows.map(({ study_cards, ...r }) => ({ ...r, topic_id: study_cards?.topic_id ?? null }));
}

/** Lo justo de cada tarjeta para las estadísticas (sin pregunta ni respuesta). */
export async function listCardStats(): Promise<import('./stats').CardStat[]> {
  const rows = await selectCards((_c, extras) => paged(() => sb().from('study_cards')
    .select(`id, topic_id, state, due, stability, lapses, last_review${extras ? ', suspended' : ''}`).eq('user_id', me()).order('id')));
  return rows as unknown as import('./stats').CardStat[];
}

// ---------- Ajustes (07-ajuste-fsrs.sql) ----------
export interface Settings { fsrs_params: number[] | null; params_reviews: number | null; optimized_at: string | null }
/** Tus ajustes, o null si aún no hay fila (o aún no existe la tabla). */
export async function getSettings(): Promise<Settings | null> {
  const res = await sb().from('study_settings').select('fsrs_params, params_reviews, optimized_at').maybeSingle();
  if (res.error) return null;
  return res.data as Settings | null;
}
export async function saveFsrsParams(params: number[] | null, reviews: number | null) {
  check(await sb().from('study_settings').upsert({ fsrs_params: params, params_reviews: reviews, optimized_at: params ? new Date().toISOString() : null, updated_at: new Date().toISOString() }));
}
/** Cuántas respuestas hay en tu historial. */
export async function countReviews(): Promise<number> {
  const res = await sb().from('study_reviews').select('id', { count: 'exact', head: true });
  if (res.error) throw new Error(res.error.message);
  return res.count ?? 0;
}
/** Todo tu historial (para el optimizador). */
export async function listAllReviews(): Promise<import('./optimize').RawReview[]> {
  return check(await paged(() => sb().from('study_reviews').select('card_id, rating, state, reviewed_at').order('reviewed_at').order('id'), 200_000)) as import('./optimize').RawReview[];
}

// ---------- Pausa (vacaciones) ----------
/**
 * Al terminar una pausa, las fechas de repaso de las tarjetas ya empezadas se mueven `days` días hacia delante,
 * como si el tiempo se hubiera parado: al volver no hay una montaña de repasos atrasados.
 * Las que repasaste después de `sinceIso` ya tienen su fecha nueva y no se tocan.
 * Lo hace el servidor en una sola operación y apunta la pausa (supabase/13-pausa.sql): aunque se corte la red
 * o la abran dos dispositivos a la vez, cada pausa se aplica una sola vez. Devuelve cuántas movió (0 si ya estaba hecha).
 * Sin ese SQL, lo hace el navegador como antes (en tandas de 500), con el riesgo de mover dos veces si se corta.
 */
export async function shiftDueForPause(pauseId: string, sinceIso: string, days: number, onProgress?: (done: number, total: number) => void): Promise<number> {
  if (days <= 0) return 0;
  const rpc = await sb().rpc('study_shift_pause', { p_pause_id: pauseId, p_since: sinceIso, p_days: days });
  if (!rpc.error) return Math.max(0, Number(rpc.data ?? 0));
  if (!/study_shift_pause|function|schema cache|does not exist|PGRST202/i.test(`${rpc.error.message} ${rpc.error.code ?? ''}`)) throw new Error(rpc.error.message);
  const cards = await selectCards((cols) => paged(() => sb().from('study_cards').select(cols).eq('user_id', me()).neq('state', 0)
    .or(`last_review.is.null,last_review.lt."${sinceIso}"`).order('id')));
  const ms = days * 86_400_000;
  const rows = cards.map((c) => ({ ...c, due: new Date(new Date(c.due).getTime() + ms).toISOString() }));
  for (let i = 0; i < rows.length; i += 500) {
    const batch = hasCardExtras() ? rows.slice(i, i + 500) : rows.slice(i, i + 500).map(stripExtras);
    check(await sb().from('study_cards').upsert(batch, { onConflict: 'id' }));
    onProgress?.(Math.min(i + 500, rows.length), rows.length);
  }
  return rows.length;
}

// ---------- Ejercicios (supabase/10-ejercicios.sql) ----------

export async function listExercises(topicId: string): Promise<ExerciseSheet[]> {
  return check(await sb().from('study_exercises').select('*').eq('topic_id', topicId).eq('user_id', me()).order('position').order('created_at'));
}
export async function createExercise(e: Pick<ExerciseSheet, 'topic_id' | 'title' | 'content' | 'position'>): Promise<ExerciseSheet> {
  return touched(check(await sb().from('study_exercises').insert(e).select('*').single()));
}
export async function updateExercise(id: string, patch: Partial<Pick<ExerciseSheet, 'title' | 'content' | 'marks' | 'attempts' | 'position'>>) {
  check(await sb().from('study_exercises').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id));
  touched(null);
}
export async function deleteExercise(id: string) {
  check(await sb().from('study_exercises').delete().eq('id', id));
  touched(null);
}

/** Marcas de todos tus ejercicios, sin el texto de las hojas (para el progreso de cada tema). */
export async function listExerciseMarks(): Promise<Pick<ExerciseSheet, 'id' | 'topic_id' | 'marks' | 'attempts'>[]> {
  return check(await paged(() => sb().from('study_exercises').select('id, topic_id, marks, attempts').eq('user_id', me()).order('id'))) as never;
}
/** De qué tema es cada una de tus hojas (para saber si un tema tiene apuntes). */
export async function listPageTopics(): Promise<{ id: string; topic_id: string }[]> {
  return check(await paged(() => sb().from('study_pages').select('id, topic_id').eq('user_id', me()).order('id'))) as never;
}
/** De qué tema es cada archivo o documento de Material. */
export async function listMaterialTopics(): Promise<{ id: string; topic_id: string }[]> {
  return check(await paged(() => sb().from('study_materials').select('id, topic_id').eq('user_id', me()).order('id'))) as never;
}
/** Las hojas de un tema con su texto (lo que lee el mentor). */
export async function listPageTexts(topicId: string): Promise<{ title: string; content: string }[]> {
  return check(await sb().from('study_pages').select('title, content').eq('topic_id', topicId).order('position'));
}

// ---------- Material del tema (supabase/11-material.sql) ----------

const MATERIAL = 'study-material';
const MATERIAL_COLS = 'id, topic_id, kind, title, path, mime, size, position, updated_at';
const materialError = (msg: string) =>
  /study_materials|schema cache|does not exist|bucket not found/i.test(msg)
    ? 'Falta preparar el material: ejecuta supabase/11-material.sql en el SQL Editor de Supabase.'
    : /mime|not allowed|invalid_mime/i.test(msg)
      ? 'Ese tipo de archivo no se puede subir. Valen PDF, imágenes, Word, PowerPoint y texto.'
      : /size|too large|exceeded/i.test(msg) ? 'El archivo pasa de 25 MB.' : msg;

/** Lista del material de un tema (sin el texto de los documentos, que se pide al abrirlo). */
export async function listMaterials(topicId: string): Promise<Material[]> {
  const res = await sb().from('study_materials').select(MATERIAL_COLS).eq('topic_id', topicId).eq('user_id', me()).order('position').order('created_at');
  if (res.error) throw new Error(materialError(res.error.message));
  return (res.data ?? []).map((m) => ({ content: '', ...m })) as Material[];
}
export async function getMaterial(id: string): Promise<Material> {
  const res = await sb().from('study_materials').select('*').eq('id', id).single();
  if (res.error) throw new Error(materialError(res.error.message));
  return res.data as Material;
}
export async function createDoc(topicId: string, title: string, position: number, content = ''): Promise<Material> {
  const res = await sb().from('study_materials').insert({ topic_id: topicId, kind: 'doc', title, content, position }).select('*').single();
  if (res.error) throw new Error(materialError(res.error.message));
  return res.data as Material;
}
/**
 * Guarda el texto de un documento solo si nadie lo cambió desde `base` (su updated_at al leerlo).
 * Devuelve la versión nueva, o null si otro dispositivo lo cambió antes (no se pisa).
 */
export async function saveDocContent(id: string, content: string, base: string): Promise<string | null> {
  // Reloj atrasado: la versión siempre avanza.
  const next = new Date(Math.max(Date.now(), new Date(base).getTime() + 1)).toISOString();
  const res = await sb().from('study_materials').update({ content, updated_at: next }).eq('id', id).eq('updated_at', base).select('updated_at');
  if (res.error) throw new Error(materialError(res.error.message));
  return res.data?.length ? (res.data[0] as { updated_at: string }).updated_at : null;
}
/** Título y orden no cambian la versión del texto (updated_at = última edición del contenido). */
export async function updateMaterial(id: string, patch: Partial<Pick<Material, 'title' | 'content' | 'position'>>) {
  const res = await sb().from('study_materials').update('content' in patch ? { ...patch, updated_at: new Date().toISOString() } : patch).eq('id', id);
  if (res.error) throw new Error(materialError(res.error.message));
}
/** Sube un archivo del profesor (o tuyo) y crea su fila. */
export async function uploadMaterial(topicId: string, file: File, position: number): Promise<Material> {
  const clean = file.name.normalize('NFC').replace(/[^\p{L}\p{N}._ -]+/gu, '_').slice(-120) || 'archivo';
  const path = `${me()}/${topicId}/${Date.now().toString(36)}-${clean}`;
  const up = await sb().storage.from(MATERIAL).upload(path, file, { contentType: file.type || undefined });
  if (up.error) throw new Error(materialError(up.error.message));
  const res = await sb().from('study_materials').insert({
    topic_id: topicId, kind: 'file', title: file.name.slice(0, 200), path, mime: file.type || null, size: file.size, position,
  }).select(MATERIAL_COLS).single();
  if (res.error) {
    await sb().storage.from(MATERIAL).remove([path]);
    throw new Error(materialError(res.error.message));
  }
  return { content: '', ...res.data } as Material;
}
export async function materialUrl(path: string, download?: string): Promise<string> {
  const { data, error } = await sb().storage.from(MATERIAL).createSignedUrl(path, 600, download ? { download } : undefined);
  if (error || !data) throw new Error(materialError(error?.message ?? 'Archivo no encontrado'));
  return data.signedUrl;
}
export async function materialBlob(path: string): Promise<Blob> {
  const { data, error } = await sb().storage.from(MATERIAL).download(path);
  if (error || !data) throw new Error(materialError(error?.message ?? 'Archivo no encontrado'));
  return data;
}
export async function deleteMaterial(m: Pick<Material, 'id' | 'path'>) {
  if (m.path) await sb().storage.from(MATERIAL).remove([m.path]);
  const res = await sb().from('study_materials').delete().eq('id', m.id);
  if (res.error) throw new Error(materialError(res.error.message));
}
