import { describe, expect, it } from 'vitest';
import { splitChecks, withCheckSlots } from './checks';

const SHEET = `# Lengua · U9: las 14 figuras literarias

*Lee un apartado, tapa y responde «Compruébalo» sin mirar.*

> **Imagínalo así:** las figuras son trucos que usa el escritor…

\`\`\`
¿Se comparan dos cosas?
 ├─ con «como», «cual»… ──► SÍMIL
 └─ sin nexo ─────────────► METÁFORA
\`\`\`

## 9.2 ★ Las parejas que más se confunden
Texto del apartado.

**Compruébalo**
17. Identifica la figura: «El viento susurraba secretos a los árboles».
18. ¿Símil o metáfora?: «Tu pelo, oro fino».

## 9.3 Otro apartado
Más texto.

---

## Soluciones de «Compruébalo»

17. **Prosopopeya** (el viento hace una acción humana).
18. **Metáfora**, porque no hay nexo.
`;

describe('splitChecks', () => {
  it('une cada pregunta con su solución y quita la sección del final', () => {
    const { segments, solutionsUsed } = splitChecks(SHEET);
    expect(solutionsUsed).toBe(true);
    expect(segments.map((s) => s.kind)).toEqual(['md', 'checks', 'md']);
    const checks = segments[1];
    if (checks.kind !== 'checks') throw new Error();
    expect(checks.items).toEqual([
      { n: '17', question: 'Identifica la figura: «El viento susurraba secretos a los árboles».', answer: '**Prosopopeya** (el viento hace una acción humana).' },
      { n: '18', question: '¿Símil o metáfora?: «Tu pelo, oro fino».', answer: '**Metáfora**, porque no hay nexo.' },
    ]);
    const tail = segments[2].kind === 'md' ? segments[2].text : '';
    expect(tail).toContain('## 9.3 Otro apartado');
    expect(tail).not.toContain('Soluciones');
    expect(tail).not.toContain('---'); // la raya de antes de las soluciones también se va
  });

  it('la numeración puede empezar en cualquier número y se acepta «### Compruébalo»', () => {
    const md = '### compruébalo\n\n3. Uno\n4. Dos\n\n## Soluciones\n3. A\n4. B\n';
    const { segments, solutionsUsed } = splitChecks(md);
    expect(solutionsUsed).toBe(true);
    expect(segments).toEqual([{ kind: 'checks', items: [{ n: '3', question: 'Uno', answer: 'A' }, { n: '4', question: 'Dos', answer: 'B' }] }]);
  });

  it('numeración 1.1. con «**Comprueba sin mirar:**» (Dibujo Técnico)', () => {
    const md = '## 1. Trazados\n\n**Comprueba sin mirar:**\n1.1. ¿Qué es la mediatriz?\n1.2. ¿Y la bisectriz?\n\n## Soluciones\n1.1. La recta perpendicular por el punto medio.\n1.2. La que divide el ángulo en dos iguales.\n';
    const { segments, solutionsUsed } = splitChecks(md);
    expect(solutionsUsed).toBe(true);
    expect(segments[1]).toEqual({ kind: 'checks', items: [
      { n: '1.1', question: '¿Qué es la mediatriz?', answer: 'La recta perpendicular por el punto medio.' },
      { n: '1.2', question: '¿Y la bisectriz?', answer: 'La que divide el ángulo en dos iguales.' },
    ] });
  });

  it('acepta «Compruébalo (2 min)» y «### Comprueba»', () => {
    for (const mark of ['**Compruébalo** (2 min)', '### Comprueba', '__COMPRUEBALO:__']) {
      expect(splitChecks(`${mark}\n1. Uno\n`).segments[0].kind).toBe('checks');
    }
    expect(splitChecks('**Compruébalo esto que digo**\n1. Uno\n').segments).toHaveLength(1);
  });

  it('una solución puede ocupar varias líneas (y una pregunta también)', () => {
    const md = '**Compruébalo**\n1. Explica la diferencia\n   entre símil y metáfora.\n\nFin.\n\n### Soluciones\n1. El símil lleva nexo.\n   La metáfora no.\n\n   Ejemplo: «tu pelo, oro».\n';
    const { segments } = splitChecks(md);
    const c = segments[0];
    if (c.kind !== 'checks') throw new Error();
    expect(c.items[0].question).toBe('Explica la diferencia\nentre símil y metáfora.');
    expect(c.items[0].answer).toBe('El símil lleva nexo.\nLa metáfora no.\n\nEjemplo: «tu pelo, oro».');
    expect(segments[1]).toEqual({ kind: 'md', text: '\nFin.\n' });
  });

  it('si a una pregunta le falta la solución, la sección de soluciones se queda', () => {
    const md = '**Compruébalo**\n1. Uno\n2. Dos\n\n## Soluciones\n1. A\n';
    const { segments, solutionsUsed } = splitChecks(md);
    expect(solutionsUsed).toBe(false);
    const c = segments[0];
    if (c.kind !== 'checks') throw new Error();
    expect(c.items).toEqual([{ n: '1', question: 'Uno', answer: 'A' }, { n: '2', question: 'Dos' }]);
    expect(segments[1].kind === 'md' && segments[1].text).toContain('## Soluciones\n1. A');
  });

  it('una hoja sin «Compruébalo» queda igual, en un solo trozo', () => {
    const md = '# Hoja\n\n## Soluciones\n1. Algo\n';
    expect(splitChecks(md)).toEqual({ segments: [{ kind: 'md', text: md }], solutionsUsed: false });
  });

  it('no mira dentro de bloques de código', () => {
    const md = '```\n**Compruébalo**\n1. Falsa\n```\n\n## Soluciones\n1. X\n';
    expect(splitChecks(md).segments).toEqual([{ kind: 'md', text: md }]);
  });

  it('si cada bloque empieza en 1, las soluciones se reparten en orden', () => {
    const md = '**Compruébalo**\n1. A1\n\n## Dos\n**Compruébalo**\n1. B1\n\n## Soluciones\n### Uno\n1. Sol A\n### Dos\n1. Sol B\n';
    const { segments, solutionsUsed } = splitChecks(md);
    expect(solutionsUsed).toBe(true);
    const answers = segments.flatMap((s) => (s.kind === 'checks' ? s.items.map((i) => i.answer) : []));
    expect(answers).toEqual(['Sol A', 'Sol B']);
  });

  it('withCheckSlots deja un hueco «```compruebalo N» por bloque', () => {
    const { markdown, blocks } = withCheckSlots(splitChecks(SHEET).segments);
    expect(blocks).toHaveLength(1);
    expect(markdown).toContain('```compruebalo\n0\n```');
    expect(markdown).toContain('## 9.3 Otro apartado');
  });
});
