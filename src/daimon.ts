// El Daimon (2026-12-25): para los griegos, el espíritu que acompaña a una sola persona. No se elige ni se cuida:
// es una máscara que toma forma con tus datos. Lo que más haces le da el cuerpo; tu hora, la luz; sus siete ojos son
// tus últimas siete semanas, abiertos si fueron constantes; cada derrota le hace una grieta que se rellena de oro cuando vuelves y ganas; cada boss le deja un rasgo.
// Nada de eso se guarda (solo su nombre): se calcula, así que no hay dos iguales.
import type { DuelStat, GameState } from './types';
import { dayKey, restingOn, shiftDay } from './game';
import { activeDays } from './decay';
import { deedsSince, groupByDay, type Deed } from './deeds';

export type Hour = 'alba' | 'cenit' | 'ocaso' | 'noche';
/** Lo que hace falta para dibujarlo. `eyes`: tus últimas 7 semanas, de la más antigua a esta. Es también lo que ven tus amigos. */
export interface DaimonLook { nature: DuelStat; hour: Hour; eyes: boolean[]; cracks: number; gold: number; marks: string[] }

export const MAX_EYES = 7;
export const MAX_CRACKS = 6;
/** Días activos que hacen falta en una semana para que su ojo esté abierto. */
export const EYE_DAYS = 5;

export const NATURE: Record<DuelStat, { name: string; text: string }> = {
  foco: { name: 'Vigía', text: 'Se afila porque lo que más haces es Foco.' },
  habitos: { name: 'Orbe', text: 'Gira en círculos porque lo que más haces son hábitos.' },
  misiones: { name: 'Hacedor', text: 'Tiene manos porque lo que más haces son misiones.' },
};
export const HOUR: Record<Hour, { name: string; text: string }> = {
  alba: { name: 'del alba', text: 'Rindes sobre todo antes de las 11.' },
  cenit: { name: 'del mediodía', text: 'Rindes sobre todo entre las 11 y las 16.' },
  ocaso: { name: 'del ocaso', text: 'Rindes sobre todo entre las 16 y las 21.' },
  noche: { name: 'de la noche', text: 'Rindes sobre todo después de las 21.' },
};
const hourOf = (min: number): Hour => (min < 300 || min >= 1260 ? 'noche' : min < 660 ? 'alba' : min < 960 ? 'cenit' : 'ocaso');

const recent = (s: GameState, now: number, days: number) => deedsSince(s, dayKey(shiftDay(now, -days)));

const mondayOf = (day: string) => { const t = new Date(`${day}T12:00:00`); return dayKey(shiftDay(t.getTime(), -((t.getDay() + 6) % 7))); };

/** Días activos de cada semana (de lunes a domingo). Los de descanso cuentan como activos. */
function weekCounts(s: GameState, now: number): Map<string, number> {
  const weeks = new Map<string, number>();
  const active = activeDays(s);
  const first = [...active].sort()[0];
  const today = dayKey(now);
  if (first) for (let d = first, i = 0; d <= today && i < 3000; d = dayKey(shiftDay(new Date(`${d}T12:00:00`).getTime(), 1)), i++) {
    if (active.has(d) || restingOn(s, d)) weeks.set(mondayOf(d), (weeks.get(mondayOf(d)) ?? 0) + 1);
  }
  return weeks;
}
const windowOf = (weeks: Map<string, number>, last: string) => Array.from({ length: MAX_EYES }, (_, i) => (
  (weeks.get(dayKey(shiftDay(new Date(`${last}T12:00:00`).getTime(), -7 * (MAX_EYES - 1 - i)))) ?? 0) >= EYE_DAYS));

/** Lo más despierto que ha estado: es lo que da el título, y no se pierde. */
export function bestEyes(s: GameState, now: number): number {
  const weeks = weekCounts(s, now);
  return Math.max(0, ...[...weeks.keys()].map((w) => windowOf(weeks, w).filter(Boolean).length));
}

