// Duelos de la Arena (2026-12-25, idea de Nicolas): en el Camino del héroe te espera tu Reflejo, que eres tú en tu
// mejor versión. Se pelea por asaltos de 2 días con lo que haces de verdad: Foco, Hábitos y Misiones.
// Ganas el asalto si le superas en 2 de las 3; si además cumples tu apuesta, el golpe es crítico y quita 2 vidas.
// Con las mismas reglas, un «fantasma» es un amigo a su ritmo: un solo asalto y nadie tiene que estar conectado.
// Todo se deriva de la partida; solo se guarda lo que fija el duelo (metas, reliquia, apuestas) y su resultado.
import type { Duel, DuelResult, DuelStat, GameState } from './types';
import type { IconName } from './icon-data';
import { dailyCap, dayKey, restingOn, shiftDay, uid } from './game';
import { AVATARS, avatarInfo, formsFor } from './avatars';
import { timesDefeated } from './bosses';
import { kingdomProgress } from './kingdoms';
import { cups } from './cups';
import { petBoost, petInfo } from './pets';
import { equippedTitle, titleBoost } from './titles';
import { weekKey, addWeeks, weekStart, type WeekStats } from './ranking';

export const STATS: DuelStat[] = ['foco', 'habitos', 'misiones'];
export const STAT: Record<DuelStat, { name: string; icon: IconName; hint: string }> = {
  foco: { name: 'Foco', icon: 'hourglass', hint: 'minutos de Deep Work' },
  habitos: { name: 'Hábitos', icon: 'nav-habitos', hint: 'hábitos cumplidos' },
  misiones: { name: 'Misiones', icon: 'nav-misiones', hint: 'XP de misiones' },
};

export const ROUND_DAYS = 2;
export const MY_LIVES = 3;
export const RIVAL_LIVES = 4;
/** Cuentan 4 h de foco al día como mucho: el Reflejo no se gana quitándote horas de sueño. */
export const FOCUS_DAY_CAP = 240;
const FOCUS_TARGET_CAP = 420;
/** La estadística en la que se cubre el rival en cada asalto cuesta un 15 % más. */
export const GUARD = 0.15;
const LOOKBACK = 30;
const MERCY = 0.08;
const FLOOR: Record<DuelStat, number> = { foco: 30, habitos: 2, misiones: 20 };

const noon = (day: string) => new Date(`${day}T12:00:00`).getTime();
const addDays = (day: string, n: number) => dayKey(shiftDay(noon(day), n));

