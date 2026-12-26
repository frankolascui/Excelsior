// Gremios (V2): retos de gremio con la regla del 30 %, recompensas y conexión con Supabase (docs/supabase-gremios.sql).
import { useSyncExternalStore } from 'react';
import type { IconName } from './icon-data';
import type { GameState, XPTransaction } from './types';
import { shiftDay, uid } from './game';
import { addTrophy, MVP_TITLE } from './trophies';
import { canFoundGuild, GUILD_FOUND_LEVEL } from './unlocks';
import { ADMIN } from './admin';
import { ADMIN_READONLY_MSG, adminReadOnly, cloudClient, getUserId } from './cloud';
import type { PublicProfile } from './social';

// ---------- Retos ----------

export const GUILD_MAX = 8;
export const CAP_SHARE = 0.3;
const DAY = 86_400_000;

export type Metric = 'deep' | 'habits' | 'xp';
export const METRIC_LABEL: Record<Metric, string> = { deep: 'Deep Work', habits: 'Hábitos', xp: 'XP' };

export interface ChallengeTemplate {
  id: string;
  kind: 'mision' | 'jefe';
  name: string;
  icon: IconName;
  lore: string;
  days: number;
  /** Meta por miembro del gremio (minutos de Deep Work, hábitos, XP); la total se multiplica por los miembros. */
  per: Partial<Record<Metric, number>>;
  /** Meta mínima total, para que con pocos miembros no sea un paseo. */
  min?: Partial<Record<Metric, number>>;
  /** Fracción de miembros que deben aportar algo (jefes que obligan a cooperar). */
  participation?: number;
  /** Recompensa para cada miembro que aportó: XP personal (sube tu nivel social) y XP del gremio. */
  reward: number;
  guildXp: number;
  /** Jefes: sprite de la Arena que lo representa. */
  art?: string;
  /** Jefes: sobrenombre épico sobre su nombre. */
  epithet?: string;
  /** Nivel de gremio necesario para aceptarlo. */
  minLevel?: number;
  /** Jefes: título que gana cada miembro que aportó al vencerlo. */
  title?: string;
}

export const CHALLENGES: ChallengeTemplate[] = [
  {
    id: 'cien-minutos', kind: 'mision', name: 'Los 100 minutos', icon: 'hourglass', days: 7,
    lore: 'El calentamiento de todo gremio: minutos de foco entre todos esta semana.',
    per: { deep: 30 }, min: { deep: 100 }, reward: 40, guildXp: 50,
  },
  {
    id: 'pacto-habitos', kind: 'mision', name: 'Pacto de los Hábitos', icon: 'linked-rings', days: 7,
    lore: 'Un eslabón por cada hábito cumplido. La cadena la forjáis todos.',
    per: { habits: 5 }, min: { habits: 12 }, reward: 40, guildXp: 50,
  },
  {
    id: 'forja-comun', kind: 'mision', name: 'La Forja Común', icon: 'anvil-impact', days: 7,
    lore: 'Todo el XP que ganéis alimenta la misma fragua.',
    per: { xp: 250 }, min: { xp: 600 }, reward: 50, guildXp: 60,
  },
  {
    id: 'dragon', kind: 'jefe', name: 'El Dragón de la Procrastinación', icon: 'dragon-head', days: 7,
    epithet: 'Guardián del tesoro de mañana',
    lore: 'Duerme sobre todo lo que dejáis para mañana. Solo cae con horas de foco real.',
    per: { deep: 480 }, min: { deep: 960 }, participation: 0.5, reward: 120, guildXp: 150, art: 'tifon', title: 'Matadragones',
  },
  {
    id: 'hidra-rota', kind: 'jefe', name: 'La Hidra del Hábito Roto', icon: 'hydra', days: 7,
    epithet: 'La que renace de cada excusa',
    lore: 'Cada hábito que se rompe le hace crecer otra cabeza. Foco y constancia a la vez.',
    per: { deep: 240, habits: 6 }, min: { deep: 600, habits: 15 }, participation: 0.75, reward: 150, guildXp: 200, art: 'hidra', title: 'Cazahidras',
  },
  {
    id: 'titan-olvido', kind: 'jefe', name: 'El Titán del Olvido', icon: 'rock-golem', days: 14,
    epithet: 'El asedio de las dos semanas',
    lore: 'Dos semanas de asedio. Nadie lo vence solo; nadie se queda mirando.',
    per: { deep: 720, habits: 10, xp: 600 }, min: { deep: 1800, habits: 30, xp: 1500 }, participation: 1, reward: 300, guildXp: 400, art: 'cronos', title: 'Rompetitanes',
  },
  {
    id: 'remolino', kind: 'jefe', name: 'El Remolino del Scroll', icon: 'whirlpool', days: 7, minLevel: 3,
    epithet: 'El que se traga las tardes',
    lore: 'Gira bajo cada pantalla y arrastra al fondo las horas perdidas. Solo lo calma el foco de muchos a la vez.',
    per: { deep: 360, xp: 200 }, min: { deep: 900, xp: 500 }, participation: 0.75, reward: 180, guildXp: 250, art: 'escila', title: 'Domador del Remolino',
  },
  {
    id: 'senor-excusas', kind: 'jefe', name: 'El Señor de las Excusas', icon: 'skull', days: 14, minLevel: 5,
    epithet: 'Rey de las sombras de mañana',
    lore: 'Gobierna todo lo que no hiciste «por una buena razón». Dos semanas sin excusas, todos a una.',
    per: { deep: 900, habits: 12, xp: 800 }, min: { deep: 2400, habits: 36, xp: 2000 }, participation: 1, reward: 400, guildXp: 500, art: 'hades', title: 'Sin Excusas',
  },
];

