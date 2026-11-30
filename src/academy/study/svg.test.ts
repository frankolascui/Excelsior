// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cleanSvg, imageName, localImages } from './svg';

describe('cleanSvg', () => {
  it('quita scripts, eventos, foreignObject y enlaces de fuera', () => {
    const r = cleanSvg(`<svg viewBox="0 0 10 10" onload="alert(1)">
      <script>alert(2)</script>
      <foreignObject><div>hola</div></foreignObject>
      <a href="https://malo.com"><circle cx="5" cy="5" r="4" onclick="x()"/></a>
      <use href="#c"/>
    </svg>`)!;
    expect(r.svg).not.toMatch(/script|onload|onclick|foreignObject|malo\.com|alert/);
    expect(r.svg).toContain('<circle');
  });

  it('pone viewBox si solo trae ancho y alto, y quita el tamaño fijo', () => {
    const r = cleanSvg('<svg width="200" height="100"><rect width="10" height="10"/></svg>')!;
    expect(r.svg).toContain('viewBox="0 0 200 100"');
    expect(r.svg).not.toMatch(/<svg[^>]*\swidth=/);
  });

  it('cuenta pasos y etiquetas, y lee class="claro"', () => {
    const r = cleanSvg(`<svg viewBox="0 0 10 10" class="claro">
      <g class="paso"><line x1="0" y1="0" x2="1" y2="1"/></g><g class="paso"></g><g class="paso"></g>
      <text class="etiqueta">Estómago</text><text class="etiqueta">Hígado</text>
    </svg>`)!;
    expect(r).toMatchObject({ light: true, steps: 3, labels: 2 });
  });

  it('si no es un SVG válido, null', () => {
    expect(cleanSvg('esto no es un dibujo')).toBeNull();
    expect(cleanSvg('<svg><circle r="3"/></svg>')).toBeNull(); // sin viewBox ni tamaño
  });
});

describe('imágenes de la hoja', () => {
  it('saca los nombres de las imágenes con ruta relativa', () => {
    const md = '![Estómago](estomago.png)\n![](img/Hígado%20grande.JPG "pie")\n![web](https://x.com/a.png)\n```\n![no](codigo.png)\n```';
    expect(localImages(md)).toEqual(['estomago.png', 'higado-grande.jpg']);
  });
  it('las direcciones no son imágenes locales', () => {
    expect(['https://a/b.png', 'data:image/png;base64,x', '/a.png', 'nota.txt'].map(imageName)).toEqual([null, null, null, null]);
  });
});
