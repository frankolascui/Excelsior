// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { TextStyle, Color } from '@tiptap/extension-text-style';
import { cleanDocHtml } from './docclean';

const PX = 'data:image/png;base64,iVBORw0KGgo=';

describe('el editor y la limpieza no se pisan', () => {
  it('lo que el editor genera sobrevive a cleanDocHtml', () => {
    const ext = () => [StarterKit, Highlight.configure({ multicolor: true }), TextStyle, Color, TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Table.configure({ resizable: false }), TableRow, TableHeader, TableCell, Image.configure({ allowBase64: true }), TaskList, TaskItem.configure({ nested: true })];
    const ed = new Editor({ extensions: ext(), content: '<p>x</p>' });
    ed.chain().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
    ed.chain().setImage({ src: PX, alt: 'a' }).run();
    ed.chain().setTextAlign('center').run();
    ed.chain().selectAll().setColor('#dc2626').setHighlight({ color: '#fde047' }).run();
    ed.commands.setContent('<p>t</p>'); ed.chain().toggleTaskList().run();
    ed.commands.insertContentAt(0, '<table><tbody><tr><th><p>h</p></th></tr></tbody></table>');
    ed.chain().insertContentAt(0, { type: 'image', attrs: { src: PX } }).run();
    ed.chain().selectAll().setColor('#dc2626').setHighlight({ color: '#fde047' }).setTextAlign('center').run();
    const html = ed.getHTML();
    const clean = cleanDocHtml(html);
    for (const k of ['<table', '<th', 'data:image/png', 'data-type="taskList"']) {
      expect(html).toContain(k);
      expect(clean).toContain(k);
    }
    expect(clean).toMatch(/color: (#dc2626|rgb\(220, 38, 38\))/);
    expect(clean).toMatch(/background-color: (#fde047|rgb\(253, 224, 71\))/);
    // y se vuelve a cargar sin perder tabla ni imagen
    const ed2 = new Editor({ extensions: ext(), content: clean });
    expect(ed2.getHTML()).toContain('<table');
    expect(ed2.getHTML()).toContain('<img');
  });
});
