// Títulos (avatares), metas personales y sus revisiones. Los requisitos de cada título son iguales para todos
// (nivel global y hazañas); además, cada uno jura metas personales (dinero, peso, personas…) para el siguiente.
import type { GameState, Goal, QuestType, RitualAnswer } from './types';
import type { IconName } from './icon-data';
import { dayKey, habitStreakDays, totalXp, uid, xpForLevel } from './game';
import { defeatedBosses } from './bosses';
import { kingdomProgress } from './kingdoms';
import { isPathBuilding } from './areas';

/** Número con hasta un decimal: 22,5. */
export function formatNum(n: number): string {
  return n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
}

// ---------- Avatar ----------
// Para subir de avatar hay que cumplir TODOS sus requisitos. Diseño y ritmos estimados: docs/progresion-avatares.md.

export type AvatarRequirement =
  | { kind: 'globalLevel'; level: number }
  | { kind: 'deepWorkMinutes'; min: number }
  | { kind: 'questsCompleted'; min: number; type?: QuestType }
  | { kind: 'habitStreak'; days: number } // racha activa de cualquier hábito
  | { kind: 'goal'; goalId: string } // meta personal (Goal)
  | { kind: 'bossesDefeated'; min: number }
  | { kind: 'kingdomsCompleted'; min: number } // reinos con todas sus construcciones (mín. 3)
  | { kind: 'activeDays'; min: number } // días distintos con algo de XP
  | { kind: 'reflection'; avatarId: string; forms: number }; // vencer a tu Reflejo en la Arena (duel.ts)

export interface AvatarDef {
  id: string;
  name: string;
  icon: IconName;
  motto: string;
  requirements: AvatarRequirement[];
}

const lvl = (level: number): AvatarRequirement => ({ kind: 'globalLevel', level });

const feat = {
  dw: (hours: number): AvatarRequirement => ({ kind: 'deepWorkMinutes', min: hours * 60 }),
  streak: (days: number): AvatarRequirement => ({ kind: 'habitStreak', days }),
  bosses: (min: number): AvatarRequirement => ({ kind: 'bossesDefeated', min }),
  kingdoms: (min: number): AvatarRequirement => ({ kind: 'kingdomsCompleted', min }),
  days: (min: number): AvatarRequirement => ({ kind: 'activeDays', min }),
};

// Ids antiguos conservados (las metas personales se guardan por avatarId).
export const AVATARS: AvatarDef[] = [
  { id: 'aprendiz', name: 'Aprendiz', icon: 'wood-axe', motto: 'Todo imperio empezó con una sola piedra.', requirements: [] },
  { id: 'iniciado', name: 'Iniciado', icon: 'candle-light', motto: 'Has encendido la llama.', requirements: [lvl(3), feat.days(3)] },
  { id: 'disciplinado', name: 'Disciplinado', icon: 'round-shield', motto: 'La disciplina es tu escudo.', requirements: [lvl(5), feat.streak(7)] },
  { id: 'artifice', name: 'Artífice', icon: 'anvil', motto: 'Tus manos ya crean cosas reales.', requirements: [lvl(8), feat.dw(20)] },
  { id: 'arquitecto', name: 'Arquitecto', icon: 'drafting', motto: 'Piensas antes de construir.', requirements: [lvl(12), feat.dw(30), feat.kingdoms(1), feat.days(30)] },
  { id: 'cazador', name: 'Cazador de Bestias', icon: 'bowman', motto: 'Los monstruos ya te temen.', requirements: [lvl(16), feat.streak(14), feat.bosses(3)] },
  { id: 'forjador', name: 'Forjador', icon: 'anvil-impact', motto: 'Forjas tu carácter cada día.', requirements: [lvl(20), feat.dw(50)] },
  { id: 'fundador', name: 'Fundador', icon: 'castle', motto: 'Has levantado reinos de la nada.', requirements: [lvl(25), feat.dw(80), feat.kingdoms(3), feat.streak(21)] },
  { id: 'titan', name: 'Titán', icon: 'lightning-helix', motto: 'Caminas entre dioses.', requirements: [lvl(32), feat.dw(120), feat.bosses(10), feat.streak(30)] },
  { id: 'prime', name: 'Excelsior', icon: 'rising-star', motto: 'Siempre más alto.', requirements: [lvl(40), feat.dw(200), feat.days(300)] },
];

/**
 * Formas de tu Reflejo que hay que vencer para llegar a ese título: 1 al principio, 3 desde Cazador de Bestias.
 * Aprendiz e Iniciado van antes de la Arena (nivel 5) y no lo piden.
 */