export const challengeTemplate = (id: string) => CHALLENGES.find((c) => c.id === id);

export interface Goal {
  deep?: number;
  habits?: number;
  xp?: number;
  minParticipants: number;
  /** Parte máxima de la meta que cuenta de un solo miembro. */
  cap: number;
}

/**
 * Meta de un reto para un gremio de `members` miembros.
 * El tope es el 30 % de la meta; con menos de 4 miembros sería imposible ganar, así que sube a partes iguales (1/n).
 */
export function buildGoal(t: ChallengeTemplate, members: number): Goal {
  const n = Math.max(1, members);
  const goal: Goal = { minParticipants: Math.max(1, Math.ceil(n * (t.participation ?? 0))), cap: Math.max(CAP_SHARE, 1 / n) };
  for (const m of Object.keys(t.per) as Metric[]) goal[m] = Math.max(t.per[m]! * n, t.min?.[m] ?? 0);
  return goal;
}

export interface Contribution {
  user_id: string;
  deep: number;
  habits: number;
  xp: number;
  /** Desde cuándo era miembro quien aporta (lo pone el servidor: supabase-gremios-3.sql). */
  member_since?: string | null;
}

/**
 * Ventana que cuenta para mi aportación: desde que empezó el encargo o desde que entré en el gremio (lo más tarde)
 * hasta que acaba. Lo hecho antes de entrar no cuenta (el servidor aplica la misma regla).
 */
export function contributionWindow(c: Pick<ChallengeRow, 'starts_at' | 'ends_at'>, joinedAt?: string | null): [number, number] {
  const start = Date.parse(c.starts_at);
  const joined = joinedAt ? Date.parse(joinedAt) : NaN;
  return [Number.isFinite(joined) ? Math.max(start, joined) : start, Date.parse(c.ends_at)];
}

/**
 * Aportes que cuentan para ganar (igual que guild_check_victory): los de quien sigue en el gremio y los de quien
 * ya estaba al empezar el encargo. Quien entra a mitad, aporta y se va deja de contar.
 */
export function countedContributions<T extends Contribution>(c: Pick<ChallengeRow, 'starts_at'>, rows: T[], memberIds: Iterable<string>): T[] {
  const members = new Set(memberIds);
  const start = Date.parse(c.starts_at);
  return rows.filter((x) => members.has(x.user_id) || !x.member_since || Date.parse(x.member_since) <= start);
}

/** Lo que has hecho entre dos fechas: minutos de foco, hábitos cumplidos y XP (sin contar recompensas de gremio). */
export function contributionFor(s: GameState, from: number, to: number): Omit<Contribution, 'user_id'> {
  const inside = (t: number) => t >= from && t < to;
  return {
    deep: Math.floor(s.sessions.filter((x) => inside(x.endedAt)).reduce((n, x) => n + x.minutes, 0)),
    habits: s.habitCompletions.filter((c) => inside(c.at)).length,
    xp: Math.floor(s.xp.filter((t) => inside(t.at) && t.source !== 'guild' && t.source !== 'admin').reduce((n, t) => n + t.amount, 0)),
  };
}

