import { describe, expect, it } from 'vitest';
import { hasFigures, splitPanes } from './panes';

describe('splitPanes', () => {
  it('separa por apartados y pone los dibujos a la derecha', () => {
    const md = [
      'Intro.', '',
      '## 1. Mediatriz', 'Texto uno.', '', '```geometria', 'A = punto(0, 0)', '```', '', 'Más texto.', '',
      '## 2. Esquema', '```', 'a → b', '```', '![Lámina](estomago.png)', '', '```mermaid', 'flowchart LR', 'A-->B', '```',
    ].join('\n');
    const p = splitPanes(md);
    expect(p).toHaveLength(3);
    expect(p[0]).toEqual({ text: 'Intro.', figures: '' });
    expect(p[1].text).toBe('## 1. Mediatriz\nTexto uno.\n\n\nMás texto.');
    expect(p[1].figures).toBe('```geometria\nA = punto(0, 0)\n```');
    expect(p[2].text).toBe('## 2. Esquema\n```\na → b\n```');
    expect(p[2].figures).toBe('![Lámina](estomago.png)\n\n```mermaid\nflowchart LR\nA-->B\n```');
    expect(hasFigures(p)).toBe(true);
  });

  it('un ## dentro de un bloque de código no parte el apartado; sin dibujos no hay panel', () => {
    const p = splitPanes('## A\n```\n## no\n```\ntexto');
    expect(p).toHaveLength(1);
    expect(hasFigures(p)).toBe(false);
  });

  it('los bloques compruebalo se quedan en el texto', () => {
    const p = splitPanes('## A\n\n```compruebalo\n0\n```\n');
    expect(p[0].figures).toBe('');
    expect(p[0].text).toContain('```compruebalo');
  });
});
