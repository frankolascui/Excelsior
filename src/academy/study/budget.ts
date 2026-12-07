// Minutos al día para Academy: lógica pura (se prueba en budget.test.ts).
// Todo son ESTIMACIONES con tu tiempo real por tarjeta; los repasos que tocan nunca se esconden.

/**
 * Una tarjeta nueva cuesta hoy más que un repaso: la ves, vuelve a los 10 min y a veces otra vez.
 * Se cuenta como 3 respuestas (estimación; se recalibra sola porque el tiempo por respuesta es el tuyo).
 */
export const NEW_CARD_COST = 3;
/** Opciones del selector de minutos (null = sin límite). */
export const BUDGET_OPTIONS = [10, 15, 20, 30, 45, 60, 90] as const;

export interface DailyBudget {
  budgetMin: number;
  /** Minutos que ya has repasado hoy. */
  doneMin: number;
  /** Minutos estimados de los repasos que tocan hoy (incluido el repaso final de exámenes). */
  dueMin: number;
  /** Cuántas nuevas caben aún hoy en tu tiempo. */
  newCap: number;
  /** Minutos que faltan para hacer solo los repasos (0 si caben). */
  deficitMin: number;
  secPerCard: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Cuánto te queda hoy y cuántas nuevas caben. Sin presupuesto (null) devuelve null: sin límite. */
export function dailyBudget(o: { budgetMin: number | null; dueCards: number; secPerCard: number; doneSec: number; planMin?: number }): DailyBudget | null {
  if (!o.budgetMin || o.budgetMin <= 0) return null;
  const doneMin = o.doneSec / 60;
  const dueMin = (o.dueCards * o.secPerCard) / 60;
  // Las tareas del plan de hoy (esquemas, ejercicios, simulacros) también gastan tus minutos.
  const left = o.budgetMin - doneMin - dueMin - (o.planMin ?? 0);
  return {
    budgetMin: o.budgetMin,
    doneMin: round1(doneMin),
    dueMin: round1(dueMin),
    newCap: left > 0 ? Math.floor((left * 60) / (o.secPerCard * NEW_CARD_COST)) : 0,
    deficitMin: left < 0 ? Math.ceil(-left) : 0,
    secPerCard: o.secPerCard,
  };
}

/** Minutos estimados de una cola: repasos + nuevas (cada nueva cuenta NEW_CARD_COST respuestas). */
export const estimateMinutes = (reviews: number, fresh: number, secPerCard: number) =>
  Math.round(((reviews + fresh * NEW_CARD_COST) * secPerCard) / 60);

/**
 * Reparte el cupo de nuevas entre asignaturas, en el orden dado (las de examen más cercano primero).
 * Cada una recibe como mucho lo que quiere. Sin cupo (Infinity) cada una recibe lo suyo.
 */
export function allocateNew<K>(wants: readonly { key: K; want: number }[], cap: number): Map<K, number> {
  const out = new Map<K, number>();
  let left = cap;
  for (const { key, want } of wants) {
    const n = Math.max(0, Math.min(want, left));
    out.set(key, n);
    left -= n;
  }
  return out;
}

/** Minutos al día en periodo de exámenes si no eliges otros (Nicolas, 2026-12-07: «máx. 1,5 h»). */
export const EXAM_BUDGET_DEFAULT = 90;
/** El periodo empieza estos días antes del primer examen del grupo. */
export const EXAM_PERIOD_LEAD = 14;
export const EXAM_BUDGET_OPTIONS = [30, 45, 60, 90, 120, 150] as const;

const dayNum = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86_400_000); };
const fromNum = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);

/**
 * Periodos de exámenes: 3 exámenes o más en 7 días, o 5 o más en 14. Cada periodo va de 14 días antes del primero
 * de ese grupo hasta el último. Devuelve los periodos como [desde, hasta] (YYYY-MM-DD).
 */
export function examPeriods(dates: readonly string[]): [string, string][] {
  const ds = [...new Set(dates)].filter(Boolean).map(dayNum).sort((a, b) => a - b);
  const all = dates.filter(Boolean).map(dayNum).sort((a, b) => a - b); // con repetidos: dos exámenes el mismo día cuentan dos
  const spans: [number, number][] = [];
  for (const start of ds) {
    for (const [len, need] of [[7, 3], [14, 5]] as const) {
      const inWin = all.filter((d) => d >= start && d < start + len);
      if (inWin.length >= need) spans.push([start, inWin[inWin.length - 1]]);
    }
  }
  spans.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [a, b] of spans) {
    const from = a - EXAM_PERIOD_LEAD;
    const last = merged[merged.length - 1];
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], b);
    else merged.push([from, b]);
  }
  return merged.map(([a, b]) => [fromNum(a), fromNum(b)]);
}

const ymdOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** El periodo de exámenes en que cae `day`, o null. */
export function periodOn(dates: readonly string[], day: Date): { from: string; until: string } | null {
  const k = ymdOf(day);
  const p = examPeriods(dates).find(([a, b]) => a <= k && k <= b);
  return p ? { from: p[0], until: p[1] } : null;
}

/**
 * Tus minutos de Academy para un día: los de periodo de exámenes si cae en uno, si no los de siempre. null = sin límite.
 * Sin minutos de periodo elegidos, 90 (solo si tienes minutos de siempre; «Sin límite» sigue sin límite).
 */
export function minutesFor(day: Date, o: { normal: number | null; exam: number | null; dates: readonly string[] }): number | null {
  if (periodOn(o.dates, day)) return o.exam ?? (o.normal ? Math.max(o.normal, EXAM_BUDGET_DEFAULT) : null);
  return o.normal;
}

/**
 * Parte de tus minutos de un día que va a un examen: más cuanto más cerca está (peso 1/√días) frente a los demás
 * exámenes de los próximos `horizon` días. Infinity sin límite.
 */
export function examShare(day: Date, examDate: string, all: readonly string[], minutes: number | null, horizon = 35): number {
  if (minutes === null) return Infinity;
  const d0 = dayNum(ymdOf(day));
  const w = (ds: string) => { const n = dayNum(ds) - d0; return n < 0 || n > horizon ? 0 : 1 / Math.sqrt(Math.max(1, n)); };
  const mine = w(examDate);
  const total = [...new Set(all)].reduce((a, ds) => a + w(ds), 0) || mine || 1;
  return (minutes * mine) / total;
}
