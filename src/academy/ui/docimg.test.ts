// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { MAX_DOC_CHARS, MAX_IMG } from './DocEditor';

describe('límite de imágenes del Material', () => {
  it('una imagen al máximo, en base64, cabe en la fila (500 000 caracteres)', () => {
    expect(Math.ceil(MAX_IMG / 3) * 4 + 200).toBeLessThan(MAX_DOC_CHARS);
  });
});
