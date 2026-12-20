// Prácticas del día que vienen de SSS (tabla public.sss_today, la crea el schema de SSS).
// Una sola fuente: SSS crea la práctica al pulsar «Practicar hoy» en un paso de un camino;
// Excelsior la enseña en Hoy y solo escribe `done_at` al marcarla. El XP lo da solo Excelsior,
// una vez por práctica, también si se marcó desde SSS. Deshacer (aquí o en SSS) lo quita.
import { useEffect, useSyncExternalStore } from 'react';
import type { GameState, XPTransaction } from './types';
import { cloudClient, getUserId, useCloud } from './cloud';
import { dailyCap, dayKey, shiftDay, uid, xpOnDay } from './game';
import { ADMIN } from './admin';

export interface SssPractice {
  id: string;
  day: string;
  goalId: string;
  stepId: string;
  pathTitle: string;
  title: string;
  drill: string;
  xp: number;
  doneAt: number | null;
}

interface Row { id: string; day: string; goal_id: string; step_id: string; path_title: string; title: string; drill: string; xp: number; done_at: string | null }

export const sssSourceId = (id: string) => `sss:${id}`;
/** Días que se miran hacia atrás: una práctica marcada ayer en SSS da su XP aunque abras Excelsior hoy. */
const BACK_DAYS = 2;

// ---------- Reglas (puras) ----------

/**
 * Ajusta el XP a lo que dice la tabla: práctica hecha sin XP → se da (con el tope diario de misiones);
 * práctica deshecha con XP → se quita. Solo mira las prácticas que recibe.
 */
export function reconcileSssXp(s: GameState, rows: SssPractice[], now: number): { state: GameState; xp: number } {
  let state = s;
  let gained = 0;
  for (const p of rows) {
    const sid = sssSourceId(p.id);
    const has = state.xp.some((t) => t.sourceId === sid);
    // Práctica guardada por una submisión de camino: su XP ya lo dio la misión (sss-paths.ts).
    if (state.quests.some((q) => q.sss?.practiceId === p.id)) {
      if (has) state = { ...state, xp: state.xp.filter((t) => t.sourceId !== sid) };
      continue;
    }
    if (p.doneAt && !has) {
      const left = ADMIN ? p.xp : dailyCap(state, 'quest', now) - xpOnDay(state, dayKey(now), 'quest');
      const amount = Math.max(0, Math.min(p.xp, left));
      if (amount <= 0) continue;
      const tx: XPTransaction = {
        id: uid(), at: now, amount, source: 'quest', sourceId: sid,
        label: `Camino: ${p.title}`,
      };
      state = { ...state, xp: [...state.xp, tx] };
      gained += amount;
    } else if (!p.doneAt && has) {
      state = { ...state, xp: state.xp.filter((t) => t.sourceId !== sid) };
    }
  }
  return { state, xp: gained };
}

const toPractice = (r: Row): SssPractice => ({
  id: r.id, day: r.day, goalId: r.goal_id, stepId: r.step_id, pathTitle: r.path_title, title: r.title, drill: r.drill, xp: r.xp,
  doneAt: r.done_at ? Date.parse(r.done_at) : null,
});

// ---------- Caché compartida ----------

let rows: SssPractice[] = [];
let version = 0;
const listeners = new Set<() => void>();
const setRows = (next: SssPractice[]) => { rows = next; version++; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const useVersion = () => useSyncExternalStore(subscribe, () => version);

let lastPull = 0;
let missingTable = false;
const AGAIN_MS = 5 * 60_000;

export async function pull(force = false): Promise<SssPractice[] | null> {
  const userId = getUserId();
  if (!userId || missingTable) return null;
  if (!force && Date.now() - lastPull < AGAIN_MS) return null;
  lastPull = Date.now();
  const today = dayKey(Date.now());
  const from = dayKey(shiftDay(Date.now(), -BACK_DAYS));
  const { data, error } = await cloudClient().from('sss_today')
    .select('id, day, goal_id, step_id, path_title, title, drill, xp, done_at').eq('user_id', userId).gte('day', from).lte('day', today);
  if (error) {
    // Sin SSS (la tabla no existe): no se vuelve a preguntar en esta sesión.
    if (/sss_today|Could not find the table|does not exist/i.test(error.message)) missingTable = true;
    return null;
  }
  const list = ((data ?? []) as Row[]).map(toPractice);
  setRows(list);
  return list;
}

/** Marca o desmarca una práctica. Devuelve false si no se pudo guardar. */
export async function setSssDone(id: string, done: boolean): Promise<boolean> {
  const userId = getUserId();
  if (!userId) return false;
  const doneAt = done ? Date.now() : null;
  const before = rows;
  setRows(rows.map((p) => (p.id === id ? { ...p, doneAt } : p)));
  const { error } = await cloudClient().from('sss_today')
    .update({ done_at: doneAt ? new Date(doneAt).toISOString() : null, updated_at: new Date().toISOString() })
    .eq('user_id', userId).eq('id', id);
  if (error) { setRows(before); return false; }
  return true;
}

export const sssRows = () => rows;
export const useSssRows = (): SssPractice[] => { useVersion(); return rows; };

/** Guarda (o crea) una práctica como hecha. La escribe Excelsior al completar la submisión de un camino. */
export async function putSssDone(p: SssPractice): Promise<boolean> {
  const userId = getUserId();
  if (!userId || !p.doneAt) return false;
  const { error } = await cloudClient().from('sss_today').upsert({
    user_id: userId, id: p.id, day: p.day, goal_id: p.goalId, step_id: p.stepId, path_title: p.pathTitle,
    title: p.title, drill: p.drill, xp: p.xp, done_at: new Date(p.doneAt).toISOString(), updated_at: new Date().toISOString(),
  });
  if (error) return false;
  const i = rows.findIndex((x) => x.id === p.id);
  setRows(i < 0 ? [...rows, p] : rows.map((x) => (x.id === p.id ? { ...x, doneAt: p.doneAt } : x)));
  return true;
}

/**
 * Prácticas de SSS para hoy. Lee al entrar con cuenta, al volver a la pestaña y cada 5 min como mucho.
 * `onRows` recibe todas las prácticas leídas (hoy y 2 días atrás) para ajustar el XP.
 */
export function useSssToday(onRows: (list: SssPractice[]) => void): SssPractice[] {
  const cloud = useCloud();
  useVersion();
  useEffect(() => {
    if (!cloud.userId) return;
    let alive = true;
    const run = (force: boolean) => pull(force).then((l) => { if (alive && l) onRows(l); }).catch(() => {});
    run(true);
    const onVis = () => { if (document.visibilityState === 'visible') run(false); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVis); };
    // onRows cambia en cada render; la lectura solo depende de la cuenta
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud.userId]);
  const today = dayKey(Date.now());
  return rows.filter((p) => p.day === today);
}