export const formsFor = (index: number): number => (index < 2 ? 0 : index === 2 ? 1 : index < 5 ? 2 : 3);

/** Requisitos fijos del avatar + su Reflejo + metas personales asignadas a él. */
export function avatarRequirements(s: GameState, avatar: AvatarDef): AvatarRequirement[] {
  const forms = formsFor(AVATARS.indexOf(avatar));
  const goals = s.goals.filter((g) => g.avatarId === avatar.id).map((g): AvatarRequirement => ({ kind: 'goal', goalId: g.id }));
  return [...avatar.requirements, ...(forms ? [{ kind: 'reflection' as const, avatarId: avatar.id, forms }] : []), ...goals];
}

/** Progreso de una meta de start a target (sirve para subir o bajar, p. ej. peso). */
export function goalProgress(g: { start: number; target: number; current: number }): number {
  if (g.target === g.start) return g.current === g.target ? 1 : 0;
  return Math.max(0, Math.min(1, (g.current - g.start) / (g.target - g.start)));
}

export interface RequirementStatus {
  met: boolean;
  progress: number; // 0..1
  label: string;
}


export function requirementStatus(s: GameState, req: AvatarRequirement, now: number): RequirementStatus {
  const check = (value: number, min: number, label: string): RequirementStatus => ({
    met: value >= min,
    progress: min <= 0 ? 1 : Math.min(1, value / min),
    label,
  });
  switch (req.kind) {
    case 'globalLevel':
      return check(totalXp(s), xpForLevel(req.level), `Nivel global ${req.level}`);
    case 'deepWorkMinutes':
      return check(s.sessions.reduce((n, x) => n + x.minutes, 0), req.min, req.min % 60 ? `${req.min} min de Deep Work` : `${req.min / 60} h de Deep Work`);
    case 'questsCompleted': {
      const done = s.quests.filter((q) => q.completedAt && !isPathBuilding(q) && (!req.type || q.type === req.type)).length;
      return check(done, req.min, `${req.min} misiones completadas`);
    }
    case 'habitStreak': {
      const best = s.habits.reduce((m, h) => Math.max(m, habitStreakDays(s, h.id, now)), 0); // semanales: semanas × 7
      return check(best, req.days, `Racha de ${req.days} días en un hábito`);
    }
    case 'bossesDefeated':
      return check(defeatedBosses(s, now).length, req.min, `${req.min} ${req.min === 1 ? 'boss derrotado' : 'bosses derrotados'}`);
    case 'kingdomsCompleted': {
      const done = s.kingdoms.filter((k) => {
        const p = kingdomProgress(s, k.id);
        return p.complete && p.total >= 3;
      }).length;
      return check(done, req.min, `${req.min} ${req.min === 1 ? 'reino completado' : 'reinos completados'} (mín. 3 construcciones)`);
    }
    case 'activeDays':
      return check(new Set(s.xp.map((t) => dayKey(t.at))).size, req.min, `${req.min} días con progreso`);
    case 'reflection': {
      const won = (s.duels ?? []).filter((d) => d.kind === 'reflejo' && d.avatarId === req.avatarId && d.result?.won).length;
      return check(won, req.forms, req.forms === 1 ? 'Vence a tu Reflejo en la Arena' : `Vence a tu Reflejo en la Arena (${Math.min(won, req.forms)} de ${req.forms} formas)`);
    }
    case 'goal': {
      const g = s.goals.find((x) => x.id === req.goalId);
      if (!g) return { met: true, progress: 1, label: 'Meta borrada' };
      const p = goalProgress(g);
      return { met: p >= 1, progress: p, label: `${g.name}: ${formatNum(g.current)} / ${formatNum(g.target)}${g.unit ? ` ${g.unit}` : ''}` };
    }
  }
}

export function isAvatarUnlocked(s: GameState, avatar: AvatarDef, now: number): boolean {
  return avatarRequirements(s, avatar).every((r) => requirementStatus(s, r, now).met);
}

/** Avatares alcanzados con la regla antigua (automática): para partidas anteriores a los rituales. */
function legacyIndex(s: GameState, now: number): number {
  let i = 0;
  // El Reflejo no cuenta aquí: estas partidas son de antes de que existiera.
  const ok = (a: AvatarDef) => avatarRequirements(s, a).every((r) => r.kind === 'reflection' || requirementStatus(s, r, now).met);
  while (i + 1 < AVATARS.length && ok(AVATARS[i + 1])) i++;
  return i;
}

/**
 * Avatar actual: el último al que has ascendido con su ritual (en orden, sin saltos).
 * `ready`: cumples los requisitos del siguiente y Hiperión te espera para el ritual.
 * Progreso hacia el siguiente: media del progreso de sus requisitos.
 */