export function daimonLook(s: GameState, now: number): DaimonLook {
  const sum: Record<DuelStat, number> = { foco: 0, habitos: 0, misiones: 0 };
  const hours: Record<Hour, number> = { alba: 0, cenit: 0, ocaso: 0, noche: 0 };
  for (const d of recent(s, now, 28)) { sum[d.kind] += d.value; if (d.kind !== 'habitos') hours[hourOf(d.min)] += d.value; }
  const top = <K extends string>(o: Record<K, number>, none: K) => (Object.entries(o) as [K, number][]).reduce((a, b) => (b[1] > a[1] ? b : a), [none, 0] as [K, number])[0];
  let cracks = 0, gold = 0;
  for (const d of s.duels ?? []) if (d.result) { if (d.result.won) gold = cracks; else cracks++; }
  return {
    nature: top(sum, 'habitos'), hour: top(hours, 'cenit'), eyes: windowOf(weekCounts(s, now), mondayOf(dayKey(now))),
    cracks: Math.min(MAX_CRACKS, cracks), gold: Math.min(MAX_CRACKS, gold), marks: (s.relicsSeen ?? []).map((r) => r.id),
  };
}

export function daimonInfo(s: GameState, now: number) {
  const active = activeDays(s);
  const look = daimonLook(s, now);
  const open = look.eyes.filter(Boolean).length;
  const today = dayKey(now), yesterday = dayKey(shiftDay(now, -1));
  const faded = ![today, yesterday].some((d) => active.has(d) || restingOn(s, d));
  const name = (s.pets ?? []).find((p) => p.id === 'daimon')?.name;
  return { look, faded, kind: `${NATURE[look.nature].name} ${HOUR[look.hour].name}`, name: name || 'Tu Daimon', bonus: faded ? 0 : open, open };
}

/** Un 1 % de fuerza por ojo abierto, en lo que más haces. */
export function daimonBoost(s: GameState, now: number): Record<DuelStat, number> {
  const d = daimonInfo(s, now);
  return { foco: 0, habitos: 0, misiones: 0, [d.look.nature]: d.bonus };
}

export function nameDaimon(s: GameState, name: string, now: number): GameState {
  const pets = s.pets ?? [];
  const old = pets.find((p) => p.id === 'daimon');
  const clean = name.trim().slice(0, 20) || undefined;
  return { ...s, pets: old ? pets.map((p) => (p === old ? { ...p, name: clean } : p)) : [...pets, { id: 'daimon', day: dayKey(now), name: clean }] };
}

/** El aspecto que publica un amigo, saneado: viene de fuera. */
export function safeLook(x: unknown): DaimonLook | null {
  const l = x as Partial<DaimonLook> | undefined;
  if (!l || !Object.hasOwn(NATURE, String(l.nature)) || !Object.hasOwn(HOUR, String(l.hour))) return null;
  const n = (v: unknown, max: number) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v as number))) : 0);
  const cracks = n(l.cracks, MAX_CRACKS);
  return { nature: l.nature!, hour: l.hour!, eyes: Array.from({ length: MAX_EYES }, (_, i) => Array.isArray(l.eyes) && l.eyes[i] === true), cracks, gold: Math.min(cracks, n(l.gold, MAX_CRACKS)), marks: Array.isArray(l.marks) ? l.marks.filter((m) => typeof m === 'string').slice(0, 15) : [] };
}

// ---------- Lo que te susurra ----------

