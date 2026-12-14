import { describe, expect, it } from 'vitest';
import { buildPlan, finalReview, finalToday, newQuota, simsForExam, pacedNewPerDay, simDay, topicPriority, upcoming, type PlanDay, type PlanInput } from './plan';
import { heldBucket, holdFor, reviewDaysOf, tasksToday } from './plan';
import type { CardRow, ExamDate } from './types';

const today = new Date(2026, 10, 10, 12); // 10 nov 2026
const exam = (id: string, date: string, topic_ids: string[] = [], subject_id = 's1'): ExamDate => ({ id, subject_id, title: id, date, topic_ids, created_at: '' });

describe('plan de examen', () => {
  it('solo cuenta los exámenes que no han pasado, el más cercano primero', () => {
    const u = upcoming([exam('b', '2026-11-20'), exam('pasado', '2026-11-01'), exam('a', '2026-11-12')], today);
    expect(u.map((e) => [e.id, e.daysLeft])).toEqual([['a', 2], ['b', 10]]);
  });

  it('cada tema toma los días de su examen más cercano; sin temas marcados = toda la asignatura', () => {
    const p = topicPriority([exam('lejos', '2026-11-30', ['t1']), exam('cerca', '2026-11-13', ['t1']), exam('todo', '2026-11-15', [], 's2')], (s) => (s === 's2' ? ['t8', 't9'] : []), today);
    expect([...p]).toEqual([['t1', 3], ['t8', 5], ['t9', 5]]);
  });

  it('reparte las nuevas para acabarlas la víspera', () => {
    expect(pacedNewPerDay(60, 6)).toBe(10);
    expect(pacedNewPerDay(61, 6)).toBe(11);
    expect(pacedNewPerDay(500, 1)).toBe(80); // tope
    expect(pacedNewPerDay(30, 0)).toBe(0); // el día del examen, nada nuevo
  });

  const topics = [{ id: 't1', title: 'Tema 1' }, { id: 't2', title: 'Tema 2' }, { id: 't3', title: 'Tema 3' }];
  const input = (daysLeft: number, over: Partial<PlanInput> = {}): PlanInput => ({
    daysLeft, today, topics, newByTopic: new Map(), levelPerDay: 0, dueByDay: Array(daysLeft + 1).fill(0), secPerCard: 10, sims: [], ...over,
  });
  const kinds = (d: PlanDay) => d.items.map((x) => x.kind);
  const at = (p: { days: PlanDay[] }, rest: number) => p.days.find((d) => d.daysLeft === rest)!;

  it('12 días: simulacros en D-10, D-4 y D-1, y fallos al día siguiente de cada uno', () => {
    const p = buildPlan(input(12));
    expect(p.days.filter((d) => kinds(d).includes('simulacro')).map((d) => d.daysLeft)).toEqual([10, 4, 1]);
    expect(kinds(at(p, 9))).toContain('fallos');
    expect(kinds(at(p, 3))).toContain('fallos');
    expect(kinds(at(p, 1))).toEqual(expect.arrayContaining(['simulacro', 'fallos', 'descanso']));
    expect(p.note).toBeUndefined();
  });

  it('6 días: S1 hoy, S2 en D-3, S3 en D-1 y aviso de plan comprimido', () => {
    const p = buildPlan(input(6));
    expect(p.days.filter((d) => kinds(d).includes('simulacro')).map((d) => d.daysLeft)).toEqual([6, 3, 1]);
    expect(p.note).toBe('Plan comprimido: faltan 6 días');
  });

  it('ningún día repite tarea y dos días seguidos no son iguales', () => {
    const p = buildPlan(input(14, { dueByDay: Array(15).fill(12), newByTopic: new Map([['t1', 30], ['t2', 30]]) }));
    for (const d of p.days) expect(new Set(d.items.map((x) => x.text)).size).toBe(d.items.length);
    for (let i = 1; i < p.days.length; i++) expect(p.days[i].items.map((x) => x.text)).not.toEqual(p.days[i - 1].items.map((x) => x.text));
  });

  it('los temas rotan en los días sin simulacro', () => {
    const p = buildPlan(input(14));
    const order = p.days.flatMap((d) => d.items.filter((x) => x.kind === 'tema').map((x) => x.topicId));
    expect(order.slice(0, 4)).toEqual(['t1', 't2', 't3', 't1']);
  });

  it('nota baja → dos días de fallos; simulacro con nota → hecho y con la nota', () => {
    const p = buildPlan(input(12, { sims: [{ id: 's1', title: 'S1', grade: 5, finishedAt: '2026-11-11' }] }));
    expect(kinds(at(p, 9))).toContain('fallos');
    expect(kinds(at(p, 8))).toContain('fallos');
    const s1 = at(p, 10).items.find((x) => x.kind === 'simulacro')!;
    expect(s1).toMatchObject({ done: true, examId: 's1' });
    expect(s1.text).toContain('5');
    const good = buildPlan(input(12, { sims: [{ id: 's1', title: 'S1', grade: 8, finishedAt: '2026-11-11' }] }));
    expect(kinds(at(good, 8))).not.toContain('fallos');
  });

  it('3 días: S1 hoy, tema al día siguiente y fallos solo la víspera', () => {
    const p = buildPlan(input(3));
    expect(kinds(at(p, 3))).toContain('simulacro');
    expect(kinds(at(p, 2))).not.toContain('fallos');
    expect(kinds(at(p, 2))).toContain('tema');
    expect(kinds(at(p, 1))).toEqual(expect.arrayContaining(['fallos', 'descanso']));
  });

  it('simulacro sin importar: pide importarlo', () => {
    expect(at(buildPlan(input(6)), 6).items[0].text).toContain('pídelo a Claude');
  });

  it('ninguna nueva desde D-2; el día del examen solo el examen', () => {
    const p = buildPlan(input(8, { newByTopic: new Map([['t1', 600]]) }));
    for (const d of p.days.filter((x) => x.daysLeft <= 2)) expect(kinds(d)).not.toContain('nuevas');
    expect(kinds(at(p, 0))).toEqual(['examen']);
    expect(p.warn).toBeDefined(); // 600 nuevas en 6 días: más de 80 al día, no caben
  });

  it('minutos = tarjetas × segundos por tarjeta', () => {
    const p = buildPlan(input(12, { dueByDay: Array(13).fill(30), secPerCard: 12 }));
    expect(p.days[0].items.find((x) => x.kind === 'repaso')).toMatchObject({ text: 'hasta 30 tarjetas de repaso · 6 min', minutes: 6 });
  });

  it('el día que el plan da a cada simulacro', () => {
    expect(simDay('2026-11-22', 1, today)).toBe('2026-11-12');
    expect(simDay('2026-11-22', 3, today)).toBe('2026-11-21');
    expect(simDay('2026-11-14', 3, today)).toBeUndefined();
  });

  it('repaso final: adelanta lo que olvidarías antes del examen', () => {
    const base = { topic_id: 't1', front: '', back: '', elapsed_days: 0, learning_steps: 0, reps: 3, lapses: 0, state: 2 as const, created_at: '' };
    const flojo: CardRow = { ...base, id: 'flojo', stability: 1, difficulty: 6, scheduled_days: 2, due: '2026-11-12T10:00:00Z', last_review: '2026-11-08T09:00:00Z' };
    const fuerte: CardRow = { ...base, id: 'fuerte', stability: 60, difficulty: 3, scheduled_days: 60, due: '2027-01-09T10:00:00Z', last_review: '2026-11-10T09:00:00Z' };
    // Nivel mínimo (80 %): una tarjeta que el día del examen recordarías al ~88 % se adelanta igualmente.
    const justa: CardRow = { ...base, id: 'justa', stability: 2.4, difficulty: 5, scheduled_days: 9, due: '2026-11-19T10:00:00Z', last_review: '2026-11-08T09:00:00Z' };
    const out = finalReview([fuerte, justa, flojo], '2026-11-13', today, 'minimo');
    expect(out.map((c) => c.id)).toEqual(['flojo', 'justa']);
    // A 2 días del examen solo sale hoy la mitad, la que más olvidarías.
    expect(finalReview([fuerte, justa, flojo], '2026-11-13', today, 'minimo', 2).map((c) => c.id)).toEqual(['flojo']);
    // Una tarjeta que ya repasaste hoy no vuelve hoy.
    expect(finalReview([{ ...flojo, last_review: '2026-11-10T09:00:00Z' }], '2026-11-13', today, 'minimo')).toEqual([]);
  });
});