export interface MetricProgress {
  metric: Metric;
  goal: number;
  cap: number; // máximo que cuenta por persona
  real: number;
  counted: number;
  done: boolean;
}

/** Progreso del reto: cada miembro cuenta como mucho el tope; se gana con todas las metas y los participantes mínimos. */
export function challengeProgress(goal: Goal, contributions: Contribution[]) {
  const metrics = (['deep', 'habits', 'xp'] as Metric[]).filter((m) => goal[m]);
  const per: MetricProgress[] = metrics.map((m) => {
    const total = goal[m]!;
    const cap = Math.ceil(total * goal.cap);
    const real = contributions.reduce((n, c) => n + (c[m] ?? 0), 0);
    const counted = Math.min(total, contributions.reduce((n, c) => n + Math.min(c[m] ?? 0, cap), 0));
    return { metric: m, goal: total, cap, real, counted, done: counted >= total };
  });
  const participants = contributions.filter((c) => metrics.some((m) => (c[m] ?? 0) > 0)).length;
  const fraction = per.length ? per.reduce((n, p) => n + Math.min(1, p.counted / p.goal), 0) / per.length : 0;
  return { per, participants, fraction, won: per.every((p) => p.done) && participants >= goal.minParticipants };
}

/** Parte de cada miembro (lo que le cuenta) sobre la meta, y si ya llegó al tope. */
export function memberShare(goal: Goal, c: Contribution) {
  return (['deep', 'habits', 'xp'] as Metric[]).filter((m) => goal[m]).map((m) => {
    const cap = Math.ceil(goal[m]! * goal.cap);
    return { metric: m, real: c[m] ?? 0, counted: Math.min(c[m] ?? 0, cap), cap, capped: (c[m] ?? 0) >= cap };
  });
}

/** Lo que te toca entre ayer y hoy para que el encargo llegue: lo que falta (sin contar lo tuyo de estos 2 días), entre los que sois y los pares de días que quedan. */
export function twoDayShare(s: GameState, c: Pick<ChallengeRow, 'goal' | 'starts_at' | 'ends_at'>, contribs: Contribution[], members: number, now: number) {
  const from = Math.max(new Date(c.starts_at).getTime(), new Date(shiftDay(now, -1)).setHours(0, 0, 0, 0));
  const rows = { deep: 0, habits: 0, xp: 0 };
  for (const x of s.sessions) if (x.endedAt >= from) rows.deep += x.minutes;
  for (const x of s.habitCompletions) if (x.at >= from) rows.habits += 1;
  for (const x of s.xp) if (x.at >= from) rows.xp += x.amount;
  const pairs = Math.max(1, Math.ceil((new Date(c.ends_at).getTime() - from) / (2 * 86_400_000)));
  return challengeProgress(c.goal, contribs).per.filter((p) => !p.done).map((p) => {
    const have = Math.max(0, Math.round(rows[p.metric]));
    const need = Math.min(p.cap, Math.max(1, Math.ceil((p.goal - p.counted + Math.min(have, p.counted)) / Math.max(1, members) / pairs)));
    return { metric: p.metric, have, need };
  });
}

/** Nivel del gremio: 100·L·(L−1)/2 XP de gremio para el nivel L. */
export function guildLevel(xp: number) {
  const req = (l: number) => 50 * l * (l - 1);
  let level = 1;
  while (req(level + 1) <= xp) level++;
  return { level, progress: (xp - req(level)) / (req(level + 1) - req(level)), next: req(level + 1) };
}

export interface ChallengeRow {
  id: string;
  guild_id: string;
  template: string;
  goal: Goal;
  starts_at: string;
  ends_at: string;
  completed_at: string | null;
  created_by: string;
  /** Quien más aportó a la meta (lo elige el servidor al ganar). */
  mvp?: string | null;
}

export type ChallengeState = 'active' | 'won' | 'lost';
export function challengeState(c: ChallengeRow, now: number): ChallengeState {
  if (c.completed_at) return 'won';
  return Date.parse(c.ends_at) > now ? 'active' : 'lost';
}