const DAY_NAMES = ['los domingos', 'los lunes', 'los martes', 'los miércoles', 'los jueves', 'los viernes', 'los sábados'];
const avg = (l: number[]) => l.reduce((n, x) => n + x, 0) / Math.max(1, l.length);
const span = (n: number) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}`);
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

/** Lo que ha notado en tus últimas 8 semanas. Solo datos con bastantes casos y una diferencia clara. */
export function whispers(s: GameState, now: number): string[] {
  const today = dayKey(now);
  const deeds = recent(s, now, 56).filter((d) => d.day < today);
  const days = groupByDay(deeds);
  const out: string[] = [];
  const total = (l: Deed[], k?: DuelStat) => l.reduce((n, d) => n + (!k || d.kind === k ? d.value : 0), 0);

  // A qué hora aguantas más
  const slots: [string, number[]][] = [['por la mañana', []], ['por la tarde', []], ['por la noche', []]];
  for (const d of deeds) if (d.kind === 'foco') slots[d.min < 840 ? 0 : d.min < 1230 ? 1 : 2][1].push(d.value);
  const good = slots.filter(([, l]) => l.length >= 4).sort((a, b) => avg(b[1]) - avg(a[1]));
  if (good.length > 1 && avg(good[0][1]) >= avg(good.at(-1)![1]) * 1.2) out.push(`Tus sesiones ${good[0][0]} duran ${span(Math.round(avg(good[0][1]) - avg(good.at(-1)![1])))} más que ${good.at(-1)![0]}.`);

  // Tu mejor y tu peor día de la semana (solo semanas en las que ya usabas la app)
  const first = [...days.keys()].sort()[0];
  if (first) {
    const by: number[][] = Array.from({ length: 7 }, () => []);
    for (let i = 1; i <= 56; i++) {
      const key = dayKey(shiftDay(now, -i));
      if (key < first) break;
      if (!restingOn(s, key)) by[new Date(`${key}T12:00:00`).getDay()].push(total(days.get(key) ?? []));
    }
    const rows = by.map((l, i) => ({ i, n: l.length, v: avg(l) })).filter((r) => r.n >= 3).sort((a, b) => b.v - a.v);
    if (rows.length === 7 && rows[0].v > 0 && rows[0].v >= rows[6].v * 1.4) out.push(`${cap(DAY_NAMES[rows[0].i])} son tu mejor día. ${cap(DAY_NAMES[rows[6].i])} haces un ${Math.round((1 - rows[6].v / rows[0].v) * 100)} % menos.`);
  }

  // El hábito que va con tus días de más foco
  const all = [...days.values()];
  const best = s.habits.map((h) => {
    const on = all.filter((l) => l.some((d) => d.kind === 'habitos' && d.label === h.name));
    const off = all.filter((l) => !on.includes(l));
    return { h, n: Math.min(on.length, off.length), diff: avg(on.map((l) => total(l, 'foco'))) - avg(off.map((l) => total(l, 'foco'))) };
  }).filter((x) => x.n >= 5 && x.diff >= 15).sort((a, b) => b.diff - a.diff)[0];
  if (best) out.push(`Los días que cumples «${best.h.name}» haces ${span(Math.round(best.diff))} más de Foco.`);

  // Empezar pronto
  const early: number[] = [], late: number[] = [];
  for (const l of all) { const f = l.find((d) => d.kind !== 'habitos'); if (f) (f.min < 720 ? early : late).push(total(l)); }
  if (early.length >= 5 && late.length >= 5 && avg(early) >= avg(late) * 1.2) out.push(`Si empiezas antes de las 12, haces un ${Math.round((avg(early) / avg(late) - 1) * 100)} % más ese día.`);

  // Los días en blanco: cuánto tardas en volver
  const sorted = [...days.keys()].sort();
  const gaps = sorted.slice(1).map((d, i) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${sorted[i]}T12:00:00Z`)) / 86_400_000) - 1).filter((n) => n > 0);
  if (gaps.length >= 3 && Math.max(...gaps) <= 2) out.push(`Has fallado ${gaps.length} veces en 8 semanas y nunca más de ${Math.max(...gaps) === 1 ? 'un día seguido' : '2 días seguidos'}.`);
  return out;
}

/** El susurro de hoy: cambia cada día. */
export function whisper(s: GameState, now: number): string {
  const list = whispers(s, now);
  if (!list.length) return 'Aún te estoy conociendo. Dame dos semanas y te diré algo que no sabes de ti.';
  return list[Math.floor(Date.parse(`${dayKey(now)}T12:00:00Z`) / 86_400_000) % list.length];
}