describe('plan por nivel de dominio', () => {
  const topics = [{ id: 't1', title: 'Tema 1' }, { id: 't2', title: 'Tema 2' }, { id: 't3', title: 'Tema 3' }, { id: 't4', title: 'Tema 4' }];
  const base = (daysLeft: number, scores: [string, number | null][], over: Partial<PlanInput> = {}): PlanInput => ({
    daysLeft, today: new Date(2026, 10, 10, 12), topics, newByTopic: new Map(), levelPerDay: 0,
    dueByDay: Array(daysLeft + 1).fill(7), secPerCard: 10, sims: [], scores: new Map(scores), ...over,
  });
  const forTopic = (p: { days: PlanDay[] }, id: string) => p.days.flatMap((d) => d.items.filter((x) => x.topicId === id).map((x) => ({ rest: d.daysLeft, kind: x.kind })));

  it('tema dominado (llega a tu objetivo), 14 días: solo repasos para no olvidar, el último en D-2', () => {
    const p = buildPlan(base(14, [['t1', 100], ['t2', 0]]));
    const mine = forTopic(p, 't1');
    expect(mine.every((x) => x.kind === 'ultimo')).toBe(true);
    expect(mine.map((x) => x.rest).sort((a, b) => a - b)).toEqual([2, 9]);
  });

  it('con tus minutos: cada día cabe en la parte de este examen (salvo simulacros y repasos que tocan)', () => {
    const p = buildPlan(base(20, [['t1', 30], ['t2', 40]], { newByTopic: new Map([['t1', 200], ['t2', 200]]), levelPerDay: 40, dayMin: () => 15 }));
    for (const d of p.days) {
      if (d.daysLeft === 0 || d.items.some((x) => x.kind === 'simulacro' || x.kind === 'fallos')) continue;
      const optional = d.items.filter((x) => x.kind !== 'repaso' && x.kind !== 'ultimo').reduce((a, x) => a + (x.minutes ?? 0), 0);
      expect(optional).toBeLessThanOrEqual(15);
    }
    const free = buildPlan(base(20, [['t1', 30], ['t2', 40]], { newByTopic: new Map([['t1', 200], ['t2', 200]]), levelPerDay: 40 }));
    expect(free.days.reduce((a, d) => a + d.minutes, 0)).toBeGreaterThan(p.days.reduce((a, d) => a + d.minutes, 0));
  });

  it('tema dominado: con un mes, varios repasos espaciados; con una semana, solo uno', () => {
    expect(forTopic(buildPlan(base(30, [['t1', 95]])), 't1').length).toBeGreaterThanOrEqual(3);
    expect(forTopic(buildPlan(base(7, [['t1', 95]])), 't1')).toEqual([{ rest: 2, kind: 'ultimo' }]);
  });

  it('el objetivo depende de tu nivel (con 5 puntos de margen): 85 % es dominado en Mínimo (80) pero no en Al detalle (95)', () => {
    const min = forTopic(buildPlan(base(14, [['t1', 85]], { target: 80 })), 't1');
    const det = forTopic(buildPlan(base(14, [['t1', 85]], { target: 95 })), 't1');
    expect(min.every((x) => x.kind === 'ultimo')).toBe(true);
    expect(det.some((x) => x.kind !== 'ultimo')).toBe(true);
  });

  it('tema dominado con tarjetas nuevas: sin «nuevas» (esperan a después del examen)', () => {
    const p = buildPlan(base(14, [['t1', 95], ['t2', 0]], { levelPerDay: 10, newByTopic: new Map([['t1', 30], ['t2', 20]]) }));
    expect(forTopic(p, 't1').every((x) => x.kind === 'ultimo')).toBe(true);
    expect(forTopic(p, 't2').some((x) => x.kind === 'nuevas')).toBe(true);
    expect(p.warn).toBeUndefined();
  });

  it('proporción: cuanto menos dominio, más sesiones; con menos días, más seguidas (nunca dos días seguidos)', () => {
    const lots = forTopic(buildPlan(base(20, [['t1', 30], ['t2', 75]])), 't1').filter((x) => x.kind !== 'ultimo' && x.kind !== 'nuevas');
    const few = forTopic(buildPlan(base(20, [['t1', 30], ['t2', 75]])), 't2').filter((x) => x.kind !== 'ultimo' && x.kind !== 'nuevas');
    expect(lots.length).toBeGreaterThan(few.length);
    expect(lots.some((x) => x.kind === 'ejercicios')).toBe(true);
    const gaps = (l: { rest: number }[]) => { const r = l.map((x) => x.rest).sort((a, b) => b - a); return r.slice(1).map((x, i) => r[i] - x); };
    const long = gaps(lots), short = gaps(forTopic(buildPlan(base(8, [['t1', 30]])), 't1').filter((x) => x.kind !== 'ultimo'));
    expect(Math.min(...long)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...short)).toBeLessThanOrEqual(Math.max(...long));
  });

  it('margen de seguridad: justo en tu objetivo aún no es dominado (hace falta objetivo + 5)', () => {
    expect(forTopic(buildPlan(base(14, [['t1', 90]])), 't1').some((x) => x.kind !== 'ultimo')).toBe(true);
    expect(forTopic(buildPlan(base(14, [['t1', 95]])), 't1').every((x) => x.kind === 'ultimo')).toBe(true);
  });

  it('simulacros según la zona: todo dominado → ninguno; cerca → 2; lejos → 3', () => {
    const sims = (p: { days: PlanDay[] }) => p.days.flatMap((d) => d.items).filter((x) => x.kind === 'simulacro').length;
    const two = { topics: topics.slice(0, 2) };
    const verde = buildPlan(base(14, [['t1', 97], ['t2', 96]], two));
    const amarillo = buildPlan(base(14, [['t1', 80], ['t2', 85]], two));
    const rojo = buildPlan(base(14, [['t1', 20], ['t2', 40]], two));
    expect([verde.zone, sims(verde)]).toEqual(['verde', 0]);
    expect([amarillo.zone, sims(amarillo)]).toEqual(['amarillo', 2]);
    expect([rojo.zone, sims(rojo)]).toEqual(['rojo', 3]);
  });

  it('las tarjetas de cada día no cambian (solo siguen FSRS) y ningún día pasa del tope de minutos extra', () => {
    const sc: [string, number | null][] = [['t1', 100], ['t2', 0], ['t3', 40], ['t4', null]];
    const a = buildPlan(base(14, sc));
    const b = buildPlan({ ...base(14, sc), scores: undefined });
    const cards = (p: { days: PlanDay[] }) => p.days.map((d) => d.items.find((x) => x.kind === 'repaso')?.text ?? '');
    expect(cards(a)).toEqual(cards(b));
    for (const d of a.days) {
      const extra = d.items.filter((x) => x.kind === 'tema' || x.kind === 'ejercicios').reduce((n, x) => n + (x.minutes ?? 0), 0);
      expect(extra).toBeLessThanOrEqual(40);
    }
    for (const id of ['t2', 't3', 't4']) {
      const rests = forTopic(a, id).map((x) => x.rest).sort((x, y) => y - x);
      for (let i = 1; i < rests.length; i++) expect(rests[i - 1] - rests[i]).toBeGreaterThanOrEqual(2);
    }
  });

  it('con menos de 2 días, el último repaso va hoy', () => {
    const p = buildPlan(base(1, [['t1', 95]]));
    expect(forTopic(p, 't1')).toEqual([{ rest: 1, kind: 'ultimo' }]);
  });

  it('cada actividad lleva su nivel y su porqué', () => {
    const p = buildPlan(base(10, [['t1', 30]]));
    const it = p.days.flatMap((d) => d.items).find((x) => x.topicId === 't1')!;
    expect(it.level).toBe('a-fondo');
    expect(it.why).toMatch(/A fondo \(30 % de 95 %\)/);
  });
});

