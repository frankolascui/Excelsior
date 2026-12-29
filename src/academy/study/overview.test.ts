import { describe, expect, it } from 'vitest';
import { buildOverview, subjectScore, type RawOverview } from './overview';

const now = new Date(2026, 11, 29, 12);
const card = (topic_id: string, state: number, due: string, suspended = false) => ({ topic_id, state, due, stability: 20, lapses: 0, last_review: '2026-12-27T10:00:00Z', suspended });
const sim = (id: string, over = {}) => ({ id, subject_id: 's', title: id, topic_ids: ['a'], time_limit_min: null, started_at: null, finished_at: '2026-12-20T10:00:00Z', duration_sec: 60, grade: 5, created_at: '2026-12-20T09:00:00Z', ...over });
const raw: RawOverview = {
  subjects: [{ id: 's', name: 'Mates', color: '#fff', position: 0, level: 'equilibrado' }],
  topics: ['a', 'b'].map((id, position) => ({ id, subject_id: 's', title: id, position, exam_date: null })),
  cards: [card('a', 2, '2026-12-28T10:00:00Z'), card('a', 2, '2027-01-20T10:00:00Z'), card('a', 0, '2026-12-01T10:00:00Z'), card('a', 2, '2026-12-01T10:00:00Z', true)],
  marks: [{ topic_id: 'a', marks: {}, attempts: [{ at: '', ok: 4, fail: 1, total: 5 }] }],
  pages: [{ topic_id: 'a' }, { topic_id: 'b' }],
  sims: [sim('viejo', { grade: 2, created_at: '2026-10-01T09:00:00Z', finished_at: '2026-10-01T10:00:00Z' }), sim('nuevo', { grade: 9 })],
  dates: [{ id: 'e', subject_id: 's', title: 'Parcial', date: '2027-01-08', topic_ids: ['a'], created_at: '' }],
};

describe('cómo vas en todo', () => {
  const ov = buildOverview(raw, now);
  it('cuenta lo de cada tema, sin las apartadas y con la última vuelta de ejercicios', () => {
    expect(ov.topics.get('a')!.facts).toMatchObject({ pages: 1, cards: 3, started: 2, due: 1, sheets: 1, ok: 4, fail: 1 });
    expect(ov.topics.get('b')!.next.text).toBe('Crea tarjetas de tus apuntes');
  });
  it('el tema del examen lleva el mismo dominio que la página del examen (sin simulacros antiguos)', () => {
    expect(ov.exams[0].daysLeft).toBe(10);
    expect(ov.topics.get('a')!.progress.sim).toBe(90);
    expect(ov.topics.get('a')!.progress).toBe(ov.exams[0].topics[0]);
    expect(ov.topics.get('b')!.daysLeft).toBeNull();
  });
  it('sabe cuándo hoy ya no caben nuevas y qué temas esperan', () => {
    const twenty = buildOverview({ ...raw, dates: [], startedToday: Array(20).fill('b') }, now);
    expect(twenty.topics.get('a')!.facts.noNew).toBe(true);
    expect(ov.topics.get('a')!.facts.noNew).toBe(false);
    expect(buildOverview({ ...raw, waiting: new Set(['a']) }, now).topics.get('a')!.facts.due).toBe(0);
  });
  it('la asignatura es la media de los temas con datos', () => {
    expect(subjectScore(ov, 's')).toBe(ov.topics.get('a')!.progress.score);
    expect(subjectScore(ov, 'otra')).toBeNull();
  });
});