/** XP de gremio acumulado: el de cada reto ganado. */
export function guildXpFrom(challenges: ChallengeRow[]): number {
  return challenges.filter((c) => c.completed_at).reduce((n, c) => n + (challengeTemplate(c.template)?.guildXp ?? 0), 0);
}

/** Monedas extra para el MVP de un encargo: la mitad de la recompensa en XP. */
export const mvpCoins = (t: ChallengeTemplate) => Math.round(t.reward / 2);

/**
 * Cobra la recompensa de un reto ganado (una sola vez por reto): XP (sube el nivel social), el estandarte del encargo
 * (con título si era un jefe) y, si fuiste el MVP, su trofeo con monedas extra.
 */
export function claimReward(s: GameState, c: ChallengeRow, now: number, who: { me?: string | null; guild?: string } = {}): GameState {
  const t = challengeTemplate(c.template);
  if (!t || !c.completed_at || (s.guildClaims ?? []).includes(c.id)) return s;
  const tx: XPTransaction = {
    id: uid(), at: now, amount: t.reward, source: 'guild', sourceId: c.id, label: `Gremio: ${t.name}`,
  };
  let next: GameState = { ...s, xp: [...s.xp, tx], guildClaims: [...(s.guildClaims ?? []), c.id] };
  next = addTrophy(next, { kind: 'guild', sourceId: c.id, name: t.name, icon: t.icon, at: now, detail: who.guild, title: t.title });
  if (who.me && c.mvp === who.me) {
    next = addTrophy(next, { kind: 'mvp', sourceId: c.id, name: `MVP · ${t.name}`, icon: 'medal', at: now, detail: who.guild, coins: mvpCoins(t), title: MVP_TITLE });
  }
  return next;
}

export const EMBLEMS: IconName[] = ['round-shield', 'crossed-swords', 'dragon-head', 'lion', 'eagle', 'wolf', 'flame', 'lightning-helix', 'moon-emblem', 'crown', 'bow-arrow', 'pointy-sword'];
export const EMBLEM_NAME: Partial<Record<IconName, string>> = {
  'round-shield': 'Escudo', 'crossed-swords': 'Espadas', 'dragon-head': 'Dragón', lion: 'León', eagle: 'Águila', wolf: 'Lobo', flame: 'Llama',
  'lightning-helix': 'Rayo', 'moon-emblem': 'Luna', crown: 'Corona', 'bow-arrow': 'Arco', 'pointy-sword': 'Daga',
};

// ---------- Estado compartido ----------

export interface Guild {
  id: string;
  name: string;
  emblem: string;
  motto: string;
  owner: string;
  created_at: string;
}
export type Role = 'officer' | 'member';
export interface Member { user_id: string; guild_id: string; joined_at: string; role?: Role }
export type Rank = 'leader' | 'officer' | 'member';
export const OFFICER_MAX = 2;
export const RANK_LABEL: Record<Rank, { name: string; icon: IconName }> = {
  leader: { name: 'Líder', icon: 'crown' as IconName },
  officer: { name: 'Colíder', icon: 'crossed-swords' as IconName },
  member: { name: 'Miembro', icon: 'round-shield' as IconName },
};

/** Rango de un miembro: el líder es el dueño del gremio; los demás, colíder o miembro. */
export function rankOf(owner: string | undefined, m: Pick<Member, 'user_id' | 'role'>): Rank {
  return m.user_id === owner ? 'leader' : m.role === 'officer' ? 'officer' : 'member';
}

/** Líder y colíderes aceptan encargos e invitan. */
export const canCommand = (rank: Rank | null) => rank === 'leader' || rank === 'officer';

/** ¿Puede `actor` expulsar a `target`? El líder a cualquiera; un colíder, solo a miembros. */
export function canKick(actor: Rank | null, target: Rank): boolean {
  return actor === 'leader' ? target !== 'leader' : actor === 'officer' && target === 'member';
}

/** Quién hereda el gremio si se va el líder: el colíder más antiguo y, si no hay, el miembro más antiguo. */
export function successor(owner: string, members: Member[]): Member | undefined {
  const rest = members.filter((m) => m.user_id !== owner).sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  return rest.find((m) => m.role === 'officer') ?? rest[0];
}