describe('arreglos de la revisión del plan', () => {
  const NOW = new Date(2026, 10, 10, 12);
  const exam = { id: 'e1', date: '2026-11-13' };
  const card = (id: string, over: Partial<CardRow> = {}): CardRow => ({ id, topic_id: 't1', front: '', back: '', elapsed_days: 0, learning_steps: 0, reps: 3, lapses: 0, state: 2, created_at: '', stability: 1, difficulty: 6, scheduled_days: 2, due: '2026-11-12T10:00:00Z', last_review: '2026-11-08T09:00:00Z', ...over });
  const mem = () => { const m = new Map<string, string>(); return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v) }; };

  it('repaso final: abrir el repaso varias veces el mismo día no trae más tarjetas que la cuota', () => {
    const all = Array.from({ length: 12 }, (_, i) => card(`c${i}`));
    const store = mem();
    const first = finalToday(all, exam, NOW, 'minimo', 3, store);
    expect(first.length).toBe(4); // 12 tarjetas entre 3 días
    // las repasas (ya no valen para hoy) y abres otra vez dos veces
    const after = all.map((c) => (first.some((f) => f.id === c.id) ? { ...c, last_review: NOW.toISOString() } : c));
    expect(finalToday(after, exam, NOW, 'minimo', 3, store)).toEqual([]);
    expect(finalToday(after, exam, NOW, 'minimo', 3, store)).toEqual([]);
    // otro día, otra cuota
    expect(finalToday(after, exam, new Date(2026, 10, 11, 12), 'minimo', 2, store).length).toBeGreaterThan(0);
  });

  it('nuevas: plan y cola usan la misma cuenta, y desde D-2 no se empieza nada', () => {
    expect(newQuota({ levelPerDay: 20, newLeft: 30, daysLeft: 2 })).toBe(0);
    expect(newQuota({ levelPerDay: 10, newLeft: 100, daysLeft: 12 })).toBe(10);
    expect(newQuota({ levelPerDay: 10, newLeft: 100, daysLeft: 6 })).toBe(25); // 100 en 4 días
    expect(newQuota({ levelPerDay: 20, newFactor: 0.75, newLeft: 5, daysLeft: 10 })).toBe(15);
  });

  it('el plan de hoy resta las nuevas ya empezadas y se marca hecho al llegar a la cuota', () => {
    const topics = [{ id: 't1', title: 'Tema 1' }];
    const mk = (done: number) => buildPlan({ daysLeft: 8, today: NOW, topics, newByTopic: new Map([['t1', 100]]), levelPerDay: 10, dueByDay: Array(9).fill(0), secPerCard: 10, sims: [], newDoneToday: done });
    const today = (p: ReturnType<typeof mk>) => p.days[0].items.filter((x) => x.kind === 'nuevas');
    expect(today(mk(0))[0].text).toMatch(/: 17 nuevas$/); // 100 en 6 días = 17
    expect(today(mk(10))[0].text).toMatch(/: 7 nuevas$/);
    expect(today(mk(17))).toEqual([expect.objectContaining({ done: true })]);
  });

  it('simulacros viejos no cuentan para el examen nuevo', () => {
    const exams = [{ id: 'viejo', subject_id: 's1', date: '2026-10-01' }, { id: 'nuevo', subject_id: 's1', date: '2026-11-20' }];
    const sims = [
      { id: 'a', subject_id: 's1', topic_ids: [], created_at: '2026-09-20T10:00:00Z' },
      { id: 'b', subject_id: 's1', topic_ids: [], created_at: '2026-11-05T10:00:00Z' },
      { id: 'c', subject_id: 's2', topic_ids: [], created_at: '2026-11-05T10:00:00Z' },
    ];
    expect(simsForExam(sims, { ...exams[1], topic_ids: [] }, exams).map((x) => x.id)).toEqual(['b']);
    // sin examen anterior: los 35 días previos
    expect(simsForExam(sims, { ...exams[1], topic_ids: [] }, [exams[1]]).map((x) => x.id)).toEqual(['b']);
    expect(simsForExam([{ ...sims[0], created_at: '2026-10-01T00:00:00Z' }], { ...exams[1], topic_ids: [] }, [exams[1]])).toEqual([]);
  });
});

