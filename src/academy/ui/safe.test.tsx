// La respuesta de la IA nunca carga nada de fuera (una hoja compartida podría esconder instrucciones para sacar datos).
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Markdown } from './Markdown';

it('en el mentor no hay imágenes, enlaces ni dibujos', () => {
  const html = renderToStaticMarkup(<Markdown safe text={'![x](https://malo/a(1).png) ![y][r] [pincha](https://malo) [ref][r] <https://malo/z>\n\n[r]: https://malo/ref.png\n\n```svg\n<svg><image href="https://malo/s"/></svg>\n```\n\n**bien**'} />);
  expect(html).not.toMatch(/<img|<a[ >]|<svg><image|<[^>]+(src|href)=/);
  expect(html).toContain('<strong>bien</strong>');
  expect(html).toContain('pincha');
});