const RANK_ORDER: Record<Rank, number> = { leader: 0, officer: 1, member: 2 };
/** Miembros por rango y, dentro de cada rango, por antigüedad. */
export function byRank(owner: string | undefined, members: Member[]): Member[] {
  return [...members].sort((a, b) => RANK_ORDER[rankOf(owner, a)] - RANK_ORDER[rankOf(owner, b)] || a.joined_at.localeCompare(b.joined_at));
}
export interface Invite { guild_id: string; user_id: string; invited_by: string; created_at: string }

/** Entrada de la crónica del gremio (la escribe el servidor; la app solo escribe ánimos). */
export type GuildEventKind = 'join' | 'leave' | 'kick' | 'promote' | 'demote' | 'leader' | 'start' | 'victory' | 'cheer';
export interface GuildEvent {
  id: number;
  kind: GuildEventKind;
  actor: string | null;
  target: string | null;
  data: { template?: string; challenge?: string };
  day: string;
  created_at: string;
}

/**
 * Crónica lista para mostrar: sin el «deja de ser colíder» que acompaña a un cambio de líder
 * (al heredar, el colíder pasa a líder y deja su rango en el mismo momento).
 */
export function chronicle(events: GuildEvent[]): GuildEvent[] {
  const near = (a: GuildEvent, b: GuildEvent) => Math.abs(Date.parse(a.created_at) - Date.parse(b.created_at)) < 60_000;
  return events.filter((e) => !(e.kind === 'demote' && events.some((l) => l.kind === 'leader' && l.target === e.target && near(l, e))));
}

/** ¿Has animado hoy (día del servidor) a este compañero? */
export const cheeredToday = (events: GuildEvent[], me: string, target: string, day: string) =>
  events.some((e) => e.kind === 'cheer' && e.actor === me && e.target === target && e.day === day);

/** Ánimos recibidos por cada miembro en los últimos 7 días. */
export function cheersReceived(events: GuildEvent[], now: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) if (e.kind === 'cheer' && e.target && now - Date.parse(e.created_at) < 7 * DAY) out[e.target] = (out[e.target] ?? 0) + 1;
  return out;
}

interface GuildState {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  guild: Guild | null;
  members: Member[];
  people: Record<string, PublicProfile>;
  invites: (Invite & { guild?: Guild; from?: PublicProfile })[]; // las que te han hecho
  sent: Invite[]; // las que ha hecho tu gremio
  challenges: ChallengeRow[];
  contributions: (Contribution & { challenge_id: string })[];
  events: GuildEvent[];
}
const empty: GuildState = { loaded: false, loading: false, error: null, guild: null, members: [], people: {}, invites: [], sent: [], challenges: [], contributions: [], events: [] };
let gs: GuildState = empty;
const listeners = new Set<() => void>();
function set(patch: Partial<GuildState>) {
  gs = { ...gs, ...patch };
  listeners.forEach((l) => l());
}
export function useGuild(): GuildState {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => gs);
}
const myJoinedAt = () => gs.members.find((m) => m.user_id === getUserId())?.joined_at ?? null;
export const activeChallenge = (now: number) => gs.challenges.find((c) => challengeState(c, now) === 'active') ?? null;

const PROFILE = 'user_id, tag, name, bio, photo, level, xp, avatar_index, avatar_name, stats';

function describe(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (m === ADMIN_READONLY_MSG) return m;
  if (/fetch|network|load failed/i.test(m)) return 'No se pudo conectar con el servidor.';
  if (/lleno/i.test(m)) return 'El gremio está lleno (8 miembros).';
  if (/ya hay un encargo|nivel de gremio|encargo ya termin/i.test(m)) return m.replace(/^.*?(Ya hay|Este jefe|El encargo)/, '$1') + '.';
  if (/guild|does not exist|schema cache|function/i.test(m)) return 'Falta preparar la base de datos de gremios (docs/supabase-gremios.sql y supabase-gremios-2.sql).';
  return `Algo falló con el gremio. (${m})`;
}

async function profiles(ids: string[]): Promise<Record<string, PublicProfile>> {
  if (!ids.length) return {};
  const { data, error } = await cloudClient().from('profiles').select(PROFILE).in('user_id', ids);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((p) => [p.user_id, p as PublicProfile]));
}

