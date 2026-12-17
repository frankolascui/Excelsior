import { describe, expect, it } from 'vitest';
import { sssReviewOf } from './sss-review';

describe('sssReviewOf', () => {
  const reviews = [{ week: '2026-12-07', worked: 'x', change: ' dormir antes ', focus: 'examen' }, { week: '2026-11-30', adjust: 'viejo' }, { week: '2026-11-23', worked: 'solo esto' }];
  it('lee cambio y foco de la semana', () => expect(sssReviewOf(reviews, '2026-12-07')).toEqual({ change: 'dormir antes', focus: 'examen' }));
  it('usa «ajuste» de las revisiones viejas', () => expect(sssReviewOf(reviews, '2026-11-30')).toEqual({ change: 'viejo', focus: undefined }));
  it('sin cambio ni foco, o sin datos, devuelve undefined', () => {
    expect(sssReviewOf(reviews, '2026-11-23')).toBeUndefined();
    expect(sssReviewOf(null, '2026-12-07')).toBeUndefined();
  });
});
