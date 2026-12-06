import { describe, expect, it } from 'vitest';
import { fallbackFormat } from './images';

describe('fallbackFormat', () => {
  it('con WebP, WebP', () => { expect(fallbackFormat(true, 'image/png')).toBe('webp'); });
  it('sin WebP, un PNG se queda como está (transparencia)', () => { expect(fallbackFormat(false, 'image/png')).toBe('keep'); });
  it('sin WebP, una foto JPEG se recomprime en JPEG', () => { expect(fallbackFormat(false, 'image/jpeg')).toBe('jpeg'); });
});
