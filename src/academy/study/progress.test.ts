import { describe, expect, it } from 'vitest';
import { adapt, expectedScore, topicProgress, trend, verdict, type TopicProgress } from './progress';
import type { ReviewLog } from './stats';

const NOW = new Date(2026, 11, 5, 12);
const card = (state: number, daysAgo = 1, stability = 30) => ({ topic_id: 't', state, due: NOW.toISOString(), stability, lapses: 0, last_review: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString() });
const log = (daysAgo: number, rating = 3, state = 2): ReviewLog => ({ rating, state, reviewed_at: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(), duration_ms: 5000, topic_id: 't' });

describe('topicProgress', () => {
  it('sin nada: sin datos', () => {
    expect(topicProgress({ id: 't', title: 'T', started: [], newCount: 0, exercises: { ok: 0, fail: 0 }, grades: [] }, NOW).light).toBe('sin-datos');
  });
  it('sin empezar las tarjetas: rojo, con su porqué', () => {
    const p = topicProgress({ id: 't', title: 'T', started: [], newCount: 20, exercises: { ok: 0, fail: 0 }, grades: [] }, NOW);
    expect(p.score).toBe(0);
    expect(p.light).toBe('rojo');
    expect(p.reasons[0]).toMatch(/Aún no has empezado/);
  });
  it('mezcla memoria, ejercicios y nota', () => {
    const p = topicProgress({ id: 't', title: 'T', started: Array.from({ length: 10 }, () => card(2)), newCount: 0, exercises: { ok: 9, fail: 1 }, grades: [8] }, NOW);
    expect(p.light).toBe('verde');
    expect(p.exercises).toBe(90);
    expect(p.sim).toBe(80);
  });
  it('los ejercicios cuentan solo con 5 marcados o más', () => {
    expect(topicProgress({ id: 't', title: 'T', started: [card(2)], newCount: 0, exercises: { ok: 2, fail: 0 }, grades: [] }, NOW).exercises).toBeNull();
  });
});

describe('trend', () => {
  it('detecta que bajas', () => {
    const rs = [...Array.from({ length: 40 }, (_, i) => log(7 + (i % 6))), ...Array.from({ length: 10 }, (_, i) => log(i % 6))];
    expect(trend(rs, NOW).direction).toBe('baja');
  });
  it('detecta que subes', () => {
    const rs = [...Array.from({ length: 15 }, (_, i) => log(7 + (i % 6))), ...Array.from({ length: 40 }, (_, i) => log(i % 6))];
    expect(trend(rs, NOW).direction).toBe('sube');
  });
  it('con pocos datos no opina', () => {
    expect(trend([log(1), log(2)], NOW).direction).toBe('sin-datos');
  });
});

describe('verdict y adaptación', () => {
  const tp = (id: string, score: number | null): TopicProgress => ({ id, title: id, score, light: 'verde', memory: score, coverage: 1, exercises: null, sim: null, reasons: [] });
  it('lo esperado crece al acercarse el examen', () => {
    expect(expectedScore(40)).toBe(40);
    expect(expectedScore(0)).toBe(85);
    expect(expectedScore(14)).toBeGreaterThan(expectedScore(28));
  });
  it('semáforo según la distancia a lo esperado', () => {
    expect(verdict([tp('a', 80)], 3).light).toBe('verde');
    expect(verdict([tp('a', 70)], 3).light).toBe('amarillo');
    expect(verdict([tp('a', 20)], 3).light).toBe('rojo');
    expect(verdict([tp('a', null)], 3).light).toBe('sin-datos');
  });
  it('recorta nuevas si la retención real baja y explica por qué', () => {
    const a = adapt([tp('a', 40), tp('b', 90)], { now: 20, before: 50, retNow: 70, retBefore: 88, direction: 'baja' }, { target: 0.85, newLeft: 30, daysLeft: 12, lastGrade: 5 });
    expect(a.newFactor).toBe(0.75);
    expect(a.weak.has('a')).toBe(true);
    expect(a.notes.map((n) => n.text).join('|')).toMatch(/Menos tarjetas nuevas/);
    expect(a.notes.every((n) => n.why.length > 10)).toBe(true);
  });
  it('sin problemas no cambia nada', () => {
    const a = adapt([tp('a', 80)], { now: 40, before: 38, retNow: 90, retBefore: 90, direction: 'estable' }, { target: 0.85, newLeft: 10, daysLeft: 12, lastGrade: 8 });
    expect(a.newFactor).toBe(1);
    expect(a.notes).toEqual([]);
  });
});
