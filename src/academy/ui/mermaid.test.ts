// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { palette } from './Mermaid';

describe('palette de Mermaid (B12)', () => {
  it('en modo claro usa texto oscuro y fondo blanco; en oscuro, al revés', () => {
    const el = document.createElement('div');
    const l = palette(el, 'light');
    const d = palette(el, 'dark');
    expect(l.background).toBe('#ffffff');
    expect(l.textColor).toBe('#17141f');
    expect(d.background).toBe('#0b0b11');
    expect(d.textColor).toBe('#e6e6ef');
  });
});