/** Carga tu gremio (o tus invitaciones si no tienes) y sube tu aportación al reto activo. */
export async function refreshGuild(s: GameState, now = Date.now()): Promise<void> {
  const me = getUserId();
  if (!me) return;
  set({ loading: true, error: null });
  try {
    const db = cloudClient();
    const { data: mine, error } = await db.from('guild_members').select('user_id, guild_id, joined_at, role').eq('user_id', me).maybeSingle();
    if (error) throw error;
    if (!mine) {
      const { data: inv, error: e2 } = await db.from('guild_invites').select('guild_id, user_id, invited_by, created_at').eq('user_id', me);
      if (e2) throw e2;
      const gids = [...new Set((inv ?? []).map((i) => i.guild_id))];
      const { data: gl, error: e3 } = gids.length ? await db.from('guilds').select('*').in('id', gids) : { data: [], error: null };
      if (e3) throw e3;
      const from = await profiles([...new Set((inv ?? []).map((i) => i.invited_by))]);
      const invites = (inv ?? []).map((i) => ({ ...i, guild: (gl ?? []).find((g) => g.id === i.guild_id) as Guild | undefined, from: from[i.invited_by] }));
      set({ ...empty, loaded: true, invites });
      return;
    }
    const gid = mine.guild_id;
    const [{ data: guild, error: e4 }, { data: members, error: e5 }, { data: sent, error: e6 }, { data: ch, error: e7 }] = await Promise.all([
      db.from('guilds').select('*').eq('id', gid).single(),
      db.from('guild_members').select('user_id, guild_id, joined_at, role').eq('guild_id', gid),
      db.from('guild_invites').select('guild_id, user_id, invited_by, created_at').eq('guild_id', gid),
      db.from('guild_challenges').select('*').eq('guild_id', gid).order('starts_at', { ascending: false }).limit(20),
    ]);
    const err = e4 ?? e5 ?? e6 ?? e7;
    if (err) throw err;
    const challenges = (ch ?? []) as ChallengeRow[];
    const active = challenges.find((c) => challengeState(c, now) === 'active');
    // Si falla la subida de mi aportación, el gremio se muestra igual y el fallo se enseña (antes se perdía en silencio).
    let reportError: string | null = null;
    // Mi fecha de entrada hace falta para calcular mi aportación (lo de antes de entrar no cuenta).
    gs = { ...gs, members: (members ?? []) as Member[] };
    if (active) await reportContribution(s, active).catch((e) => { reportError = `No se pudo subir tu aportación. ${describe(e)}`; });
    const { data: contribs, error: e8 } = challenges.length
      ? await db.from('guild_contributions').select('*').in('challenge_id', challenges.map((c) => c.id))
      : { data: [], error: null };
    if (e8) throw e8;
    // Crónica: si aún no existe la tabla (falta supabase-gremios-2.sql), el gremio funciona sin ella.
    const { data: ev } = await db.from('guild_events').select('id, kind, actor, target, data, day, created_at').eq('guild_id', gid).order('created_at', { ascending: false }).limit(40);
    const events = (ev ?? []) as GuildEvent[];
    const ids = [...new Set([...(members ?? []).map((m) => m.user_id), ...(sent ?? []).map((i) => i.user_id), ...events.flatMap((e) => [e.actor, e.target]).filter((x): x is string => !!x)])];
    const people = await profiles(ids);
    set({
      loaded: true, loading: false, guild: guild as Guild, members: (members ?? []) as Member[], people, invites: [],
      sent: (sent ?? []) as Invite[], challenges, contributions: (contribs ?? []) as GuildState['contributions'], events,
      error: reportError,
    });
    // Si con lo subido ya se ha ganado, se marca para todo el gremio.
    if (active) {
      const rows = gs.contributions.filter((c) => c.challenge_id === active.id);
      const p = challengeProgress(active.goal, countedContributions(active, rows, gs.members.map((m) => m.user_id)));
      if (p.won) await finishChallenge(active.id);
    }
  } catch (e) {
    set({ loaded: true, loading: false, error: describe(e) });
  }
}

// Encargos en los que ya existe mi fila de aportes (en esta sesión): a partir de ahí solo se actualiza.
const reported = new Set<string>();

/**
 * Sube mi aportación. No usa upsert: el servidor solo deja actualizar deep, habits, xp y updated_at
 * (supabase-gremios-2.sql), y un upsert intenta escribir también la clave. Primero alta; si ya existía, actualización.
 */
