// Caminos de Project Zero como encargos (T2 del plan del núcleo, 2026-12-17).
// Project Zero define QUÉ (el camino y su paso actual, tabla sss_plan, solo lectura aquí).
// Excelsior decide CUÁNDO: el camino es una misión y el paso actual su submisión (repetición, bloque, Las 3).
// Hiperión ofrece el paso actual de los caminos de «Ahora» (máx. 3) y tú lo aceptas (o «Ahora no», hasta mañana).
// Completar la submisión guarda la práctica en sss_today; superar el paso en Project Zero cierra la
// submisión y Hiperión ofrece el siguiente.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { GameState, Kingdom, Quest } from './types';
import { areaKingdomId, blockKingdomId, BLOCKS, BUILT_PREFIX, guessArea, isArea, type AreaId } from './areas';
import { cloudClient, getUserId, useCloud } from './cloud';
import { completeQuest, dayKey, shiftDay, uid, undoQuest } from './game';
import { putSssDone, pull, setSssDone, sssSourceId, useSssRows, type SssPractice } from './sss-today';

export const MAX_PATHS = 3;
/** Días de práctica que mantienen un camino en «Ahora» (igual que Project Zero). */
const ACTIVE_DAYS = 14;
/** Días hacia atrás en que una submisión completada aún guarda su práctica. */
const PUSH_DAYS = 2;
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

export interface PzGoal { id: string; title: string; path?: boolean; pinned?: boolean; status?: string; createdAt?: number; areaId?: string | null }
export interface PzStep { id: string; goalId: string; title: string; order: number; done: boolean; drill?: string; xp?: number; doneAt?: number }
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
 * Pone al día los caminos que ya aceptaste. Pura: devuelve el mismo estado si no cambia nada.
 * No crea encargos: Hiperión los ofrece (pathOffers) y tú los aceptas (acceptPath).
 * - Paso superado en Project Zero → se quita la submisión pendiente del paso viejo; el nuevo se ofrece.
 * - Camino que sale de «Ahora» (o terminado) → se quita su submisión pendiente y la misión se cierra sin XP.
 * El historial de repeticiones hechas se conserva.
 */
export function syncPathQuests(s: GameState, paths: ActivePath[], now: number): GameState {
  let quests = s.quests;
  let changed = false;
  const set = (next: Quest[]) => { quests = next; changed = true; };
  const active = new Map(paths.map((p) => [p.goalId, p]));

  for (const parent of quests.filter((q) => isPathQuest(q) && !q.completedAt)) {
    const p = active.get(parent.sss!.goalId);
    const open = quests.filter((q) => q.parentId === parent.id && isStepQuest(q) && !q.completedAt);
    const stale = open.filter((q) => !p || q.sss!.stepId !== p.step.id);
    if (stale.length) {
      // se guarda cómo la tenías (repetición) para el paso siguiente
      const rep = stale[0].repeat;
      set(quests.filter((q) => !stale.includes(q)).map((q) => (q.id === parent.id && rep?.length ? { ...q, sss: { ...q.sss!, repeat: rep } } : q)));
    }
    if (!p) {
      if (!quests.some((q) => q.parentId === parent.id && !q.completedAt)) {
        set(quests.map((q) => (q.id === parent.id ? { ...q, completedAt: now } : q)));
      }
      continue;
    }
    if (parent.title !== p.title) set(quests.map((q) => (q.id === parent.id ? { ...q, title: p.title } : q)));
    const keep = open.find((q) => q.sss!.stepId === p.step.id);
    if (keep && (keep.title !== p.step.title || keep.xp !== p.step.xp)) {
      set(quests.map((q) => (q.id === keep.id ? { ...q, title: p.step.title, xp: p.step.xp } : q)));
    }
  }
  return changed ? { ...s, quests } : s;
}

