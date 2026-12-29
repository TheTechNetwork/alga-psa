// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { convertHtmlToBlockNote, convertMarkdownToBlockNote } from '../contentConversion';

describe('BlockNote conversion in a process without a DOM', () => {
  it('converts HTML and markdown and leaves no DOM globals behind', async () => {
    const fromHtml = await convertHtmlToBlockNote(
      '<table><tr><td>web01</td><td>CRITICAL</td></tr></table>',
      { flattenTables: true },
    );
    expect(JSON.stringify(fromHtml)).toContain('CRITICAL');

    const pending = convertMarkdownToBlockNote('# Title\n\n- item');
    // Not even while the result is awaited: other requests run in between.
    expect(typeof globalThis.window).toBe('undefined');
    expect(typeof globalThis.document).toBe('undefined');
    expect((await pending).map((block) => block.type)).toEqual(['heading', 'bulletListItem']);

    expect('window' in globalThis).toBe(false);
    expect('document' in globalThis).toBe(false);
  });
});