async function reportContribution(s: GameState, c: ChallengeRow) {
  const me = getUserId();
  if (!me || adminReadOnly()) return; // la partida de pruebas no aporta al gremio real
  const db = cloudClient();
  const mine = { ...contributionFor(s, ...contributionWindow(c, myJoinedAt())), updated_at: new Date().toISOString() };
  if (!reported.has(c.id)) {
    const { error } = await db.from('guild_contributions').insert({ challenge_id: c.id, user_id: me, ...mine });
    reported.add(c.id);
    if (!error) return;
    if ((error as { code?: string }).code !== '23505') { reported.delete(c.id); throw error; }
  }
  const { error } = await db.from('guild_contributions').update(mine).eq('challenge_id', c.id).eq('user_id', me);
  if (error) throw error;
}

/** Pide al servidor que compruebe la victoria: él recalcula la regla del 30 %, la marca y elige al MVP. */
async function finishChallenge(id: string) {
  if (adminReadOnly()) return;
  const db = cloudClient();
  const { data: won, error } = await db.rpc('guild_check_victory', { c: id });
  if (error || !won) return;
  const { data } = await db.from('guild_challenges').select('*').eq('id', id).maybeSingle();
  if (data) set({ challenges: gs.challenges.map((c) => (c.id === id ? (data as ChallengeRow) : c)) });
}

let reportTimer: number | undefined;
let lastReport = '';
/** Tras cada cambio de la partida: si hay reto activo, sube tu aportación (agrupando cambios seguidos). */
export function scheduleGuildReport(s: GameState) {
  const c = activeChallenge(Date.now());
  if (adminReadOnly() || !getUserId() || !c) return;
  const key = `${c.id}:${JSON.stringify(contributionFor(s, ...contributionWindow(c, myJoinedAt())))}`;
  if (key === lastReport) return;
  clearTimeout(reportTimer);
  reportTimer = window.setTimeout(() => { lastReport = key; void refreshGuild(s); }, 4000);
}

async function run(op: PromiseLike<{ error: unknown }>, s: GameState): Promise<string | null> {
  if (ADMIN) return ADMIN_READONLY_MSG;
  const { error } = await op;
  if (error) return describe(error);
  await refreshGuild(s);
  return null;
}

export async function createGuild(input: { name: string; emblem: string; motto: string }, s: GameState): Promise<string | null> {
  if (ADMIN) return ADMIN_READONLY_MSG;
  if (!canFoundGuild(s)) return `Fundar un gremio pide nivel ${GUILD_FOUND_LEVEL}.`;
  const me = getUserId()!;
  const db = cloudClient();
  const id = crypto.randomUUID();
  const { error } = await db.from('guilds').insert({ id, name: input.name.trim(), emblem: input.emblem, motto: input.motto.trim(), owner: me });
  if (error) return describe(error);
  return run(db.from('guild_members').insert({ user_id: me, guild_id: id }), s);
}

export async function acceptInvite(guildId: string, s: GameState): Promise<string | null> {
  if (ADMIN) return ADMIN_READONLY_MSG;
  const me = getUserId()!;
  const db = cloudClient();
  const { error } = await db.from('guild_members').insert({ user_id: me, guild_id: guildId });
  if (error) return describe(error);
  await db.from('guild_invites').delete().eq('user_id', me);
  await refreshGuild(s);
  return null;
}

export const declineInvite = (guildId: string, s: GameState) =>
  run(cloudClient().from('guild_invites').delete().eq('guild_id', guildId).eq('user_id', getUserId()!), s);

export const invite = (userId: string, s: GameState) => !canCommand(myRank()) ? Promise.resolve(NOT_ALLOWED) :
  run(cloudClient().from('guild_invites').insert({ guild_id: gs.guild!.id, user_id: userId, invited_by: getUserId() }), s);

export const cancelInvite = (userId: string, s: GameState) =>
  run(cloudClient().from('guild_invites').delete().eq('guild_id', gs.guild!.id).eq('user_id', userId), s);

export const kick = (userId: string, s: GameState) =>
  run(cloudClient().from('guild_members').delete().eq('user_id', userId).eq('guild_id', gs.guild!.id), s);

