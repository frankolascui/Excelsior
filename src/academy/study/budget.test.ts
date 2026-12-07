import { describe, expect, it } from 'vitest';
import { allocateNew, dailyBudget, estimateMinutes, NEW_CARD_COST } from './budget';
import { examPeriods, examShare, minutesFor, periodOn } from './budget';

describe('minutos al día', () => {
  it('sin presupuesto no limita', () => {
    expect(dailyBudget({ budgetMin: null, dueCards: 500, secPerCard: 10, doneSec: 0 })).toBeNull();
  });
  it('con 20 min, 60 repasos de 10 s (10 min) dejan sitio para 20 nuevas', () => {
    const b = dailyBudget({ budgetMin: 20, dueCards: 60, secPerCard: 10, doneSec: 0 })!;
    expect(b.dueMin).toBe(10);
    expect(b.newCap).toBe(Math.floor((10 * 60) / (10 * NEW_CARD_COST)));
    expect(b.deficitMin).toBe(0);
  });
  it('lo ya repasado hoy cuenta, y si los repasos no caben hay déficit y 0 nuevas', () => {
    const b = dailyBudget({ budgetMin: 15, dueCards: 120, secPerCard: 10, doneSec: 5 * 60 })!;
    expect(b.newCap).toBe(0);
    expect(b.deficitMin).toBe(10); // 5 hechos + 20 de repasos = 25 frente a 15
  });
  it('reparte las nuevas: primero el examen más cercano', () => {
    const m = allocateNew([{ key: 'examen', want: 15 }, { key: 'otra', want: 20 }], 25);
    expect(m.get('examen')).toBe(15);
    expect(m.get('otra')).toBe(10);
    expect(allocateNew([{ key: 'a', want: 7 }], Infinity).get('a')).toBe(7);
  });
  it('estima los minutos de una cola', () => {
    expect(estimateMinutes(60, 10, 10)).toBe(15);
  });
});

describe('periodo de exámenes', () => {
  it('3 exámenes en 7 días: periodo desde 14 días antes hasta el último', () => {
    expect(examPeriods(['2026-01-12', '2026-01-14', '2026-01-16'])).toEqual([['2025-12-29', '2026-01-16']]);
  });
  it('2 en 7 días no es periodo; 5 en 14 sí', () => {
    expect(examPeriods(['2026-01-12', '2026-01-14'])).toEqual([]);
    expect(examPeriods(['2026-01-10', '2026-01-13', '2026-01-17', '2026-01-20', '2026-01-23'])).toEqual([['2025-12-27', '2026-01-23']]);
  });
  it('minutos del día: 15 normal, 90 en periodo (por defecto)', () => {
    const dates = ['2026-01-12', '2026-01-14', '2026-01-16'];
    expect(minutesFor(new Date(2025, 11, 20), { normal: 15, exam: null, dates })).toBe(15);
    expect(minutesFor(new Date(2026, 0, 5), { normal: 15, exam: null, dates })).toBe(90);
    expect(minutesFor(new Date(2026, 0, 5), { normal: 15, exam: 60, dates })).toBe(60);
    expect(minutesFor(new Date(2026, 0, 5), { normal: null, exam: null, dates })).toBeNull();
    expect(periodOn(dates, new Date(2026, 0, 17))).toBeNull();
  });
  it('reparto: el examen más cercano se lleva más y la suma son tus minutos', () => {
    const all = ['2026-01-12', '2026-01-14', '2026-01-16'];
    const day = new Date(2026, 0, 10);
    const parts = all.map((d) => examShare(day, d, all, 90));
    expect(parts[0]).toBeGreaterThan(parts[2]);
    expect(Math.round(parts.reduce((a, b) => a + b, 0))).toBe(90);
    expect(examShare(day, all[0], all, null)).toBe(Infinity);
  });
});
