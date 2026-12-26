import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AchievementPopup } from './achievements-ui';
import type { AchievementDef } from './achievements';
import { sameName } from './game';
import { fieldMessage } from './forms-es';

const field = (v: Partial<ValidityState>, o: Partial<HTMLInputElement> = {}) =>
  fieldMessage({ validity: v as ValidityState, type: 'number', min: '', max: '', ...o });

describe('aviso de logros', () => {
  const def = (name: string) => ({ id: name, name, desc: `d-${name}`, tier: 1, icon: 'flag' }) as unknown as AchievementDef;
  it('varios a la vez salen en un solo aviso', () => {
    const html = renderToStaticMarkup(createElement(AchievementPopup, { queue: [def('A'), def('B'), def('C')], dismiss: () => {} }));
    expect(html.match(/achv-pop /g)).toHaveLength(1);
    expect(html).toContain('3 logros nuevos');
    expect(html).toContain('A · B · C');
  });
});

describe('arreglos de la prueba de usuario', () => {
  it('reconoce el mismo nombre sin tildes, mayúsculas ni espacios', () => {
    expect(sameName(' léer  más', 'Leer mas ')).toBe(true);
    expect(sameName('Leer', 'Leer 10 páginas')).toBe(false);
  });
  it('explica en español qué falla en un campo', () => {
    expect(field({ rangeOverflow: true }, { min: '0', max: '16' })).toBe('Pon un valor entre 0 y 16.');
    expect(field({ rangeUnderflow: true }, { min: '1' })).toBe('Como mínimo, 1.');
    expect(field({ valueMissing: true })).toBe('Rellena este campo.');
    expect(field({ typeMismatch: true }, { type: 'email' })).toContain('email');
  });
});
