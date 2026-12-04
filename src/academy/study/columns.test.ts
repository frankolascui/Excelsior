import { describe, expect, it } from 'vitest';
import type { Element, Root } from 'hast';
import { rehypeFigureColumns } from './columns';

const el = (tagName: string, children: Element['children'] = [], className?: string[]): Element =>
  ({ type: 'element', tagName, properties: className ? { className } : {}, children });
const txt = (value: string) => ({ type: 'text' as const, value });
const fig = (lang: string) => el('pre', [el('code', [txt('A = punto(0,0)')], [`language-${lang}`])]);

describe('apartados con dibujos en dos columnas', () => {
  it('pone el texto a un lado y los dibujos al otro, solo donde hay dibujos', () => {
    const tree: Root = { type: 'root', children: [
      el('p', [txt('Intro')]),
      el('h2', [txt('1. Con dibujo')]),
      el('p', [txt('Explicación')]),
      fig('geometria'),
      el('ul', [el('li', [txt('punto')])]),
      el('p', [el('img', [])]),
      el('h2', [txt('2. Solo texto')]),
      el('p', [txt('Nada que dibujar')]),
      el('pre', [el('code', [txt('a -> b')])]),
    ] };
    rehypeFigureColumns()(tree);
    const tags = tree.children.map((n) => (n as Element).tagName + ((n as Element).properties?.className ? `.${((n as Element).properties.className as string[])[0]}` : ''));
    expect(tags).toEqual(['p', 'div.md-sec', 'h2', 'p', 'pre']);
    const sec = tree.children[1] as Element;
    expect(sec.children.map((n) => (n as Element).tagName)).toEqual(['h2', 'div', 'div']);
    expect((sec.children[1] as Element).children.map((n) => (n as Element).tagName)).toEqual(['p', 'ul']);
    expect((sec.children[2] as Element).children.map((n) => (n as Element).tagName)).toEqual(['pre', 'p']);
  });

  it('un apartado que solo tiene un dibujo no se parte (no quedaría texto al lado)', () => {
    const tree: Root = { type: 'root', children: [el('h2', [txt('Figura')]), fig('pizarra')] };
    rehypeFigureColumns()(tree);
    expect(tree.children.map((n) => (n as Element).tagName)).toEqual(['h2', 'pre']);
  });
});
