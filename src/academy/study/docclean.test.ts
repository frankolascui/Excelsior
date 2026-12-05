// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cleanDocHtml, cleanStyle } from './docclean';

const PX = 'data:image/png;base64,iVBORw0KGgo=';

describe('cleanDocHtml', () => {
  it('quita scripts y eventos', () => {
    const o = cleanDocHtml('<p onclick="x()">hola<script>alert(1)</script><img src="x" onerror="alert(1)"></p>');
    expect(o).not.toMatch(/script|onclick|onerror/i);
    expect(o).toContain('hola');
  });
  it('mantiene tablas y alineación', () => {
    const o = cleanDocHtml('<table><tbody><tr><th colspan="2">A</th></tr><tr><td style="text-align:center">1</td></tr></tbody></table>');
    expect(o).toContain('<table>');
    expect(o).toContain('colspan="2"');
    expect(o).toContain('text-align: center');
  });
  it('mantiene imágenes incrustadas y https, quita el resto', () => {
    expect(cleanDocHtml(`<img src="${PX}" alt="a">`)).toContain('data:image/png');
    expect(cleanDocHtml('<img src="https://x.org/a.png">')).toContain('https://x.org/a.png');
    expect(cleanDocHtml('<img src="data:image/svg+xml;base64,PHN2Zz4=">')).not.toContain('img');
    expect(cleanDocHtml('<img src="javascript:alert(1)">')).not.toContain('javascript');
    expect(cleanDocHtml('<img src="http://x.org/a.png">')).toContain('http://x.org');
  });
  it('enlaces: solo http(s), con rel seguro', () => {
    expect(cleanDocHtml('<a href="javascript:alert(1)">x</a>')).not.toContain('href');
    expect(cleanDocHtml('<a href="data:image/png;base64,AAAA">x</a>')).not.toContain('href');
    const o = cleanDocHtml('<a href="https://a.com">x</a>');
    expect(o).toContain('noopener');
  });
  it('estilos: solo alineación y colores válidos', () => {
    expect(cleanStyle('text-align:center; position:fixed; color:#ff0000; background-color: url(x)')).toBe('text-align: center; color: #ff0000');
    expect(cleanDocHtml('<p style="position:fixed;top:0">x</p>')).not.toContain('style');
    expect(cleanDocHtml('<span style="color: expression(alert(1))">x</span>')).not.toContain('expression');
  });
  it('tareas: casilla solo de tipo checkbox', () => {
    const o = cleanDocHtml('<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>a</p></div></li></ul>');
    expect(o).toContain('type="checkbox"');
    expect(cleanDocHtml('<input type="text" value="x">')).not.toContain('input');
  });
});
