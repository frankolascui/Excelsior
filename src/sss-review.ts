// Revisión semanal hecha en SSS (tabla public.sss_plan, campo plan.reviews). Solo lectura: SSS es el dueño.
// Hoy enseña de ahí «lo importante de la semana» y «el cambio que pruebas». Sin SSS o sin cuenta, no pasa nada.
import { useEffect, useState } from 'react';
import { cloudClient, getUserId, useCloud } from './cloud';
import { dayKey, shiftDay } from './game';
import { weekStart } from './summary';

export interface SssWeek { change?: string; focus?: string }

/** Extrae de plan.reviews la revisión de esa semana (lunes YYYY-MM-DD). Pura. */
export function sssReviewOf(reviews: unknown, week: string): SssWeek | undefined {
  if (!Array.isArray(reviews)) return undefined;
  const r = (reviews as Record<string, unknown>[]).find((x) => x?.week === week);
  if (!r) return undefined;
  const t = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const out = { change: t(r.change) ?? t(r.adjust), focus: t(r.focus) };
  return out.change || out.focus ? out : undefined;
}

let missing = false;

/** Lo que decidiste en SSS al revisar la semana pasada. Se lee una vez al entrar con cuenta. */
export function useSssWeek(now: number): SssWeek | undefined {
  const cloud = useCloud();
  const [found, setFound] = useState<SssWeek | undefined>();
  const week = dayKey(shiftDay(weekStart(now), -7));
  useEffect(() => {
    const userId = getUserId();
    if (!cloud.userId || !userId || missing) return;
    let alive = true;
    cloudClient().from('sss_plan').select('reviews:plan->reviews').eq('user_id', userId).maybeSingle()
      .then(({ data, error }) => {
        if (error) { if (/sss_plan|Could not find the table|does not exist/i.test(error.message)) missing = true; return; }
        if (alive) setFound(sssReviewOf((data as { reviews?: unknown } | null)?.reviews, week));
      }, () => {});
    return () => { alive = false; };
  }, [cloud.userId, week]);
  return found;
}
