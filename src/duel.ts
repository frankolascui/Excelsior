// Duelos de la Arena: en el Camino del héroe te espera tu Reflejo, que eres tú en tu mejor versión.
// Dura 3 días y cada día repite, a la misma hora, uno de tus mejores días del último mes.
// Tus golpes son lo que haces de verdad: Foco = Lanza, Hábitos = Escudo, Misiones = Tajo. Tú eliges cuándo lanzarlos.
// Con las mismas reglas, un «fantasma» es un amigo a su ritmo: 2 días y nadie tiene que estar conectado.
// El combate entero se deriva de la partida; solo se guarda el guion del rival, lo que has lanzado y el resultado.
import type { Duel, DuelResult, DuelStat, DuelStrike, GameState } from './types';
import type { IconName } from './icon-data';
import { dayKey, restingOn, shiftDay, uid } from './game';
import { AVATARS, avatarInfo, formsFor } from './avatars';
import { timesDefeated } from './bosses';
import { kingdomProgress } from './kingdoms';
import { cups } from './cups';
import { daimonBoost, daimonLook, type DaimonLook } from './daimon';
import { deedsSince, FOCUS_DAY_CAP, groupByDay, HABIT_VALUE, type Deed } from './deeds';
import { equippedTitle, titleBoost } from './titles';
import { weekKey, addWeeks, weekStart, type WeekStats } from './ranking';

export const STATS: DuelStat[] = ['foco', 'habitos', 'misiones'];
export const STAT: Record<DuelStat, { name: string; icon: IconName; hint: string }> = {
  foco: { name: 'Foco', icon: 'hourglass', hint: 'minutos de Deep Work' },
  habitos: { name: 'Hábitos', icon: 'nav-habitos', hint: 'hábitos cumplidos' },
  misiones: { name: 'Misiones', icon: 'nav-misiones', hint: 'XP de misiones' },
};

/** El nombre de cada golpe dentro del duelo. */
export const MOVE: Record<DuelStat, { name: string; plural: string; icon: IconName; text: string; get: string; tab: string }> = {
  foco: { name: 'Lanza', plural: 'Lanzas', icon: 'spear', text: 'Mucho daño, pero su escudo la para', get: 'Haz Foco', tab: 'deepwork' },
  habitos: { name: 'Escudo', plural: 'Escudos', icon: 'shield', text: 'Para lo que te lanza', get: 'Cumple un hábito', tab: 'habitos' },
  misiones: { name: 'Tajo', plural: 'Tajos', icon: 'slash', text: 'Atraviesa su escudo', get: 'Haz una misión', tab: 'misiones' },
};
/** Días que dura cada duelo. */
export const DAYS = { reflejo: 3, fantasma: 2 } as const;
/** Tres golpes distintos seguidos: el tercero hace un 50 % más. */
export const COMBO = 1.5;
/** El eco del Daimon repite tu último golpe a la mitad, una vez al día. */
export const ECHO = 0.5;
const PACE_DAYS = 2;
const LOOKBACK = 30;
const MERCY = 0.08;
const MIN_HP = 60;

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
  for (const d of deedsSince(s, '')) {
    const t = out.get(d.day) ?? { foco: 0, habitos: 0, misiones: 0 };
    t[d.kind] += d.kind === 'habitos' ? 1 : d.value;
    out.set(d.day, t);
  }
  return out;
}

const sumDays = (map: Map<string, Totals>, days: string[]): Totals => days.reduce<Totals>((n, d) => {
  const t = map.get(d);
  return t ? { foco: n.foco + t.foco, habitos: n.habitos + t.habitos, misiones: n.misiones + t.misiones } : n;
}, { foco: 0, habitos: 0, misiones: 0 });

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
  const n = Math.max(PACE_DAYS, days.length) / PACE_DAYS;
  const avg = (v: number) => Math.round((v / n) * 10) / 10;
  return { foco: avg(t.foco), habitos: avg(t.habitos), misiones: avg(t.misiones) };
}

