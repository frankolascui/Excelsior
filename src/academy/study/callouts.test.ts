import { describe, expect, it } from 'vitest';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import type { Root } from 'mdast';
import { calloutKind, insertCallout, remarkCallouts, remarkHighlight, remarkStarHeadings } from './callouts';

const run = (md: string, plugin: () => (t: Root) => void) => {
  const tree = unified().use(remarkParse).parse(md) as Root;
  plugin()(tree);
  return tree as any;
};

describe('recuadros con tipo', () => {
  it('quita la marca y pone la clase del tipo', () => {
    const t = run('> [!EXAMEN]\n> Esto cae seguro.', remarkCallouts);
    const bq = t.children[0];
    expect(bq.data.hProperties.className).toEqual(['callout', 'callout-examen']);
    expect(bq.children[0].children[0].value).toBe('Esto cae seguro.');
  });

  it('acepta minúsculas y tildes, y la marca en su propio párrafo', () => {
    const t = run('> [!Corrección]\n>\n> Estaba mal.', remarkCallouts);
    expect(t.children[0].data.hProperties.className).toEqual(['callout', 'callout-correccion']);
    expect(t.children[0].children).toHaveLength(1);
    expect(t.children[0].children[0].children[0].value).toBe('Estaba mal.');
  });

  it('un recuadro sin marca (o con una desconocida) se queda igual', () => {
    expect(run('> Idea suelta', remarkCallouts).children[0].data).toBeUndefined();
    const t = run('> [!RARO] hola', remarkCallouts);
    expect(t.children[0].data).toBeUndefined();
    expect(t.children[0].children[0].children[0].value).toContain('[!RARO]');
  });

  it('conoce las seis marcas', () => {
    expect(['IMAGINA', 'EXAMEN', 'MODELO', 'OJO', 'CORRECCION', 'CURRICULO', 'currículo'].map(calloutKind))
      .toEqual(['imagina', 'examen', 'modelo', 'ojo', 'correccion', 'curriculo', 'curriculo']);
  });
});

describe('subrayador ==texto==', () => {
  it('convierte ==x== en <mark>', () => {
    const p = run('Esto es ==muy importante== y ya.', remarkHighlight).children[0];
    expect(p.children.map((c: any) => c.type)).toEqual(['text', 'mark', 'text']);
    expect(p.children[1].children[0].value).toBe('muy importante');
    expect(p.children[1].data.hName).toBe('mark');
  });

  it('funciona con negrita dentro', () => {
    const p = run('==la **clave** es esta==', remarkHighlight).children[0];
    expect(p.children).toHaveLength(1);
    expect(p.children[0].children.map((c: any) => c.type)).toEqual(['text', 'strong', 'text']);
  });

  it('«a == b == c» (con espacios dentro) no es subrayado', () => {
    const p = run('si a == b == c entonces', remarkHighlight).children[0];
    expect(p.children.some((c: any) => c.type === 'mark')).toBe(false);
  });

  it('no toca el código ni los == sueltos', () => {
    const t = run('`a == b` y ==sin cerrar\n\n```\n==x==\n```', remarkHighlight);
    expect(t.children[0].children[0].type).toBe('inlineCode');
    expect(t.children[0].children.map((c: any) => c.value).join('')).toContain('==sin cerrar');
    expect(t.children[1].value).toBe('==x==');
  });
});

describe('apartados con ★', () => {
  it('quita la estrella y añade la insignia', () => {
    const h = run('## 9.2 ★ Las parejas', remarkStarHeadings).children[0];
    expect(h.children[0].value).toBe('9.2  Las parejas');
    expect(h.children[1].data.hProperties.className).toEqual(['exam-badge']);
  });
  it('los títulos sin ★ y los # no cambian', () => {
    expect(run('## Normal', remarkStarHeadings).children[0].children).toHaveLength(1);
    expect(run('# Título ★', remarkStarHeadings).children[0].children[0].value).toBe('Título ★');
  });
});

describe('insertCallout (botón «Recuadro ▾»)', () => {
  it('en una línea vacía mete la marca y deja el cursor dentro', () => {
    const r = insertCallout('Hola\n\n\nAdiós', 6, 6, 'examen');
    expect(r.text).toBe('Hola\n\n> [!EXAMEN]\n> \n\nAdiós');
    expect(r.text.slice(0, r.cursor)).toBe('Hola\n\n> [!EXAMEN]\n> ');
  });
  it('en mitad de una línea con texto, va debajo, separado', () => {
    const r = insertCallout('Hola\nAdiós', 2, 2, 'ojo');
    expect(r.text).toBe('Hola\n\n> [!OJO]\n> \n\nAdiós');
  });
  it('con texto elegido, lo mete en el recuadro', () => {
    const r = insertCallout('Antes\nuno\ndos\nDespués', 6, 13, 'modelo');
    expect(r.text).toBe('Antes\n\n> [!MODELO]\n> uno\n> dos\n\nDespués');
  });
  it('en una hoja vacía', () => {
    expect(insertCallout('', 0, 0, 'imagina').text).toBe('> [!IMAGINA]\n> ');
  });
});
