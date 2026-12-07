import { describe, expect, it } from 'vitest';
import { headingsOf, plainPreview, smartFormat, tidyText } from './format';
import { examCallouts, sectionsOf, starOnly, stripLeadingTitle } from './format';

describe('tidyText (al pegar)', () => {
  it('convierte viñetas raras en listas', () => {
    expect(tidyText('• uno\n● dos\n– tres\n→ cuatro')).toBe('- uno\n- dos\n- tres\n- cuatro\n');
  });
  it('respeta la sangría de las sublistas', () => {
    expect(tidyText('• padre\n\t◦ hijo')).toBe('- padre\n  - hijo\n');
  });
  it('numera bien y marca los apartados a), b)', () => {
    expect(tidyText('1) Emisor\n2) Receptor\na) primero')).toBe('1. Emisor\n2. Receptor\n- **a)** primero\n');
  });
  it('deja como mucho una línea en blanco seguida', () => {
    expect(tidyText('a\n\n\n\nb')).toBe('a\n\nb\n');
  });
  it('no confunde un guion de palabra con una viñeta', () => {
    expect(tidyText('físico-químico')).toBe('físico-químico\n');
  });
});

describe('smartFormat (botón Ordenar formato)', () => {
  it('mayúsculas → apartado y "Concepto: definición" → negrita', () => {
    const r = smartFormat('LOS ELEMENTOS DE LA COMUNICACIÓN\nEmisor: quien envía el mensaje.\nTipos de ruido:\n• físico');
    expect(r).toBe('## Los elementos de la comunicación\n**Emisor:** quien envía el mensaje.\n### Tipos de ruido\n- físico\n');
  });
  it('no toca lo que ya tiene formato', () => {
    const md = '# Título\n- **Emisor:** ya está\n$$a$$\n';
    expect(smartFormat(md)).toBe(md);
  });
});

describe('headingsOf (índice)', () => {
  it('saca ## y ### con identificadores únicos', () => {
    const r = headingsOf('# Tema\n## Ruido\n### Tipos\n## Ruido\n```\n## no es título\n```');
    expect(r).toEqual([
      { level: 2, text: 'Ruido', slug: 'ruido' },
      { level: 3, text: 'Tipos', slug: 'tipos' },
      { level: 2, text: 'Ruido', slug: 'ruido-1' },
    ]);
  });
});

describe('plainPreview', () => {
  it('quita las marcas de Markdown', () => {
    expect(plainPreview('¿Qué es el **emisor**?')).toBe('¿Qué es el emisor?');
    expect(plainPreview('## Título con _cursiva_ y `code`')).toBe('Título con cursiva y code');
    expect(plainPreview('Área: $\\pi r^2$')).toBe('Área: \\pi r^2');
  });
  it('una línea que empieza en negrita no es una viñeta', () => {
    expect(tidyText('**Total: 10 puntos.** Sin apuntes.\n* uno')).toBe('**Total: 10 puntos.** Sin apuntes.\n- uno\n');
  });
});

describe('stripLeadingTitle', () => {
  it('quita el # del principio si es el título de la hoja (sin mayúsculas ni signos)', () => {
    expect(stripLeadingTitle('# Lengua · U9: las figuras\n\nTexto', 'lengua u9 las figuras')).toBe('Texto');
    expect(stripLeadingTitle('\n#  Tema 2 — Conocimiento ★\nTexto', 'Tema 2: conocimiento')).toBe('Texto');
  });
  it('si no coincide o no está al principio, no toca nada', () => {
    expect(stripLeadingTitle('# Otro\nTexto', 'Tema')).toBe('# Otro\nTexto');
    expect(stripLeadingTitle('Intro\n# Tema\n', 'Tema')).toBe('Intro\n# Tema\n');
    expect(stripLeadingTitle('## Tema\n', 'Tema')).toBe('## Tema\n');
  });
});

describe('sectionsOf', () => {
  const md = 'Intro\n\n## Uno ★\nA\n### Uno.1\nB\n```\n## no es título\n```\n## Dos\nC';
  it('parte por ##, con los ### dentro y respetando los bloques de código', () => {
    const s = sectionsOf(md);
    expect(s.map((x) => x.heading?.text ?? null)).toEqual([null, 'Uno ★', 'Dos']);
    expect(s[0].body).toBe('Intro');
    expect(s[1].body).toBe('A\n### Uno.1\nB\n```\n## no es título\n```');
    expect(s.map((x) => x.star)).toEqual([false, true, false]);
    expect(s[1].heading?.slug).toBe(headingsOf(md)[0].slug);
  });
  it('sin ## devuelve solo la sección 0', () => {
    expect(sectionsOf('Solo texto')).toEqual([{ heading: null, body: 'Solo texto', star: false, raw: '' }]);
  });
});

describe('starOnly', () => {
  it('se queda con los ## con ★, los ### con ★ y los recuadros [!EXAMEN]', () => {
    const md = [
      '> [!EXAMEN]\n> Fecha clave', 'Intro normal',
      '## A ★', 'Todo esto entra',
      '## B', 'Esto no', '> [!EXAMEN]\n> Pero esto sí', '### B.1 ★', 'Y esto', '### B.2', 'Esto no',
      '## C', 'Nada aquí',
    ].join('\n\n');
    const out = starOnly(md);
    expect(out).toContain('Fecha clave');
    expect(out).toContain('## A ★\n\nTodo esto entra');
    expect(out).toContain('## B');
    expect(out).toContain('Pero esto sí');
    expect(out).toContain('### B.1 ★\n\nY esto');
    expect(out).not.toContain('Esto no');
    expect(out).not.toContain('## C');
    expect(out).not.toContain('Intro normal');
  });
  it('devuelve vacío si la hoja no marca nada', () => {
    expect(starOnly('## A\ntexto\n> nota')).toBe('');
  });
  it('examCallouts coge el recuadro entero', () => {
    expect(examCallouts('x\n> [!examen]\n> a\n> b\ny')).toEqual(['> [!examen]\n> a\n> b']);
  });
});

describe('bloques de código y sublistas (A7)', () => {
  it('tidyText no toca el contenido de un bloque ```', () => {
    const src = '```geometria\n• a\n1) b\n\n\n\n\tc\n```\n\n• fuera';
    const out = tidyText(src);
    expect(out).toContain('```geometria\n• a\n1) b\n\n\n\n\tc\n```');
    expect(out).toContain('- fuera');
  });
  it('smartFormat no convierte líneas de un bloque ``` en títulos', () => {
    const out = smartFormat('```pizarra\nOJO AQUÍ\nconcepto: valor\n```\n');
    expect(out).toContain('OJO AQUÍ');
    expect(out).not.toContain('## ');
    expect(out).not.toContain('**concepto');
  });
  it('una sublista con 4 espacios no se dedenta', () => {
    expect(tidyText('1. a\n    - b\n')).toContain('\n    - b');
  });
});