// ---------- Fuerza de los reinos y poder de combate ----------

export const ARMY = { perKingdom: 1, max: 5, minBuildings: 3 };
/** Toda la fuerza junta (reinos, Daimon, título y reliquia) no pasa del 30 %: el Reflejo se vence haciendo más. */
export const FORCE_MAX = 30;

/** Cada reino o ciudad que ya es Villa te da un 1 % de fuerza en los duelos (máx. 5 %). */
export function army(s: GameState): number {
  const villas = s.kingdoms.filter((k) => kingdomProgress(s, k.id).built >= ARMY.minBuildings).length;
  return Math.min(ARMY.max, villas * ARMY.perKingdom);
}

export const powerOf = (t: Totals, armyPct = 0): number => Math.round((t.foco + t.habitos * HABIT_VALUE + t.misiones) * (1 + armyPct / 100));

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
  /** Vida extra (%) para ti y para el rival. */
  life?: number;
  rivalLife?: number;
  /** Sus escudos valen la mitad. */
  noGuard?: boolean;
  /** La primera noche no te hace daño. */
  shield?: boolean;
  combo?: number;
  coins?: number;
}
const all = (n: number): Totals => ({ foco: n, habitos: n, misiones: n });

export const RELICS: Relic[] = [
  { boss: 'hidra', name: 'Cabeza de la Hidra', icon: 'hydra', text: 'Empiezas con un 15 % más de vida.', life: 15 },
  { boss: 'medusa', name: 'Égida de Medusa', icon: 'medusa', text: 'Tus Lanzas hacen un 12 % más.', boost: { foco: 12 } },
  { boss: 'minotauro', name: 'Hilo de Ariadna', icon: 'minotaur', text: 'Tus Escudos paran un 20 % más.', boost: { habitos: 20 } },
  { boss: 'cerbero', name: 'Collar de Cerbero', icon: 'wolf', text: 'Sus escudos paran la mitad.', noGuard: true },
  { boss: 'caronte', name: 'Óbolo de Caronte', icon: 'boat', text: '+30 % de monedas si ganas.', coins: 30 },
  { boss: 'hades', name: 'Yelmo de Hades', icon: 'skull', text: 'La primera noche no te hace daño.', shield: true },
  { boss: 'esfinge', name: 'Enigma resuelto', icon: 'sphinx', text: 'Tus Tajos hacen un 12 % más.', boost: { misiones: 12 } },
  { boss: 'quimera', name: 'Llama de la Quimera', icon: 'fire-breath', text: 'Tu tríada pega el doble.', combo: 2 },
  { boss: 'talos', name: 'Clavo de bronce', icon: 'golem', text: 'Tus Lanzas hacen un 16 % más.', boost: { foco: 16 } },
  { boss: 'polifemo', name: 'Ojo del cíclope', icon: 'cyclops', text: '+5 % de fuerza en todo.', boost: all(5) },
  { boss: 'sirenas', name: 'Cera de Ulises', icon: 'mermaid', text: 'Tus Tajos hacen un 16 % más.', boost: { misiones: 16 } },
  { boss: 'escila', name: 'Timón del estrecho', icon: 'whirlpool', text: 'Tus Escudos paran un 25 % más.', boost: { habitos: 25 } },
  { boss: 'caos', name: 'Chispa primordial', icon: 'vortex', text: '+8 % de fuerza en todo.', boost: all(8) },
  { boss: 'cronos', name: 'Hoz de Cronos', icon: 'hourglass', text: 'Tu rival empieza con un 15 % menos de vida.', rivalLife: -15 },
  { boss: 'tifon', name: 'Rayo de Zeus', icon: 'lightning-helix', text: '+12 % de fuerza en todo.', boost: all(12) },
];
export const relicOf = (boss: string | undefined) => RELICS.find((r) => r.boss === boss);

