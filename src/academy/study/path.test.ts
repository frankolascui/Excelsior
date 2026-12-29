import { describe, expect, it } from 'vitest';
import { nextStep, stepsOf, topicOrder, type PathFacts, type PathSim } from './path';

const f = (over: Partial<PathFacts> = {}): PathFacts => ({ pages: 2, cards: 10, started: 10, due: 0, sheets: 1, ok: 6, fail: 0, sims: [], ...over });
const sim = (status: PathSim['status'], grade: number | null = null, at = '2026-12-01'): PathSim => ({ id: 'x', title: 'Simulacro 1', status, grade, at });

describe('el siguiente paso de un tema', () => {
  it('va en orden: apuntes, tarjetas, ejercicios, simulacro', () => {
    expect(nextStep(f({ pages: 0, cards: 0, started: 0 })).text).toBe('Añade tus apuntes');
    expect(nextStep(f({ cards: 0, started: 0 })).text).toBe('Crea tarjetas de tus apuntes');
    expect(nextStep(f({ started: 2 })).text).toBe('Empieza las tarjetas nuevas');
    expect(nextStep(f({ sheets: 0, ok: 0 })).text).toBe('Añade ejercicios');
    expect(nextStep(f({ ok: 0 })).text).toBe('Haz los ejercicios');
    expect(nextStep(f()).text).toBe('Añade un simulacro');
    expect(nextStep(f({ sims: [sim('corregido', 8)] })).done).toBe(true);
  });
  it('lo que no puede esperar va antes', () => {
    expect(nextStep(f({ due: 3, cards: 10, sims: [sim('sin-corregir')] })).go).toEqual({ sim: 'x' });
    expect(nextStep(f({ due: 1, fail: 4 })).text).toBe('Repasa 1 tarjeta');
    expect(nextStep(f({ fail: 1 })).text).toBe('Rehaz 1 ejercicio fallado');
  });
  it('sin sitio hoy para más nuevas, propone otra cosa; y el Material cuenta como apuntes', () => {
    expect(nextStep(f({ started: 2, noNew: true })).text).toBe('Añade un simulacro');
    expect(nextStep(f({ started: 2, noNew: true, sims: [sim('corregido', 8)] })).why).toContain('mañana');
    expect(nextStep(f({ pages: 0, material: 1, cards: 0, started: 0 })).step).toBe('recordar');
  });
  it('con solo tarjetas (sin hojas) no pide apuntes primero', () => {
    expect(nextStep(f({ pages: 0, due: 2 })).step).toBe('recordar');
  });
  it('una nota baja pide otro simulacro, y manda la más reciente', () => {
    expect(nextStep(f({ sims: [sim('corregido', 9, '2026-12-01'), { ...sim('corregido', 5.25, '2026-12-08'), id: 'y' }] })).why).toContain('5,25');
  });
  it('cada paso dice cómo está', () => {
    expect(stepsOf(f({ due: 4, fail: 2, sims: [sim('sin-corregir')] })).map((s) => s.note)).toEqual(['2 hojas', '4 para hoy', '2 fallados', 'por corregir']);
    expect(stepsOf(f({ pages: 0, cards: 0, started: 0, sheets: 0, ok: 0 })).every((s) => s.state === 'vacio')).toBe(true);
  });
  it('ordena por examen cercano y por peor dominio; lo hecho, al final', () => {
    const near = topicOrder({ score: 60, daysLeft: 5 });
    expect(near).toBeLessThan(topicOrder({ score: 60, daysLeft: 20 }));
    expect(topicOrder({ score: 30, daysLeft: 5 })).toBeLessThan(near);
    expect(topicOrder({ score: 10, daysLeft: 1, done: true })).toBeGreaterThan(topicOrder({ score: 100, daysLeft: null }));
  });
});