export function avatarInfo(s: GameState, now: number) {
  let i = 0;
  if (s.ascended) while (i + 1 < AVATARS.length && s.ascended.includes(AVATARS[i + 1].id)) i++;
  else i = legacyIndex(s, now);
  const current = AVATARS[i];
  const next = AVATARS[i + 1] ?? null;
  const requirements = next ? avatarRequirements(s, next).map((r) => requirementStatus(s, r, now)) : [];
  const progress = !next ? 1 : requirements.length ? requirements.reduce((n, r) => n + r.progress, 0) / requirements.length : 1;
  const met = requirements.filter((r) => r.met).length;
  return { index: i, current, next, progress, requirements, met, ready: !!next && met === requirements.length };
}

/** Congela el avatar de las partidas anteriores a los rituales, para que no lo pierdan ni asciendan solas. */
export function ensureAscended(s: GameState, now: number): GameState {
  if (s.ascended || !s.profile) return s;
  return { ...s, ascended: AVATARS.slice(1, legacyIndex(s, now) + 1).map((a) => a.id) };
}

/** Termina el ritual: guarda las respuestas, asciende al avatar y añade los objetivos que hayas jurado. */
export function completeRitual(
  s: GameState, avatarId: string,
  r: { answers: RitualAnswer[]; oath: string; goals?: { name: string; unit: string; start: number; target: number; avatarId: string; deadline?: number }[] },
  now: number,
): GameState {
  let next: GameState = {
    ...s,
    ascended: [...new Set([...(ensureAscended(s, now).ascended ?? []), avatarId])],
    rituals: [...(s.rituals ?? []), { avatarId, at: now, answers: r.answers, oath: r.oath }],
  };
  for (const g of r.goals ?? []) next = addGoal(next, g, now);
  return next;
}

// ---------- Metas ----------

export function addGoal(
  s: GameState, g: { name: string; unit: string; start: number; target: number; avatarId: string; deadline?: number }, now: number,
): GameState {
  const goal: Goal = { ...g, name: g.name.trim(), unit: g.unit.trim(), current: g.start, id: uid(), createdAt: now };
  return { ...s, goals: [...s.goals, goal] };
}

export function updateGoal(s: GameState, id: string, current: number): GameState {
  return { ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, current } : g)) };
}

export function deleteGoal(s: GameState, id: string): GameState {
  return { ...s, goals: s.goals.filter((g) => g.id !== id) };
}

// ---------- Revisiones de los objetivos con fecha ----------

const DAY = 86_400_000;

/** Días de revisión de un grupo de objetivos: cada 30 días y el último día del plazo. */
export function reviewDays(goals: Goal[]): number[] {
  const created = goals[0].createdAt;
  const total = Math.max(1, Math.round((Math.max(...goals.map((g) => g.deadline ?? created)) - created) / DAY));
  const days: number[] = [];
  for (let d = 30; d < total; d += 30) days.push(d);
  days.push(total);
  return days;
}

export interface DueReview {
  batch: number;
  day: number;
  final: boolean;
  goals: Goal[];
}

/** Revisión pendiente más antigua: la última parada alcanzada de un grupo que aún no se ha revisado. */
export function dueReview(s: GameState, now: number): DueReview | null {
  const batches = new Map<number, Goal[]>();
  for (const g of s.goals) if (g.deadline) batches.set(g.createdAt, [...(batches.get(g.createdAt) ?? []), g]);
  for (const [batch, goals] of [...batches].sort((a, b) => a[0] - b[0])) {
    const elapsed = Math.floor((now - batch) / DAY);
    const days = reviewDays(goals);
    const reached = days.filter((d) => d <= elapsed).at(-1);
    if (reached === undefined) continue;
    const done = (s.reviews ?? []).some((r) => r.batch === batch && r.day >= reached);
    if (!done) return { batch, day: reached, final: reached === days.at(-1), goals };
  }
  return null;
}

export function recordReview(s: GameState, batch: number, day: number, note: string, now: number): GameState {
  return { ...s, reviews: [...(s.reviews ?? []), { batch, day, at: now, note: note.trim() }] };
}

/** Renegociar: más plazo para un objetivo. */
export function extendGoal(s: GameState, id: string, days: number): GameState {
  return { ...s, goals: s.goals.map((g) => (g.id === id && g.deadline ? { ...g, deadline: g.deadline + days * DAY } : g)) };
}

/** Renegociar: otra meta para el mismo objetivo. */
export function setGoalTarget(s: GameState, id: string, target: number): GameState {
  return { ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, target } : g)) };
}