/** Reliquias que ya son tuyas: una por cada boss de la escalera que hayas derrotado alguna vez. */
export function ownedRelics(s: GameState, now: number): Relic[] {
  const seen = new Set((s.relicsSeen ?? []).map((r) => r.id));
  return RELICS.filter((r) => seen.has(r.boss) || timesDefeated(s, r.boss, now) > 0);
}

/** Apunta las reliquias recién ganadas (las usan los títulos y el Daimon). */
export function recordRelics(s: GameState, now: number): GameState {
  const seen = new Set((s.relicsSeen ?? []).map((r) => r.id));
  const fresh = RELICS.filter((r) => !seen.has(r.boss) && timesDefeated(s, r.boss, now) > 0);
  return fresh.length ? { ...s, relicsSeen: [...(s.relicsSeen ?? []), ...fresh.map((r) => ({ id: r.boss }))] } : s;
}

/** Fuerza del Daimon y del título que llevas puesto. */
export function gearBoost(s: GameState, now: number): Totals {
  const p = daimonBoost(s, now);
  const t = titleBoost(equippedTitle(s));
  return { foco: p.foco + t.foco, habitos: p.habitos + t.habitos, misiones: p.misiones + t.misiones };
}

// ---------- El Reflejo del Camino del héroe ----------

export const FORM_NAME = ['', 'Eco', 'Reflejo', 'Mejor versión', 'Más allá'];

export const activeDuel = (s: GameState, kind?: Duel['kind']): Duel | null =>
  (s.duels ?? []).find((d) => !d.result && !!d.script && (!kind || d.kind === kind)) ?? null;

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

const deedPower = (list: Deed[]) => list.reduce((n, d) => n + d.value, 0);
/** Si aún no tienes días que copiar: un día suave para empezar. */
const FIRST_DAY: Omit<DuelStrike, 'id' | 'day'>[] = [
  { min: 540, kind: 'habitos', value: 10, label: 'Un hábito' }, { min: 720, kind: 'misiones', value: 20, label: 'Una misión' }, { min: 1020, kind: 'foco', value: 30, label: '30 min de foco' },
];

/** El guion del Reflejo: tus 3 mejores días del último mes, del más suave al mejor, con sus horas. */
export function reflectionScript(s: GameState, now: number): { script: DuelStrike[]; mirror: (string | null)[] } {
  const today = dayKey(now);
  const ease = reflection(s, now).pct * (1 - Math.min(3, lossStreak(s)) * MERCY);
  const days = [...groupByDay(deedsSince(s, addDays(today, -LOOKBACK)))].filter(([d]) => d < today)
    .sort((a, b) => deedPower(b[1]) - deedPower(a[1])).slice(0, DAYS.reflejo).reverse();
  const mirror: (string | null)[] = days.map(([d]) => d);
  while (mirror.length < DAYS.reflejo) mirror.unshift(null);
  const script = mirror.flatMap((d, day) => (d ? days.find((x) => x[0] === d)![1] : FIRST_DAY).map((x, i): DuelStrike => (
    { id: `${day}-${i}`, day, min: x.min, kind: x.kind, value: Math.max(1, Math.round(x.value * ease)), label: x.label })));
  return { script, mirror };
}

/** Vida de los dos: lo que pega el rival en todo el duelo. Si no haces nada, caes el último día. */
const hpOf = (script: DuelStrike[]) => Math.max(MIN_HP, script.reduce((n, x) => n + (x.kind === 'habitos' ? 0 : x.value), 0));

