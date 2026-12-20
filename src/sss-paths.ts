// Caminos de Project Zero como encargos (T2 del plan del núcleo, 2026-12-17).
// Project Zero define QUÉ (el camino y su paso actual, tabla sss_plan, solo lectura aquí).
// Excelsior decide CUÁNDO: el camino es una misión y el paso actual su submisión (repetición, bloque, Las 3).
// Completar la submisión guarda la práctica en sss_today; superar el paso en Project Zero cierra la
// submisión y abre la del paso siguiente. Entran solos los caminos de «Ahora» (máx. 3).
import { useEffect, useRef } from 'react';
import type { GameState, Quest } from './types';
import { cloudClient, getUserId, useCloud } from './cloud';
import { completeQuest, dayKey, shiftDay, uid, undoQuest } from './game';
import { putSssDone, pull, setSssDone, sssSourceId, useSssRows, type SssPractice } from './sss-today';

export const MAX_PATHS = 3;
/** Días de práctica que mantienen un camino en «Ahora» (igual que Project Zero). */
const ACTIVE_DAYS = 14;
/** Días hacia atrás en que una submisión completada aún guarda su práctica. */
const PUSH_DAYS = 2;
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export interface PzGoal { id: string; title: string; path?: boolean; pinned?: boolean; status?: string; createdAt?: number }
export interface PzStep { id: string; goalId: string; title: string; order: number; done: boolean; drill?: string; xp?: number }
export interface ActivePath { goalId: string; title: string; step: { id: string; title: string; drill: string; xp: number } }

const isPathQuest = (q: Quest) => !!q.sss && !q.sss.stepId;
const isStepQuest = (q: Quest) => !!q.sss?.stepId;
export const isSssQuest = (q: Quest) => !!q.sss;

/**
 * Caminos en «Ahora», como en Project Zero (tree.ts activePaths): activos, con paso actual, y fijados o
 * practicados en los últimos 14 días (o planeados mañana). Primero los fijados, luego el último practicado. Máx. 3.
 */
export function activePathsFrom(goals: PzGoal[], steps: PzStep[], practiced: { goalId: string; day: string }[], today: string): ActivePath[] {
  const from = dayKey(shiftDay(dayAt(today), -ACTIVE_DAYS)), to = dayKey(shiftDay(dayAt(today), 1));
  const out: { a: ActivePath; pinned: boolean; last: string; created: number }[] = [];
  for (const g of goals) {
    if (!g?.path || g.status !== 'activa') continue;
    const step = steps.filter((s) => s.goalId === g.id).sort((a, b) => a.order - b.order).find((s) => !s.done);
    if (!step) continue;
    const days = practiced.filter((p) => p.goalId === g.id && p.day >= from && p.day <= to).map((p) => p.day).sort();
    const pinned = !!g.pinned;
    if (!pinned && !days.length) continue;
    out.push({
      a: { goalId: g.id, title: g.title, step: { id: step.id, title: step.title, drill: step.drill ?? '', xp: clampXp(step.xp) } },
      pinned, last: days[days.length - 1] ?? '', created: g.createdAt ?? 0,
    });
  }
  return out
    .sort((x, y) => Number(y.pinned) - Number(x.pinned) || y.last.localeCompare(x.last) || x.created - y.created)
    .slice(0, MAX_PATHS)
    .map((x) => x.a);
}

