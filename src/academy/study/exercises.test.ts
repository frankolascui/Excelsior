import { describe, expect, it } from 'vitest';
import { finishRound, splitExercises, tally, toggleMark } from './exercises';

describe('splitExercises', () => {
  it('lista numerada + Soluciones: une cada pregunta con su solución y quita la sección', () => {
    const md = ['# Derivadas', '', 'Deriva:', '', '1. $x^2$', '2. $\\sin x$', '   (en radianes)', '', 'Texto final.', '', '---', '', '## Soluciones', '1. $2x$', '2. $\\cos x$'].join('\n');
    const { segments, items, solutionsUsed } = splitExercises(md);
    expect(items.map((i) => [i.key, i.question, i.answer])).toEqual([['1', '$x^2$', '$2x$'], ['2', '$\\sin x$\n(en radianes)', '$\\cos x$']]);
    expect(solutionsUsed).toBe(true);
    expect(segments.map((s) => s.kind)).toEqual(['md', 'q', 'q', 'md']);
    expect(segments.at(-1)).toMatchObject({ kind: 'md' });
    expect((segments.at(-1) as { text: string }).text.trim()).toBe('Texto final.');
  });

  it('títulos «## Ejercicio N»: cada uno es una pregunta con lo que lleva debajo', () => {
    const md = ['## Ejercicio 1', 'Calcula $2+2$.', '', '- con calma', '', '## Ejercicio 2 (1 punto)', 'Dibuja un triángulo.', '', '## Soluciones', '### Ejercicio 1', '4', '### Ejercicio 2', 'Uno cualquiera.'].join('\n');
    const { items, solutionsUsed } = splitExercises(md);
    expect(items).toHaveLength(2);
    expect(items[0].question).toBe('**Ejercicio 1**\n\nCalcula $2+2$.\n\n- con calma');
    expect(items[1]).toMatchObject({ n: '2', answer: 'Uno cualquiera.' });
    expect(solutionsUsed).toBe(true);
  });

  it('si falta alguna solución, la sección se queda; números repetidos llevan clave distinta', () => {
    const md = ['1. a', '2. b', '', 'Bloque B', '', '1. c', '', '## Soluciones', '1. A'].join('\n');
    const { items, solutionsUsed, segments } = splitExercises(md);
    expect(items.map((i) => i.key)).toEqual(['1', '2', '1#2']);
    expect(items.map((i) => i.answer)).toEqual(['A', undefined, undefined]);
    expect(solutionsUsed).toBe(false);
    expect(segments.some((s) => s.kind === 'md' && s.text.includes('## Soluciones'))).toBe(true);
  });

  it('lo que va dentro de ``` no cuenta', () => {
    const { items } = splitExercises('```\n1. no\n```\n\n1. sí');
    expect(items.map((i) => i.question)).toEqual(['sí']);
  });
});

describe('marcas', () => {
  const items = [{ key: '1' }, { key: '2' }, { key: '3' }];
  it('cuenta, cambia y quita marcas', () => {
    let m = toggleMark({}, '1', 'ok');
    m = toggleMark(m, '2', 'fail');
    expect(tally(items, m)).toEqual({ ok: 1, fail: 1, todo: 1, total: 3 });
    m = toggleMark(m, '2', 'fail');
    expect(m).toEqual({ '1': 'ok' });
  });
  it('cerrar una vuelta la guarda en el historial (sin marcas, no)', () => {
    const at = new Date('2026-12-03T10:00:00Z');
    expect(finishRound(items, {}, [], at)).toEqual([]);
    expect(finishRound(items, { '1': 'ok', '3': 'fail' }, [], at)).toEqual([{ at: at.toISOString(), ok: 1, fail: 1, total: 3 }]);
  });
});