export function startReflection(s: GameState, now: number, relic: string | undefined = s.loadout?.relic): GameState {
  if (activeDuel(s)) return s;
  const r = reflection(s, now);
  const { script, mirror } = reflectionScript(s, now);
  const duel: Duel = {
    id: uid(), kind: 'reflejo', createdAt: now, startDay: dayKey(now), script, mirror, hp: hpOf(script),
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
  daimon?: DaimonLook;
  /** Tus últimos retos: a quién (v), si ganaste (w) y el día que acabó (d). */
  last?: { v: string; w: boolean; d: string }[];
}

export function arenaCard(s: GameState, now: number): ArenaCard {
  const p = pace(s, now);
  const last = (s.duels ?? []).filter((d) => d.kind === 'fantasma' && d.result && d.friend)
    .slice(-4).map((d) => ({ v: d.friend!.id, w: d.result!.won, d: d.result!.day }));
  return { ...p, power: powerOf(p, army(s)), cups: cups(s), daimon: daimonLook(s, now), last };
}

/** Ritmo de un amigo. Si su app aún no publica la Arena, se estima con su semana del ranking; null si no hay datos. */
export function ghostPace(stats: { arena?: ArenaCard; week?: WeekStats; prev?: WeekStats } | undefined, now: number): Totals | null {
  const a = stats?.arena;
  if (a && [a.foco, a.habitos, a.misiones].every((n) => Number.isFinite(n))) return { foco: a.foco, habitos: a.habitos, misiones: a.misiones };
  const last = weekKey(addWeeks(weekStart(now), -1));
  const w = [stats?.prev, stats?.week].find((x) => x?.key === last);
  if (!w || (!w.xp && !w.deep && !w.habits)) return null;
  const per = 7 / PACE_DAYS;
  return { foco: Math.round(w.deep / per), habitos: Math.round(w.habits / per), misiones: Math.round(Math.max(0, w.xp - w.deep - w.habits * 10) / per) };
}

/** El ritmo de un amigo repartido en sus 2 días, a horas normales. */
export function ghostScript(rhythm: Totals): DuelStrike[] {
  const out: DuelStrike[] = [];
  const add = (day: number, min: number, kind: DuelStat, value: number, label: string) => { if (value >= 1) out.push({ id: `${day}-${out.length}`, day, min, kind, value: Math.round(value), label }); };
  for (let day = 0; day < DAYS.fantasma; day++) {
    const habits = Math.floor(rhythm.habitos / 2) + (day < Math.round(rhythm.habitos) % 2 ? 1 : 0);
    for (let i = 0; i < habits; i++) add(day, Math.min(1320, 480 + i * 90), 'habitos', HABIT_VALUE, 'Un hábito');
    const focus = Math.min(FOCUS_DAY_CAP, rhythm.foco / 2);
    add(day, 660, 'foco', focus / 2, 'Foco de la mañana');
    add(day, 1050, 'foco', focus / 2, 'Foco de la tarde');
    add(day, 750, 'misiones', rhythm.misiones / 4, 'Una misión');
    add(day, 1140, 'misiones', rhythm.misiones / 4, 'Una misión');
  }
  return out.sort((a, b) => a.day - b.day || a.min - b.min);
}

export function startGhost(s: GameState, friend: { id: string; name: string; tier: number; cups: number }, rhythm: Totals, now: number): GameState {
  if (activeDuel(s)) return s;
  const script = ghostScript(rhythm);
  const duel: Duel = {
    id: uid(), kind: 'fantasma', createdAt: now, startDay: dayKey(now), script, hp: hpOf(script), army: army(s), boost: gearBoost(s, now), friend, myCups: cups(s),
  };
  return { ...s, duels: [...(s.duels ?? []), duel] };
}

// ---------- El combate ----------

/** Fuerza total en una estadística (%). */
export const forceOf = (d: Pick<Duel, 'army' | 'boost' | 'relic'>, stat: DuelStat): number =>
  Math.min(FORCE_MAX, d.army + (d.boost?.[stat] ?? 0) + (relicOf(d.relic)?.boost?.[stat] ?? 0));

/** Un golpe tuyo, ya con tu fuerza. */
export interface Card { id: string; kind: DuelStat; value: number; label: string }

/** Lo que ha pasado en el duelo, en orden. */
export type LogEntry =
  | { t: 'foe'; key: string; day: number; min: number; kind: DuelStat; value: number; label: string }
  | { t: 'me'; key: string; day: number; min: number; kind: DuelStat; value: number; label: string; dealt: number; combo: boolean; echo: boolean; auto: boolean }
  | { t: 'night'; key: string; day: number; min: number; value: number; blocked: number };

/** Días que cuentan desde que empezó: los de descanso no. */
function duelDays(s: GameState, d: Duel, today: string): string[] {
  const out: string[] = [];
  for (let day = d.startDay, i = 0; day <= today && out.length < DAYS[d.kind] && i < 400; day = addDays(day, 1), i++) if (!restingOn(s, day)) out.push(day);
  return out;
}

export const echoId = (day: number) => `eco:${day}`;

/** El combate entero, calculado de lo que has hecho y de lo que has lanzado. Da lo mismo en todos los dispositivos. */
export function duelStatus(s: GameState, d: Duel, now: number) {
  const relic = relicOf(d.relic);
  const hp = d.hp ?? MIN_HP;
  const myMax = Math.round(hp * (1 + (relic?.life ?? 0) / 100));
  const foeMax = Math.round(hp * (1 + (relic?.rivalLife ?? 0) / 100));
  const today = dayKey(now);
  const days = duelDays(s, d, today);
  const nowMin = new Date(now).getHours() * 60 + new Date(now).getMinutes();
  const deeds = groupByDay(deedsSince(s, d.startDay));
  const plays = [...(d.plays ?? [])].sort((a, b) => a.at - b.at);
  const log: LogEntry[] = [];
  let mine = myMax, foe = foeMax, myShield = 0, foeShield = 0, incoming = 0;
  let chain: DuelStat[] = [];
  let last: Card | null = null;
  let hand: Card[] = [];
  let echoed = false;
  let end: { won: boolean; day: string } | null = null;

  const hit = (c: Card, day: number, min: number, o: { echo?: boolean; auto?: boolean }) => {
    let value = c.value;
    let combo = false;
    if (o.echo) value = Math.max(1, Math.round(value * ECHO));
    else if (!o.auto) {
      chain = chain.includes(c.kind) ? [c.kind] : [...chain, c.kind];
      if (chain.length === 3) { combo = true; value = Math.round(value * (relic?.combo ?? COMBO)); chain = []; }
      last = c;
    }
    let dealt = 0;
    if (c.kind === 'habitos') myShield += value;
    else {
      const stopped = c.kind === 'foco' ? Math.min(foeShield, value) : 0;
      foeShield -= stopped;
      dealt = Math.min(foe, value - stopped);
      foe -= dealt;
    }
    log.push({ t: 'me', key: o.echo ? echoId(day) : c.id, day, min, kind: c.kind, value, label: c.label, dealt, combo, echo: !!o.echo, auto: !!o.auto });
  };

  for (const [i, day] of days.entries()) {
    const cards = new Map((deeds.get(day) ?? []).map((x): [string, Card] => [x.id, { id: x.id, kind: x.kind, label: x.label, value: Math.max(1, Math.round(x.value * (1 + forceOf(d, x.kind) / 100))) }]));
    chain = []; last = null; echoed = false;
    const foes = d.script!.filter((x) => x.day === i && (day < today || x.min <= nowMin));
    const moves = [
      ...foes.map((x) => ({ min: x.min, foe: x, play: null })),
      ...plays.filter((p) => dayKey(p.at) === day).map((p) => ({ min: new Date(p.at).getHours() * 60 + new Date(p.at).getMinutes(), foe: null, play: p })),
    ].sort((a, b) => a.min - b.min);
    for (const m of moves) {
      if (m.foe) {
        const x = m.foe;
        if (x.kind === 'habitos') foeShield += Math.round(x.value * (relic?.noGuard ? 0.5 : 1)); else incoming += x.value;
        log.push({ t: 'foe', key: x.id, day: i, min: x.min, kind: x.kind, value: x.value, label: x.label });
      } else if (m.play) {
        if (m.play.id === echoId(i)) { if (last && !echoed) { echoed = true; hit(last, i, m.min, { echo: true }); } }
        else { const c = cards.get(m.play.id); if (c) { cards.delete(c.id); hit(c, i, m.min, {}); } }
      }
      if (foe <= 0) break;
    }
    if (foe > 0 && day < today) {
      // Se acaba el día: lo que no lanzaste sale solo (sin tríada) y cae todo lo que él tenía en el aire.
      for (const c of cards.values()) if (foe > 0) hit(c, i, 1440, { auto: true });
      cards.clear();
      if (foe > 0) {
        const blocked = Math.min(myShield, incoming);
        const value = relic?.shield && i === 0 ? 0 : Math.min(mine, incoming - blocked);
        myShield -= blocked; incoming = 0; mine -= value;
        log.push({ t: 'night', key: `n${i}`, day: i, min: 1440, value, blocked });
      }
    }
    hand = [...cards.values()].sort((a, b) => b.value - a.value);
    if (foe <= 0) end = { won: true, day };
    else if (mine <= 0) end = { won: false, day };
    // Último día: gana quien conserva más parte de su vida. El empate es tuyo.
    else if (i === DAYS[d.kind] - 1 && day < today) end = { won: mine / myMax >= foe / foeMax, day };
    if (end) break;
  }
  const open = !end && days.length > 0 && days[days.length - 1] === today;
  const day = Math.max(0, days.length - 1);
  return {
    days, day, total: DAYS[d.kind], open, log, mine, myMax, foe, foeMax, myShield, foeShield, incoming,
    /** Lo que te entra a medianoche si no haces nada más. */
    threat: relic?.shield && day === 0 ? 0 : Math.max(0, incoming - myShield),
    chain: open ? chain : [], last: open ? last as Card | null : null, echoed, hand: open ? hand : [],
    /** Su siguiente golpe de hoy. */
    next: open ? d.script!.find((x) => x.day === day && x.min > nowMin) ?? null : null,
    end,
  };
}
export type DuelState = ReturnType<typeof duelStatus>;

/** Lanza un golpe de tu mano (o el eco del Daimon). */
export function playCard(s: GameState, duelId: string, card: string, now: number): GameState {
  const d = (s.duels ?? []).find((x) => x.id === duelId);
  if (!d?.script || d.result || (d.plays ?? []).some((p) => p.id === card)) return s;
  const st = duelStatus(s, d, now);
  if (card === echoId(st.day) ? !st.last || st.echoed : !st.hand.some((c) => c.id === card)) return s;
  // Dos golpes en el mismo instante conservan su orden.
  const at = Math.max(now, ...(d.plays ?? []).map((p) => p.at + 1));
  return { ...s, duels: s.duels!.map((x) => (x.id === d.id ? { ...x, plays: [...(d.plays ?? []), { id: card, at }] } : x)) };
}

/** «17:30» */
export const clock = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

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
  // Un duelo a medias con las reglas antiguas se retira sin ganar ni perder nada.
  let next = (s.duels ?? []).some((d) => !d.result && !d.script) ? { ...s, duels: s.duels!.filter((d) => d.result || d.script) } : s;
  for (const d of next.duels ?? []) {
    if (d.result) continue;
    const { end } = duelStatus(s, d, now);
    if (end) next = finish(next, d.id, end.won, end.day);
  }
  return next;
}

/** Rendirse cuenta como derrota. */
export const surrender = (s: GameState, id: string, now: number): GameState => finish(s, id, false, dayKey(now));

export const duelsWon = (s: GameState): number => (s.duels ?? []).filter((d) => d.result?.won).length;