/** Sales del gremio. Si eras el líder, hereda el colíder más antiguo (o el miembro más antiguo); si eras el último, el gremio se disuelve. */
export async function leaveGuild(s: GameState): Promise<string | null> {
  if (ADMIN) return ADMIN_READONLY_MSG;
  const me = getUserId()!;
  const g = gs.guild!;
  const db = cloudClient();
  if (g.owner === me) {
    const next = successor(me, gs.members);
    if (!next) return run(db.from('guilds').delete().eq('id', g.id), s);
    if (next.role === 'officer') {
      const { error } = await db.from('guild_members').update({ role: 'member' }).eq('user_id', next.user_id).eq('guild_id', g.id);
      if (error) return describe(error);
    }
    const { error } = await db.from('guilds').update({ owner: next.user_id }).eq('id', g.id);
    if (error) return describe(error);
  }
  return run(db.from('guild_members').delete().eq('user_id', me), s);
}

export async function startChallenge(t: ChallengeTemplate, s: GameState, now = Date.now()): Promise<string | null> {
  if (ADMIN) return ADMIN_READONLY_MSG;
  if (!canCommand(myRank())) return 'Solo el líder y los colíderes aceptan encargos.';
  if (activeChallenge(now)) return 'Ya hay un encargo en marcha.';
  if (guildLevel(guildXpFrom(gs.challenges)).level < (t.minLevel ?? 1)) return `Este jefe pide nivel de gremio ${t.minLevel}.`;
  const goal = buildGoal(t, gs.members.length);
  return run(cloudClient().from('guild_challenges').insert({
    guild_id: gs.guild!.id, template: t.id, goal, created_by: getUserId(),
    starts_at: new Date(now).toISOString(), ends_at: new Date(now + t.days * DAY).toISOString(),
  }), s);
}

/** Da ánimos a un compañero (uno al día por persona). */
export async function cheer(userId: string, s: GameState): Promise<string | null> {
  if (ADMIN) return ADMIN_READONLY_MSG;
  const me = getUserId()!;
  const { error } = await cloudClient().from('guild_events').insert({ guild_id: gs.guild!.id, kind: 'cheer', actor: me, target: userId });
  if (error) return /duplicate|23505/i.test(`${(error as { code?: string }).code} ${error.message}`) ? 'Ya le has dado ánimos hoy.' : describe(error);
  await refreshGuild(s);
  return null;
}

/** Tu rango en tu gremio (null si no tienes). */
export function myRank(): Rank | null {
  const me = getUserId();
  const m = gs.members.find((x) => x.user_id === me);
  return m ? rankOf(gs.guild?.owner, m) : null;
}

const NOT_ALLOWED = 'Solo el líder y los colíderes pueden hacer eso.';

/** El líder nombra colíder a un miembro (máximo 2). */
export function promote(userId: string, s: GameState): Promise<string | null> {
  if (myRank() !== 'leader') return Promise.resolve('Solo el líder nombra colíderes.');
  if (gs.members.filter((m) => m.role === 'officer').length >= OFFICER_MAX) return Promise.resolve(`Ya hay ${OFFICER_MAX} colíderes.`);
  return run(cloudClient().from('guild_members').update({ role: 'officer' }).eq('user_id', userId).eq('guild_id', gs.guild!.id), s);
}

export function demote(userId: string, s: GameState): Promise<string | null> {
  if (myRank() !== 'leader') return Promise.resolve('Solo el líder quita colíderes.');
  return run(cloudClient().from('guild_members').update({ role: 'member' }).eq('user_id', userId).eq('guild_id', gs.guild!.id), s);
}

/** Cede el liderazgo: el elegido pasa a líder y tú, a colíder si queda hueco. */
export async function makeLeader(userId: string, s: GameState): Promise<string | null> {
  if (ADMIN) return ADMIN_READONLY_MSG;
  if (myRank() !== 'leader') return 'Solo el líder puede ceder el liderazgo.';
  const me = getUserId()!;
  const g = gs.guild!;
  const db = cloudClient();
  const officers = gs.members.filter((m) => m.role === 'officer' && m.user_id !== userId).length;
  const steps = [
    db.from('guild_members').update({ role: 'member' }).eq('user_id', userId).eq('guild_id', g.id),
    ...(officers < OFFICER_MAX ? [db.from('guild_members').update({ role: 'officer' }).eq('user_id', me).eq('guild_id', g.id)] : []),
    db.from('guilds').update({ owner: userId }).eq('id', g.id),
  ];
  for (const op of steps) {
    const { error } = await op;
    if (error) return describe(error);
  }
  await refreshGuild(s);
  return null;
}

export function clearGuild() {
  set(empty);
}
