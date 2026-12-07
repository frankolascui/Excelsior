import { describe, expect, it } from 'vitest';
import { dailyCounts, forecast, loadWarning, mastery, secondsPerCard, streak, trueRetention, weakTopics, type CardStat, type ReviewLog } from './stats';

const today = new Date(2026, 10, 10, 18);
const at = (dayOffset: number, h = 10) => new Date(2026, 10, 10 + dayOffset, h).toISOString();
const rv = (o: Partial<ReviewLog>): ReviewLog => ({ rating: 3, state: 2, reviewed_at: at(0), duration_ms: 8000, topic_id: 't1', ...o });

describe('estadísticas', () => {
  it('cuenta respuestas por día, con hoy al final', () => {
    const d = dailyCounts([rv({}), rv({ rating: 1 }), rv({ reviewed_at: at(-2) })], 3, today);
    expect(d.map((x) => [x.n, x.again])).toEqual([[1, 0], [0, 0], [2, 1]]);
  });

  it('previsión: las atrasadas van a hoy; ni nuevas ni apartadas', () => {
    const cards: CardStat[] = [
      { topic_id: 't', state: 2, due: at(-5), stability: 3, lapses: 0 },
      { topic_id: 't', state: 2, due: at(1), stability: 3, lapses: 0 },
      { topic_id: 't', state: 2, due: at(1), stability: 3, lapses: 0, suspended: true },
      { topic_id: 't', state: 0, due: at(0), stability: 0, lapses: 0 },
      { topic_id: 't', state: 2, due: at(30), stability: 40, lapses: 0 },
    ];
    expect(forecast(cards, 3, today).map((d) => d.n)).toEqual([1, 1, 0]);
  });

  it('retención real solo con tarjetas que ya estaban en repaso', () => {
    expect(trueRetention([rv({}), rv({}), rv({}), rv({ rating: 1 }), rv({ state: 0, rating: 1 })])).toEqual({ n: 4, pct: 75 });
    expect(trueRetention([]).pct).toBeNull();
  });

  it('dominio por tema', () => {
    const m = mastery([
      { topic_id: 'a', state: 0, due: '', stability: 0, lapses: 0 },
      { topic_id: 'a', state: 2, due: '', stability: 30, lapses: 0 },
      { topic_id: 'a', state: 2, due: '', stability: 5, lapses: 0 },
      { topic_id: 'a', state: 3, due: '', stability: 1, lapses: 2 },
      { topic_id: 'a', state: 2, due: '', stability: 50, lapses: 9, suspended: true },
    ]);
    expect(m.get('a')).toEqual({ nuevas: 1, aprendiendo: 2, dominadas: 1 });
  });

  it('puntos débiles: más fallos primero y solo con suficientes respuestas', () => {
    const many = (topic_id: string, n: number, again: number) => Array.from({ length: n }, (_, i) => rv({ topic_id, rating: i < again ? 1 : 3 }));
    const w = weakTopics([...many('ok', 20, 2), ...many('flojo', 10, 4), ...many('pocos', 3, 3)]);
    expect(w).toEqual([{ topicId: 'flojo', n: 10, failPct: 40 }, { topicId: 'ok', n: 20, failPct: 10 }]);
  });

  it('aviso de carga con tu tiempo por tarjeta', () => {
    const reviews = Array.from({ length: 20 }, () => rv({ duration_ms: 12000 }));
    expect(secondsPerCard(reviews)).toBe(12);
    expect(secondsPerCard([])).toBe(10);
    const w = loadWarning([200, 150, 160, 140, 150, 150, 100].map((n) => ({ n })), 12);
    expect(w).toEqual({ avgCards: 150, minutes: 30, peak: 200, heavy: true });
  });

  it('racha de días seguidos', () => {
    expect(streak([rv({ reviewed_at: at(0) }), rv({ reviewed_at: at(-1) }), rv({ reviewed_at: at(-2) }), rv({ reviewed_at: at(-4) })], today)).toBe(3);
    expect(streak([rv({ reviewed_at: at(-1) }), rv({ reviewed_at: at(-2) })], today)).toBe(2); // hoy aún no
    expect(streak([], today)).toBe(0);
  });
});

describe('retención estimada (FSRS)', () => {
  it('media de lo que recordarías hoy; recién repasada ≈ 100 %, al cumplir su estabilidad ≈ 90 %', async () => {
    const { estimatedRetention } = await import('./stats');
    const now = new Date('2026-11-14T10:00:00Z');
    const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
    const base = { topic_id: 't', state: 2, due: now.toISOString(), lapses: 0 };
    expect(estimatedRetention([{ ...base, stability: 10, last_review: ago(0) }], now).pct).toBe(100);
    expect(estimatedRetention([{ ...base, stability: 10, last_review: ago(10) }], now).pct).toBe(90);
    expect(estimatedRetention([{ ...base, state: 0, stability: 0, last_review: null }], now).pct).toBeNull();
  });
});

describe('streak más larga de 30 días (B15)', () => {
  it('cuenta 60 días seguidos si hay repasos de 60 días', () => {
    const today = new Date(2026, 11, 6, 12);
    const reviews = Array.from({ length: 60 }, (_, i) => ({ rating: 3, state: 2, reviewed_at: new Date(2026, 11, 6 - i, 9).toISOString(), duration_ms: 1000, topic_id: 't' }));
    expect(streak(reviews, today)).toBe(60);
  });
});

describe('forecast con cambio de hora (D)', () => {
  it('una tarjeta para dentro de 7 días cae en el día 7 aunque haya un día de 23 h', () => {
    // 2026-03-29 es el cambio a horario de verano en España (el día dura 23 h).
    const now = new Date(2026, 2, 26, 10);
    const due = new Date(2026, 3, 2, 10).toISOString();
    const out = forecast([{ id: 'a', topic_id: 't', state: 2, due, stability: 1, lapses: 0, last_review: null } as never], 14, now);
    expect(out[7].n).toBe(1);
  });
});