/** «35 min», «1 h 20 min», «2 hábitos», «50 XP». */
export function statAmount(stat: DuelStat, n: number): string {
  if (stat === 'foco') return n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`;
  if (stat === 'habitos') return `${n} ${n === 1 ? 'hábito' : 'hábitos'}`;
  return `${n} XP`;
}

// ---------- Lo que haces ----------

type Totals = Record<DuelStat, number>;

/** Lo hecho cada día: se recorre la partida una vez y luego se suman los días que hagan falta. */
export function byDay(s: GameState): Map<string, Totals> {
  const out = new Map<string, Totals>();
  const at = (day: string) => {
    let t = out.get(day);
    if (!t) out.set(day, (t = { foco: 0, habitos: 0, misiones: 0 }));
    return t;
  };
  for (const x of s.sessions) at(dayKey(x.endedAt)).foco += x.minutes;
  for (const c of s.habitCompletions) at(c.day).habitos += 1;
  for (const t of s.xp) if (t.source === 'quest') at(dayKey(t.at)).misiones += t.amount;
  for (const t of out.values()) t.foco = Math.min(FOCUS_DAY_CAP, Math.round(t.foco));
  return out;
}

const sumDays = (map: Map<string, Totals>, days: string[]): Totals => days.reduce<Totals>((n, d) => {
  const t = map.get(d);
  return t ? { foco: n.foco + t.foco, habitos: n.habitos + t.habitos, misiones: n.misiones + t.misiones } : n;
}, { foco: 0, habitos: 0, misiones: 0 });

/** Tu mejor marca de 2 días seguidos en los últimos 30 días (sin contar hoy), por separado en cada estadística. */
export function bestMarks(s: GameState, now: number): Totals {
  const map = byDay(s);
  const today = dayKey(now);
  const best: Totals = { foco: 0, habitos: 0, misiones: 0 };
  for (let i = LOOKBACK; i >= 1; i--) {
    const d = addDays(today, -i);
    const t = sumDays(map, i > 1 ? [d, addDays(d, 1)] : [d]);
    for (const k of STATS) best[k] = Math.max(best[k], t[k]);
  }
  return best;
}

/** Tu ritmo: lo que haces de media cada 2 días, en los últimos 14 días que no eran de descanso. */
export function pace(s: GameState, now: number): Totals {
  const map = byDay(s);
  const days: string[] = [];
  const born = s.profile ? dayKey(s.profile.createdAt) : '';
  for (let i = 1; i <= 42 && days.length < 14; i++) {
    const d = addDays(dayKey(now), -i);
    if (d < born) break;
    if (!restingOn(s, d)) days.push(d);
  }
  const t = sumDays(map, days);
  const n = Math.max(ROUND_DAYS, days.length) / ROUND_DAYS;
  const avg = (v: number) => Math.round((v / n) * 10) / 10;
  return { foco: avg(t.foco), habitos: avg(t.habitos), misiones: avg(t.misiones) };
}

/** Lo máximo que se puede pedir en un asalto: ni más hábitos de los que tienes ni más XP que el tope diario. */
function caps(s: GameState, now: number): Totals {
  const habits = s.habits.reduce((n, h) => n + (h.frequency === 'weekly' ? 1 : (h.perDay ?? 1) * ROUND_DAYS), 0);
  return { foco: FOCUS_TARGET_CAP, habitos: Math.max(1, habits), misiones: dailyCap(s, 'quest', now) * ROUND_DAYS };
}

// ---------- Fuerza de los reinos y poder de combate ----------

export const ARMY = { perKingdom: 1, max: 5, minBuildings: 3 };
/** Toda la fuerza junta (reinos, mascota, título y reliquia) no pasa del 30 %: el Reflejo se vence haciendo más. */
export const FORCE_MAX = 30;

/** Cada reino o ciudad que ya es Villa te da un 1 % de fuerza en los duelos (máx. 5 %). */
export function army(s: GameState): number {
  const villas = s.kingdoms.filter((k) => kingdomProgress(s, k.id).built >= ARMY.minBuildings).length;
  return Math.min(ARMY.max, villas * ARMY.perKingdom);
}

export const powerOf = (t: Totals, armyPct = 0): number => Math.round((t.foco + t.habitos * 10 + t.misiones) * (1 + armyPct / 100));

/** Poder de combate: tu ritmo de los últimos 14 días en un solo número. Sube y baja contigo. */
export function power(s: GameState, now: number): { value: number; trend: number } {
  const a = army(s);
  const value = powerOf(pace(s, now), a);
  return { value, trend: value - powerOf(pace(s, shiftDay(now, -7)), a) };
}

// ---------- Reliquias: el poder que deja cada boss ----------

export interface Relic {
  boss: string;
  name: string;
  text: string;
  icon: IconName;
  /** Fuerza extra (%) en una estadística o en todas. */
  boost?: Partial<Totals>;
  life?: number;
  rivalLife?: number;
  noGuard?: boolean;
  /** El primer asalto perdido no quita vida. */
  shield?: boolean;
  crit?: number;
  coins?: number;
}
const all = (n: number): Totals => ({ foco: n, habitos: n, misiones: n });

export const RELICS: Relic[] = [
  { boss: 'hidra', name: 'Cabeza de la Hidra', icon: 'hydra', text: 'Empiezas con 1 vida más.', life: 1 },
  { boss: 'medusa', name: 'Égida de Medusa', icon: 'medusa', text: '+12 % de fuerza en Foco.', boost: { foco: 12 } },
  { boss: 'minotauro', name: 'Hilo de Ariadna', icon: 'minotaur', text: '+20 % de fuerza en Hábitos.', boost: { habitos: 20 } },
  { boss: 'cerbero', name: 'Collar de Cerbero', icon: 'wolf', text: 'Tu rival no puede cubrirse.', noGuard: true },
  { boss: 'caronte', name: 'Óbolo de Caronte', icon: 'boat', text: '+30 % de monedas si ganas.', coins: 30 },
  { boss: 'hades', name: 'Yelmo de Hades', icon: 'skull', text: 'El primer asalto que pierdas no te quita vida.', shield: true },
  { boss: 'esfinge', name: 'Enigma resuelto', icon: 'sphinx', text: '+12 % de fuerza en Misiones.', boost: { misiones: 12 } },
  { boss: 'quimera', name: 'Llama de la Quimera', icon: 'fire-breath', text: 'Tus críticos quitan 3 vidas.', crit: 3 },
  { boss: 'talos', name: 'Clavo de bronce', icon: 'golem', text: '+16 % de fuerza en Foco.', boost: { foco: 16 } },
  { boss: 'polifemo', name: 'Ojo del cíclope', icon: 'cyclops', text: '+5 % de fuerza en todo.', boost: all(5) },
  { boss: 'sirenas', name: 'Cera de Ulises', icon: 'mermaid', text: '+16 % de fuerza en Misiones.', boost: { misiones: 16 } },
  { boss: 'escila', name: 'Timón del estrecho', icon: 'whirlpool', text: '+25 % de fuerza en Hábitos.', boost: { habitos: 25 } },
  { boss: 'caos', name: 'Chispa primordial', icon: 'vortex', text: '+8 % de fuerza en todo.', boost: all(8) },
  { boss: 'cronos', name: 'Hoz de Cronos', icon: 'hourglass', text: 'Tu Reflejo empieza con 1 vida menos.', rivalLife: -1 },
  { boss: 'tifon', name: 'Rayo de Zeus', icon: 'lightning-helix', text: '+12 % de fuerza en todo.', boost: all(12) },
];
export const relicOf = (boss: string | undefined) => RELICS.find((r) => r.boss === boss);

/** Reliquias que ya son tuyas: una por cada boss de la escalera que hayas derrotado alguna vez. */
export function ownedRelics(s: GameState, now: number): Relic[] {
  const seen = new Set((s.relicsSeen ?? []).map((r) => r.id));
  return RELICS.filter((r) => seen.has(r.boss) || timesDefeated(s, r.boss, now) > 0);
}

/** Apunta las reliquias recién ganadas (las usan los títulos y las mascotas). */
export function recordRelics(s: GameState, now: number): GameState {
  const seen = new Set((s.relicsSeen ?? []).map((r) => r.id));
  const fresh = RELICS.filter((r) => !seen.has(r.boss) && timesDefeated(s, r.boss, now) > 0);
  return fresh.length ? { ...s, relicsSeen: [...(s.relicsSeen ?? []), ...fresh.map((r) => ({ id: r.boss }))] } : s;
}

/** Fuerza de la mascota y el título que llevas puestos. */
export function gearBoost(s: GameState, now: number): Totals {
  const p = petBoost(petInfo(s, s.loadout?.pet, now));
  const t = titleBoost(equippedTitle(s));
  return { foco: p.foco + t.foco, habitos: p.habitos + t.habitos, misiones: p.misiones + t.misiones };
}

// ---------- El Reflejo del Camino del héroe ----------

export const FORM_NAME = ['', 'Eco', 'Reflejo', 'Mejor versión', 'Más allá'];

export const activeDuel = (s: GameState, kind?: Duel['kind']): Duel | null =>
  (s.duels ?? []).find((d) => !d.result && (!kind || d.kind === kind)) ?? null;

export const winsAgainst = (s: GameState, avatarId: string) =>
  (s.duels ?? []).filter((d) => d.kind === 'reflejo' && d.avatarId === avatarId && d.result?.won).length;

/**
 * Tu Reflejo de ahora: lleva puesto el título que aún no tienes. Se presenta en 1 a 3 formas según el tramo del
 * camino; la última es siempre el 100 % de tu mejor marca. Vencidas todas, puedes seguir retándole por el botín.
 */
export function reflection(s: GameState, now: number) {
  const index = Math.min(AVATARS.length - 1, Math.max(2, avatarInfo(s, now).index + 1));
  const avatar = AVATARS[index];
  const forms = formsFor(index);
  const won = winsAgainst(s, avatar.id);
  const done = Math.min(won, forms);
  const beyond = won >= forms;
  const pct = beyond ? 1 : forms === 1 ? 1 : forms === 2 ? [0.8, 1][done] : [0.7, 0.85, 1][done];
  const name = beyond ? FORM_NAME[4] : FORM_NAME[3 - forms + done + 1];
  return { index, avatar, forms, done, beyond, pct, name };
}

/** Derrotas seguidas contra tu Reflejo: cada una lo ablanda un 8 % (máx. 24 %), para que siempre se pueda volver. */
export function lossStreak(s: GameState): number {
  let n = 0;
  for (const d of [...(s.duels ?? [])].reverse()) {
    if (d.kind !== 'reflejo' || !d.result) continue;
    if (d.result.won) break;
    n++;
  }
  return n;
}

/** Las metas del Reflejo: tu mejor marca × su forma, y un punto más. */
export function reflectionTargets(s: GameState, now: number): Totals {
  const { pct } = reflection(s, now);
  const best = bestMarks(s, now);
  const max = caps(s, now);
  const ease = 1 - Math.min(3, lossStreak(s)) * MERCY;
  const one = (k: DuelStat) => Math.min(max[k], Math.max(FLOOR[k], best[k] > 0 ? Math.floor(best[k] * pct * ease) + 1 : 0));
  return { foco: one('foco'), habitos: one('habitos'), misiones: one('misiones') };
}

export function startReflection(s: GameState, now: number, relic: string | undefined = s.loadout?.relic): GameState {
  if (activeDuel(s)) return s;
  const r = reflection(s, now);
  const duel: Duel = {
    id: uid(), kind: 'reflejo', createdAt: now, startDay: dayKey(now), targets: reflectionTargets(s, now), caps: caps(s, now),
    army: army(s), boost: gearBoost(s, now), avatarId: r.avatar.id, form: r.beyond ? 4 : r.done + 1, formName: r.name,
    ...(relic && ownedRelics(s, now).some((x) => x.boss === relic) ? { relic } : {}),
  };
  return { ...s, duels: [...(s.duels ?? []), duel] };
}

// ---------- Fantasmas de amigos ----------

/** Lo que tu perfil enseña a tus amigos para poder retarte. */
export interface ArenaCard extends Totals {
  power: number;
  cups: number;
  pet?: { id: string; stage: number };
  /** Tus últimos retos: a quién (v), si ganaste (w) y el día que acabó (d). */
  last?: { v: string; w: boolean; d: string }[];
}

export function arenaCard(s: GameState, now: number): ArenaCard {
  const p = pace(s, now);
  const last = (s.duels ?? []).filter((d) => d.kind === 'fantasma' && d.result && d.friend)
    .slice(-4).map((d) => ({ v: d.friend!.id, w: d.result!.won, d: d.result!.day }));
  const pet = petInfo(s, s.loadout?.pet, now);
  return { ...p, power: powerOf(p, army(s)), cups: cups(s), ...(pet ? { pet: { id: pet.def.id, stage: pet.stage } } : {}), last };
}

/** Ritmo de un amigo. Si su app aún no publica la Arena, se estima con su semana del ranking; null si no hay datos. */
export function ghostPace(stats: { arena?: ArenaCard; week?: WeekStats; prev?: WeekStats } | undefined, now: number): Totals | null {
  const a = stats?.arena;
  if (a && [a.foco, a.habitos, a.misiones].every((n) => Number.isFinite(n))) return { foco: a.foco, habitos: a.habitos, misiones: a.misiones };
  const last = weekKey(addWeeks(weekStart(now), -1));
  const w = [stats?.prev, stats?.week].find((x) => x?.key === last);
  if (!w || (!w.xp && !w.deep && !w.habits)) return null;
  const per = 7 / ROUND_DAYS;
  return { foco: Math.round(w.deep / per), habitos: Math.round(w.habits / per), misiones: Math.round(Math.max(0, w.xp - w.deep - w.habits * 10) / per) };
}

export function startGhost(s: GameState, friend: { id: string; name: string; tier: number; cups: number }, rhythm: Totals, now: number): GameState {
  if (activeDuel(s)) return s;
  const max = caps(s, now);
  const one = (k: DuelStat) => Math.min(max[k], Math.max(FLOOR[k], Math.floor(rhythm[k]) + 1));
  const duel: Duel = {
    id: uid(), kind: 'fantasma', createdAt: now, startDay: dayKey(now), caps: max, army: army(s), boost: gearBoost(s, now), friend, myCups: cups(s),
    targets: { foco: one('foco'), habitos: one('habitos'), misiones: one('misiones') },
  };
  return { ...s, duels: [...(s.duels ?? []), duel] };
}

// ---------- El combate ----------

export interface Clash {
  stat: DuelStat;
  have: number;
  need: number;
  won: boolean;
  guard: boolean;
  bet: boolean;
}
export interface Round {
  n: number;
  days: string[];
  clashes: Clash[];
  won: boolean;
  crit: boolean;
  /** Ya no se puede cambiar: ha pasado su segundo día. */
  closed: boolean;
  /** Vidas que quita al rival y vidas que te cuesta. */
  dealt: number;
  taken: number;
  blocked?: boolean;
}

/** En qué se cubre el rival en ese asalto: rota por el id, así no se repite dos veces seguidas. */
export function guardOf(d: Pick<Duel, 'id' | 'kind' | 'relic'>, round: number): DuelStat | null {
  if (d.kind === 'fantasma' || relicOf(d.relic)?.noGuard) return null;
  const seed = [...d.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
  return STATS[(seed + round) % STATS.length];
}

/** Fuerza total en una estadística (%). */
export const forceOf = (d: Pick<Duel, 'army' | 'boost' | 'relic'>, stat: DuelStat): number =>
  Math.min(FORCE_MAX, d.army + (d.boost?.[stat] ?? 0) + (relicOf(d.relic)?.boost?.[stat] ?? 0));

/** Lo que tienes que hacer en ese asalto, ya con la guardia del rival, tu reliquia y la fuerza de tus reinos. */
export function needOf(d: Duel, stat: DuelStat, round: number): number {
  const guard = guardOf(d, round) === stat ? 1 + GUARD : 1;
  const boost = 1 + forceOf(d, stat) / 100;
  return Math.max(1, Math.min(d.caps[stat], Math.ceil((d.targets[stat] * guard) / boost)));
}

/** Días que cuentan desde que empezó (los de descanso no), en grupos de 2. */
function roundDays(s: GameState, d: Duel, today: string, max: number): string[][] {
  const days: string[] = [];
  for (let day = d.startDay, i = 0; day <= today && days.length < max * ROUND_DAYS && i < 400; day = addDays(day, 1), i++) {
    if (!restingOn(s, day)) days.push(day);
  }
  const out: string[][] = [];
  for (let i = 0; i < days.length; i += ROUND_DAYS) out.push(days.slice(i, i + ROUND_DAYS));
  return out;
}

export function duelStatus(s: GameState, d: Duel, now: number) {
  const relic = relicOf(d.relic);
  const ghost = d.kind === 'fantasma';
  const myMax = ghost ? 1 : MY_LIVES + (relic?.life ?? 0);
  const rivalMax = ghost ? 1 : RIVAL_LIVES + (relic?.rivalLife ?? 0);
  let mine = myMax;
  let rival = rivalMax;
  let shield = !!relic?.shield;
  const today = dayKey(now);
  const map = byDay(s);
  const rounds: Round[] = [];
  let end: { won: boolean; day: string } | null = null;
  for (const [n, days] of roundDays(s, d, today, ghost ? 1 : 40).entries()) {
    const total = sumDays(map, days);
    const bet = d.bets?.find((b) => b.round === n)?.stat;
    const guard = guardOf(d, n);
    const clashes = STATS.map((stat): Clash => {
      const need = needOf(d, stat, n);
      return { stat, have: total[stat], need, won: total[stat] >= need, guard: guard === stat, bet: bet === stat };
    });
    const won = clashes.filter((c) => c.won).length >= 2;
    const crit = won && !ghost && clashes.some((c) => c.bet && c.won);
    const closed = days.length === ROUND_DAYS && days[ROUND_DAYS - 1] < today;
    const dealt = won ? (crit ? relic?.crit ?? 2 : 1) : 0;
    let taken = !won && closed ? 1 : 0;
    let blocked = false;
    if (taken && shield) { shield = false; taken = 0; blocked = true; }
    rival = Math.max(0, rival - dealt);
    mine = Math.max(0, mine - taken);
    rounds.push({ n, days, clashes, won, crit, closed, dealt, taken, ...(blocked ? { blocked } : {}) });
    if (rival === 0 || mine === 0) { end = { won: rival === 0, day: days[days.length - 1] }; break; }
  }
  const last = rounds.at(-1);
  // Entre asaltos (o en descanso) no hay asalto abierto.
  const current = !end && last && !last.closed ? last : null;
  return { rounds, current, mine, myMax, rival, rivalMax, end };
}

/** Cuándo acaba el asalto abierto. */
export function roundEnds(r: Round, now: number): string {
  if (r.days.length < ROUND_DAYS) return 'termina mañana';
  return r.days[1] === dayKey(now) ? 'termina hoy' : 'termina mañana';
}

/** Apuestas por una estadística: si ganas el asalto con ella, golpe crítico. No vale apostar por lo que ya has superado. */
export function placeBet(s: GameState, duelId: string, stat: DuelStat, now: number): GameState {
  const d = (s.duels ?? []).find((x) => x.id === duelId);
  if (!d || d.result || d.kind === 'fantasma') return s;
  const cur = duelStatus(s, d, now).current;
  if (!cur || cur.clashes.some((c) => c.bet) || cur.clashes.find((c) => c.stat === stat)!.won) return s;
  const bets = [...(d.bets ?? []), { id: `r${cur.n}`, round: cur.n, stat }];
  return { ...s, duels: s.duels!.map((x) => (x.id === d.id ? { ...x, bets } : x)) };
}

// ---------- Resultado, copas y botín ----------

export function duelPrize(d: Duel): { coins: number; cups: number } {
  const bonus = 1 + (relicOf(d.relic)?.coins ?? 0) / 100;
  if (d.kind === 'fantasma') {
    const gap = Math.max(-10, Math.min(20, Math.round(((d.friend?.cups ?? 0) - (d.myCups ?? 0)) / 20)));
    return { coins: 25, cups: 20 + gap };
  }
  const index = Math.max(2, AVATARS.findIndex((a) => a.id === d.avatarId));
  return { coins: Math.round((40 + (d.form ?? 1) * 20 + index * 8) * bonus), cups: 20 + (d.form ?? 1) * 5 };
}
export const LOSS_CUPS = -10;

const finish = (s: GameState, id: string, won: boolean, day: string): GameState => ({
  ...s,
  duels: s.duels!.map((d) => {
    if (d.id !== id || d.result) return d;
    const prize = duelPrize(d);
    const result: DuelResult = won ? { won, day, coins: prize.coins, cups: prize.cups } : { won, day, coins: 0, cups: LOSS_CUPS };
    return { ...d, result };
  }),
});

/** Cierra los duelos que ya tienen ganador. El resultado sale solo de los datos: es igual en todos los dispositivos. */
export function settleDuels(s: GameState, now: number): GameState {
  let next = s;
  for (const d of s.duels ?? []) {
    if (d.result) continue;
    const { end } = duelStatus(s, d, now);
    if (end) next = finish(next, d.id, end.won, end.day);
  }
  return next;
}

/** Rendirse cuenta como derrota. */
export const surrender = (s: GameState, id: string, now: number): GameState => finish(s, id, false, dayKey(now));

export const duelsWon = (s: GameState): number => (s.duels ?? []).filter((d) => d.result?.won).length;

/** Lo que falta en el asalto abierto, lo más cercano primero (para Hoy y el Tablón). Vacío si ya está ganado. */
export function missing(r: Round): { stat: DuelStat; left: number }[] {
  if (r.won) return [];
  return r.clashes.filter((c) => !c.won).sort((a, b) => b.have / b.need - a.have / a.need)
    .slice(0, 2 - r.clashes.filter((c) => c.won).length).map((c) => ({ stat: c.stat, left: Math.ceil(c.need - c.have) }));
}