/** Pasos que Hiperión te ofrece: caminos de «Ahora» cuyo paso actual aún no aceptaste. */
export function pathOffers(s: GameState, paths: ActivePath[]): ActivePath[] {
  return paths.filter((p) => !s.quests.some((q) => q.sss?.stepId === p.step.id && !q.completedAt && q.sss.goalId === p.goalId));
}

/**
 * Aceptar el encargo: la misión del camino (nueva o reabierta) y la submisión del paso, cada día por defecto.
 * Si ya aceptaste pasos de ese camino, hereda su repetición e impacto.
 */
export function acceptPath(s: GameState, p: ActivePath, now: number): GameState {
  if (!pathOffers(s, [p]).length) return s;
  let quests = s.quests;
  const taken = (id: string) => quests.some((q) => q.id === id);
  let parent = quests.find((q) => isPathQuest(q) && q.sss!.goalId === p.goalId);
  if (!parent) {
    parent = {
      id: taken(`pz:${p.goalId}`) ? uid() : `pz:${p.goalId}`, title: p.title, type: 'daily', impact: 'medio',
      createdAt: now, completedAt: null, sss: { goalId: p.goalId },
    };
    quests = [...quests, parent];
  } else {
    const pid = parent.id;
    parent = { ...parent, title: p.title, completedAt: null };
    quests = quests.map((q) => (q.id === pid ? parent! : q));
  }
  const pid = parent.id;
  const tpl = quests.filter((q) => q.parentId === pid && isStepQuest(q)).sort((a, b) => b.createdAt - a.createdAt)[0];
  const kid: Quest = {
    id: taken(`pz:${p.step.id}`) ? uid() : `pz:${p.step.id}`, title: p.step.title, type: parent.type,
    impact: parent.impact ?? 'medio', xp: p.step.xp, repeat: parent.sss?.repeat ?? (tpl?.repeat?.length ? tpl.repeat : EVERY_DAY),
    parentId: pid, createdAt: now, completedAt: null, sss: { goalId: p.goalId, stepId: p.step.id },
  };
  return { ...s, quests: [...quests, kid] };
}