describe('tarjetas agrupadas de temas dominados', () => {
  it('un tema dominado repasa sus tarjetas solo en sus días de repaso', () => {
    const rs = reviewDaysOf({ daysLeft: 13, topics: [{ id: 'a', title: 'Tema 1' }], scores: new Map([['a', 97]]), target: 90 }, 'verde');
    const days = rs.get('a')!;
    expect(days.length).toBeGreaterThanOrEqual(2);
    expect(days.length).toBeLessThanOrEqual(3);
    expect(Math.min(...days)).toBeGreaterThanOrEqual(2);
  });
  it('un tema sin dominar no se agrupa', () => {
    const rs = reviewDaysOf({ daysLeft: 13, topics: [{ id: 'a', title: 'Tema 1' }], scores: new Map([['a', 60]]), target: 90 }, 'rojo');
    expect(rs.size).toBe(0);
  });
  it('cada tarjeta va al último día de repaso que no pasa de su fecha, o al primero', () => {
    expect(heldBucket(0, [4, 11])).toBe(4);
    expect(heldBucket(3, [4, 11])).toBe(4);
    expect(heldBucket(5, [4, 11])).toBe(4);
    expect(heldBucket(12, [4, 11])).toBe(11);
  });
  it('Repaso: fuera de su día espera; en su día entra hasta el siguiente', () => {
    const store = { e1: { until: '2026-12-20', topics: { a: ['2026-12-11', '2026-12-18'] } } };
    expect(holdFor('b', new Date(2026, 11, 8, 10), store)).toBeNull();
    expect(holdFor('a', new Date(2026, 11, 8, 10), store)).toEqual({ until: null });
    expect(holdFor('a', new Date(2026, 11, 11, 10), store)!.until).toEqual(new Date(2026, 11, 18));
    expect(holdFor('a', new Date(2026, 11, 18, 10), store)!.until).toEqual(new Date(2026, 11, 21));
    expect(holdFor('a', new Date(2026, 11, 21, 10), store)).toBeNull();
  });
});

describe('tareas del plan en «Hoy»', () => {
  it('suma las tareas de hoy de los exámenes vivos', () => {
    const store = {
      e1: { until: '2026-12-20', days: { '2026-12-07': [{ subjectId: 's', examTitle: 'X', kind: 'ultimo' as const, text: 'Último repaso', minutes: 10 }] } },
      e2: { until: '2026-12-01', days: { '2026-12-07': [{ subjectId: 's', examTitle: 'Y', kind: 'tema' as const, text: 'viejo', minutes: 5 }] } },
    };
    expect(tasksToday(new Date(2026, 11, 7, 15), store).map((t) => t.minutes)).toEqual([10]);
    expect(tasksToday(new Date(2026, 11, 7, 15), store, new Set(['e2']))).toEqual([]);
  });
});