const clampXp = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(50, Math.max(10, Math.round(n))) : 15);
function dayAt(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

/**
 * Pone las misiones al día con los caminos activos. Pura: devuelve el mismo estado si no cambia nada.
 * - Camino nuevo en «Ahora» → misión del camino + submisión del paso actual (cada día; la repetición se cambia aquí).
 * - Paso superado en Project Zero → la submisión pendiente del paso viejo se quita y sale la del siguiente,
 *   con la misma repetición e impacto.
 * - Camino que sale de «Ahora» (o terminado) → se quita su submisión pendiente y la misión se cierra sin XP.
 *   Si vuelve, se reabre. El historial de repeticiones hechas se conserva.
 */
export function syncPathQuests(s: GameState, paths: ActivePath[], now: number): GameState {
  let quests = s.quests;
  let changed = false;
  const set = (next: Quest[]) => { quests = next; changed = true; };
  const active = new Map(paths.map((p) => [p.goalId, p]));
  const taken = (id: string) => quests.some((q) => q.id === id);

  // caminos que ya no están en «Ahora»
  for (const parent of quests.filter((q) => isPathQuest(q) && !q.completedAt && !active.has(q.sss!.goalId))) {
    const stale = quests.filter((q) => q.parentId === parent.id && isStepQuest(q) && !q.completedAt).map((q) => q.id);
    if (stale.length) set(quests.filter((q) => !stale.includes(q.id)));
    if (!quests.some((q) => q.parentId === parent.id && !q.completedAt)) {
      set(quests.map((q) => (q.id === parent.id ? { ...q, completedAt: now } : q)));
    }
  }

  for (const p of paths) {
    let parent = quests.find((q) => isPathQuest(q) && q.sss!.goalId === p.goalId);
    if (!parent) {
      parent = {
        id: taken(`pz:${p.goalId}`) ? uid() : `pz:${p.goalId}`, title: p.title, type: 'daily', impact: 'medio',
        createdAt: now, completedAt: null, sss: { goalId: p.goalId },
      };
      set([...quests, parent]);
    } else if (parent.completedAt || parent.title !== p.title) {
      const pid = parent.id;
      set(quests.map((q) => (q.id === pid ? { ...q, title: p.title, completedAt: null } : q)));
    }
    const pid = parent.id;
    const kids = quests.filter((q) => q.parentId === pid && isStepQuest(q));
    const open = kids.filter((q) => !q.completedAt);
    const keep = open.find((q) => q.sss!.stepId === p.step.id);
    const stale = open.filter((q) => q !== keep);
    if (stale.length) set(quests.filter((q) => !stale.includes(q)));
    if (keep) {
      if (keep.title !== p.step.title || keep.xp !== p.step.xp) {
        set(quests.map((q) => (q.id === keep.id ? { ...q, title: p.step.title, xp: p.step.xp } : q)));
      }
      continue;
    }
    // la submisión nueva hereda cómo la tenías (repetición e impacto) de la anterior
    const tpl = stale[0] ?? kids.filter((q) => q.completedAt).sort((a, b) => b.completedAt! - a.completedAt!)[0];
    const kid: Quest = {
      id: taken(`pz:${p.step.id}`) ? uid() : `pz:${p.step.id}`, title: p.step.title, type: tpl?.type ?? 'daily',
      impact: tpl?.impact ?? 'medio', xp: p.step.xp, repeat: tpl?.repeat?.length ? tpl.repeat : EVERY_DAY,
      parentId: pid, createdAt: now, completedAt: null, sss: { goalId: p.goalId, stepId: p.step.id },
    };
    set([...quests, kid]);
  }
  return changed ? { ...s, quests } : s;
}

export const practiceIdOf = (stepId: string, day: string) => `${stepId}:${day}`;

export interface PracticeOps {
  state: GameState;
  /** Prácticas que hay que guardar como hechas (y luego enlazar con su misión). */
  push: { questId: string; practice: SssPractice }[];
  /** Prácticas que hay que desmarcar (deshiciste la misión aquí). */
  unset: string[];
}

/**
 * Cruza las submisiones de camino con las filas de sss_today. Pura.
 * - Completada aquí sin práctica → guardarla (push).
 * - Deshecha aquí con práctica → desmarcarla (unset).
 * - Práctica de hoy marcada en Project Zero y submisión pendiente → se completa sola (una vez, un solo XP).
 * - Práctica desmarcada en Project Zero y submisión completada con ella → se deshace.
 * `fresh` = prácticas que se acaban de escribir desde aquí: una lectura vieja aún puede verlas al revés, así que
 * esas no se toman como cambio hecho en Project Zero.
 */
export function planPracticeOps(s: GameState, rows: SssPractice[], now: number, fresh: Set<string> = new Set()): PracticeOps {
  const today = dayKey(now);
  const from = dayKey(shiftDay(now, -PUSH_DAYS));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const parentTitle = (q: Quest) => s.quests.find((x) => x.id === q.parentId)?.title ?? '';
  let state = s;
  const push: PracticeOps['push'] = [];
  const unset: string[] = [];
  const patch = (id: string, practiceId: string | undefined) => {
    state = {
      ...state,
      // el XP de una práctica enlazada lo da la misión: fuera el que diera «Del camino»
      xp: practiceId ? state.xp.filter((t) => t.sourceId !== sssSourceId(practiceId)) : state.xp,
      quests: state.quests.map((q) => (q.id === id && q.sss ? { ...q, sss: practiceId ? { ...q.sss, practiceId } : { goalId: q.sss.goalId, stepId: q.sss.stepId } } : q)),
    };
  };

  for (const q of s.quests.filter(isStepQuest)) {
    const stepId = q.sss!.stepId!;
    const linked = q.sss!.practiceId;
    if (q.completedAt) {
      const day = dayKey(q.completedAt);
      if (day < from) continue;
      if (!linked) {
        const id = practiceIdOf(stepId, day);
        const row = byId.get(id);
        if (row?.doneAt) patch(q.id, id);
        else push.push({ questId: q.id, practice: {
          id, day, goalId: q.sss!.goalId, stepId, pathTitle: parentTitle(q), title: q.title,
          drill: row?.drill ?? '', xp: q.xp ?? 15, doneAt: q.completedAt,
        } });
      } else {
        const row = byId.get(linked);
        if (row && !row.doneAt && !fresh.has(linked)) {
          state = undoQuest(state, q.id);
          patch(q.id, undefined);
        }
      }
    } else if (linked) {
      unset.push(linked);
      patch(q.id, undefined);
    } else if (!q.startsOn || q.startsOn <= today) {
      const id = practiceIdOf(stepId, today);
      if (byId.get(id)?.doneAt && !fresh.has(id)) {
        const r = completeQuest(state, q.id, now);
        if (r.state !== state) { state = r.state; patch(q.id, id); }
      }
    }
  }
  return { state, push, unset };
}

/** Enlaza la misión con la práctica que se acaba de guardar. */
export function linkPractice(s: GameState, questId: string, practiceId: string): GameState {
  const q = s.quests.find((x) => x.id === questId);
  if (!q?.sss || q.sss.practiceId === practiceId || !q.completedAt) return s;
  return {
    ...s,
    quests: s.quests.map((x) => (x.id === questId ? { ...x, sss: { ...q.sss!, practiceId } } : x)),
    xp: s.xp.filter((t) => t.sourceId !== sssSourceId(practiceId)),
  };
}

/** Pasos de caminos para hoy (lo que encarga Hiperión): una submisión por camino abierto. */
export function pathAssignments(s: GameState, now: number): { parent: Quest; step: Quest }[] {
  const today = dayKey(now);
  const t0 = new Date(now); t0.setHours(0, 0, 0, 0);
  const out: { parent: Quest; step: Quest }[] = [];
  for (const parent of s.quests.filter((q) => isPathQuest(q) && !q.completedAt)) {
    const kids = s.quests.filter((q) => q.parentId === parent.id && isStepQuest(q));
    // hoy: la pendiente que toca hoy; si ya la hiciste, la hecha de hoy
    const step = kids.find((q) => !q.completedAt && (!q.startsOn || q.startsOn <= today))
      ?? kids.filter((q) => q.completedAt && q.completedAt >= t0.getTime()).sort((a, b) => b.completedAt! - a.completedAt!)[0];
    if (step) out.push({ parent, step });
  }
  return out.slice(0, MAX_PATHS);
}

// ---------- Lectura de Project Zero y sincronía ----------

interface PlanBits { goals: PzGoal[]; steps: PzStep[] }
let missing = false;
const AGAIN_MS = 5 * 60_000;

async function readPaths(userId: string, now: number): Promise<ActivePath[] | null> {
  const [plan, act] = await Promise.all([
    cloudClient().from('sss_plan').select('goals:plan->goals, steps:plan->steps').eq('user_id', userId).maybeSingle(),
    cloudClient().from('sss_today').select('goal_id, day').eq('user_id', userId).gte('day', dayKey(shiftDay(now, -ACTIVE_DAYS))),
  ]);
  if (plan.error || act.error) {
    const m = plan.error?.message ?? act.error?.message ?? '';
    if (/sss_plan|sss_today|Could not find the table|does not exist/i.test(m)) missing = true;
    return null;
  }
  // sin plan en Project Zero: no hay caminos (y los que hubiera se cierran)
  const bits = (plan.data ?? {}) as unknown as Partial<PlanBits>;
  const practiced = ((act.data ?? []) as { goal_id: string; day: string }[]).map((r) => ({ goalId: r.goal_id, day: r.day }));
  return activePathsFrom(Array.isArray(bits.goals) ? bits.goals : [], Array.isArray(bits.steps) ? bits.steps : [], practiced, dayKey(now));
}

interface SyncGame {
  state: GameState;
  act: (fn: (s: GameState) => GameState | { state: GameState; xp: number }, capNote?: string) => void;
  cloudChecked: boolean;
}

/**
 * Mantiene los caminos al día: lee Project Zero al entrar con cuenta, al volver a la pestaña y cada 5 min
 * como mucho; y cruza las submisiones con sss_today cada vez que cambian las misiones o las prácticas.
 */
export function usePathSync(game: SyncGame) {
  const cloud = useCloud();
  const rows = useSssRows();
  const ref = useRef(game);
  ref.current = game;
  const fresh = useRef(new Set<string>());
  const busy = useRef(new Set<string>());

  useEffect(() => {
    if (!cloud.userId || !game.cloudChecked || missing) return;
    let alive = true;
    let last = 0;
    const run = (force: boolean) => {
      const userId = getUserId();
      if (!userId || (!force && Date.now() - last < AGAIN_MS)) return;
      last = Date.now();
      void pull(true).catch(() => null);
      readPaths(userId, Date.now()).then((paths) => {
        if (!alive || !paths) return;
        const g = ref.current;
        if (syncPathQuests(g.state, paths, Date.now()) !== g.state) g.act((st) => syncPathQuests(st, paths, Date.now()));
      }, () => {});
    };
    run(true);
    const onVis = () => { if (document.visibilityState === 'visible') run(false); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVis); };
  }, [cloud.userId, game.cloudChecked]);

  const quests = game.state.quests;
  useEffect(() => {
    if (!cloud.userId || !game.cloudChecked) return;
    const now = Date.now();
    const ops = planPracticeOps(ref.current.state, rows, now, fresh.current);
    if (ops.state !== ref.current.state) {
      ref.current.act((st) => planPracticeOps(st, rows, Date.now(), fresh.current).state,
        'Tope diario de XP por misiones alcanzado: la práctica cuenta igual.');
    }
    const mark = (id: string) => {
      fresh.current.add(id);
      setTimeout(() => fresh.current.delete(id), 60_000);
    };
    for (const id of ops.unset) {
      if (busy.current.has(id)) continue;
      busy.current.add(id);
      mark(id);
      void setSssDone(id, false).finally(() => busy.current.delete(id));
    }
    for (const { questId, practice } of ops.push) {
      if (busy.current.has(practice.id)) continue;
      busy.current.add(practice.id);
      void putSssDone(practice).then((ok) => {
        if (!ok) return;
        mark(practice.id);
        ref.current.act((st) => linkPractice(st, questId, practice.id));
      }).finally(() => busy.current.delete(practice.id));
    }
  }, [quests, rows, cloud.userId, game.cloudChecked]);
}

/** Para pintar un camino sin la pila de repeticiones de días pasados (solo las de hoy y las pendientes). */
export function withoutOldPractice(s: GameState, now: number): GameState {
  const t0 = new Date(now); t0.setHours(0, 0, 0, 0);
  return { ...s, quests: s.quests.filter((q) => !(q.sss?.stepId && q.completedAt && q.completedAt < t0.getTime())) };
}