/** «Ahora no»: el paso no se vuelve a ofrecer hasta mañana (se guarda en este navegador). */
const SKIP_KEY = 'excelsior:pz-skip';
export function skippedToday(now: number): Record<string, string> {
  try {
    const all = JSON.parse(localStorage.getItem(SKIP_KEY) ?? '{}') as Record<string, string>;
    const today = dayKey(now);
    return Object.fromEntries(Object.entries(all).filter(([, d]) => d === today));
  } catch {
    return {};
  }
}
export function skipOffer(stepId: string, now: number) {
  try { localStorage.setItem(SKIP_KEY, JSON.stringify({ ...skippedToday(now), [stepId]: dayKey(now) })); } catch { /* ignorado */ }
  bump();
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

/** La submisión que toca hoy de un camino aceptado (la que se marca desde su tarjeta). */
export function pathStepToday(s: GameState, parentId: string, now: number): Quest | undefined {
  const today = dayKey(now);
  return s.quests.find((q) => q.parentId === parentId && isStepQuest(q) && !q.completedAt && (!q.startsOn || q.startsOn <= today));
}

// ---------- Reinos que crecen con los caminos (Nicolas, 2026-12-20; por áreas desde el 2026-12-23) ----------

/** Un camino visto desde los reinos: sus pasos superados y los que faltan. `scope` = ámbito de Project Zero. */
export interface PathRealm { goalId: string; title: string; scope?: string; built: { id: string; title: string; doneAt: number }[]; undone: string[]; open: boolean }

interface PzArea { id: string; parentId?: string | null }

/** Todos los caminos. De los descartados cuentan los pasos ya superados, no los que faltaban. */
export function pathRealmsFrom(goals: PzGoal[], steps: PzStep[], areas: PzArea[], now: number): PathRealm[] {
  const up = new Map(areas.map((a) => [a.id, a.parentId ?? null]));
  const rootOf = (id: string | null | undefined) => {
    let at = id ?? undefined;
    for (let i = 0; at && up.get(at) && i < 20; i++) at = up.get(at)!;
    return at;
  };
  return goals.filter((g) => g?.path).map((g) => {
    const own = steps.filter((x) => x.goalId === g.id).sort((a, b) => a.order - b.order);
    return {
      goalId: g.id, title: g.title, scope: rootOf(g.areaId), open: g.status !== 'descartada',
      built: own.filter((x) => x.done).map((x) => ({ id: x.id, title: x.title, doneAt: x.doneAt ?? now })),
      undone: own.filter((x) => !x.done).map((x) => x.id),
    };
  });
}

/** Área de un camino: la que elegiste o la propuesta. */
export function areaOfPath(s: Pick<GameState, 'pathAreas'>, p: Pick<PathRealm, 'goalId' | 'title' | 'scope'>): AreaId {
  const picked = s.pathAreas?.[p.goalId];
  return isArea(picked) ? picked : guessArea(p.title, p.scope);
}

/**
 * Los 6 reinos de la vida con sus 20 subreinos: cada paso superado es una construcción ya levantada en el área de su
 * camino (sin XP: el XP lo dan las prácticas). Deshacer un paso quita su construcción; si el camino se borró en
 * Project Zero, lo construido se queda. Los reinos por camino de antes se convierten sin perder construcciones.
 * Sin caminos no crea nada. Pura: solo toca reinos y construcciones de Project Zero, los tuyos no cambian.
 */
export function syncPathRealms(s: GameState, paths: PathRealm[], now: number): GameState {
  if (!paths.length) return s;
  const areaOf = new Map(paths.map((p) => [p.goalId, areaOfPath(s, p)]));

  // 1. Lo construido, cada cosa en su subreino.
  const steps = new Map(paths.flatMap((p) => p.built.map((b) => [BUILT_PREFIX + b.id, { ...b, home: areaKingdomId(areaOf.get(p.goalId)!) }] as const)));
  const undone = new Set(paths.flatMap((p) => p.undone.map((id) => BUILT_PREFIX + id)));
  // reinos por camino (formato de antes): adónde va lo que tuvieran
  const moved = new Map(s.kingdoms.filter((k) => k.sss?.goalId)
    .map((k) => [k.id, areaKingdomId(areaOf.get(k.sss!.goalId!) ?? guessArea(k.name))]));
  let changed = false;
  const quests: Quest[] = [];
  const have = new Set<string>();
  for (const q of s.quests) {
    if (undone.has(q.id)) { changed = true; continue; }
    const step = steps.get(q.id);
    if (step) have.add(q.id);
    const home = step?.home ?? (q.kingdomId ? moved.get(q.kingdomId) : undefined) ?? q.kingdomId;
    const title = step?.title ?? q.title;
    if (home === q.kingdomId && title === q.title) { quests.push(q); continue; }
    changed = true;
    quests.push({ ...q, title, kingdomId: home });
  }
  for (const [id, b] of steps) {
    if (have.has(id)) continue;
    changed = true;
    quests.push({ id, title: b.title, type: 'daily', impact: 'medio', kingdomId: b.home, createdAt: b.doneAt, completedAt: b.doneAt });
  }

  // 2. Los reinos y sus subreinos, siempre los mismos y en el mismo orden.
  let kingdoms = moved.size ? s.kingdoms.filter((k) => !moved.has(k.id)) : s.kingdoms;
  const put = (id: string, name: string, sss: NonNullable<Kingdom['sss']>, parentId?: string) => {
    const k = kingdoms.find((x) => x.id === id);
    if (k && k.name === name && k.parentId === parentId && k.sss?.left === sss.left) return;
    const next: Kingdom = { id, name, createdAt: k?.createdAt ?? now, sss, ...(parentId ? { parentId } : {}) };
    kingdoms = k ? kingdoms.map((x) => (x.id === id ? next : x)) : [...kingdoms, next];
  };
  for (const b of BLOCKS) {
    put(blockKingdomId(b.id), b.name, { block: b.id });
    for (const [area, name] of b.areas) {
      const left = paths.reduce((n, p) => n + (p.open && areaOf.get(p.goalId) === area ? p.undone.length : 0), 0);
      put(areaKingdomId(area), name, { area, left }, blockKingdomId(b.id));
    }
  }
  return kingdoms === s.kingdoms && !changed ? s : { ...s, kingdoms, quests: changed ? quests : s.quests };
}

/** Lleva un camino a otra área, con lo que ya construyó. */
export function movePath(s: GameState, goalId: string, area: AreaId, paths: PathRealm[], now: number): GameState {
  return syncPathRealms({ ...s, pathAreas: { ...s.pathAreas, [goalId]: area } }, paths, now);
}

// ---------- Lectura de Project Zero y sincronía ----------

interface PlanBits { goals: PzGoal[]; steps: PzStep[] }

// Caminos de «Ahora» leídos de Project Zero (para las ofertas de Hiperión).
let activeCache: ActivePath[] = [];
// Todos los caminos, para repartirlos en los reinos.
let realmCache: PathRealm[] = [];
let cacheVersion = 0;
const cacheListeners = new Set<() => void>();
function bump() { cacheVersion++; cacheListeners.forEach((f) => f()); }
const subscribeCache = (f: () => void) => { cacheListeners.add(f); return () => { cacheListeners.delete(f); }; };
/** Caminos de «Ahora» (vacío sin cuenta o sin Project Zero). */
export function useActivePaths(): ActivePath[] {
  useSyncExternalStore(subscribeCache, () => cacheVersion);
  return activeCache;
}
/** Todos los caminos (vacío sin cuenta, sin Project Zero o hasta leerlo). */
export function usePathRealms(): PathRealm[] {
  useSyncExternalStore(subscribeCache, () => cacheVersion);
  return realmCache;
}
let missing = false;
const AGAIN_MS = 5 * 60_000;

async function readPaths(userId: string, now: number): Promise<{ paths: ActivePath[]; realms: PathRealm[] } | null> {
  const [plan, act, tree] = await Promise.all([
    cloudClient().from('sss_plan').select('goals:plan->goals, steps:plan->steps').eq('user_id', userId).maybeSingle(),
    cloudClient().from('sss_today').select('goal_id, day').eq('user_id', userId).gte('day', dayKey(shiftDay(now, -ACTIVE_DAYS))),
    // subámbitos: solo ayudan a proponer el área; si fallan, se sigue sin ellos
    cloudClient().from('sss_tree').select('areas').eq('user_id', userId).maybeSingle(),
  ]);
  if (plan.error || act.error) {
    const m = plan.error?.message ?? act.error?.message ?? '';
    if (/sss_plan|sss_today|Could not find the table|does not exist/i.test(m)) missing = true;
    return null;
  }
  // sin plan en Project Zero: no hay caminos (y los que hubiera se cierran)
  const bits = (plan.data ?? {}) as unknown as Partial<PlanBits>;
  const practiced = ((act.data ?? []) as { goal_id: string; day: string }[]).map((r) => ({ goalId: r.goal_id, day: r.day }));
  const goals = Array.isArray(bits.goals) ? bits.goals : [], steps = Array.isArray(bits.steps) ? bits.steps : [];
  const areas = Array.isArray(tree.data?.areas) ? (tree.data.areas as PzArea[]) : [];
  return { paths: activePathsFrom(goals, steps, practiced, dayKey(now)), realms: pathRealmsFrom(goals, steps, areas, now) };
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
      readPaths(userId, Date.now()).then((read) => {
        if (!alive || !read) return;
        const { paths, realms } = read;
        activeCache = paths;
        realmCache = realms;
        bump();
        const g = ref.current;
        const both = (st: GameState) => syncPathRealms(syncPathQuests(st, paths, Date.now()), realms, Date.now());
        if (both(g.state) !== g.state) g.act(both);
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
