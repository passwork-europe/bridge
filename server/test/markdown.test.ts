// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import { blocksToHtml, headingId, parseMarkdown, safeHref } from '../src/public/markdown.js';
import { englishCatalogue } from '../src/public/files.js';

describe('public markdown', () => {
  it('escapes HTML and drops a link that is not http(s), a site path, or mailto', () => {
    const html = blocksToHtml(parseMarkdown('See <script>alert(1)</script> and [x](javascript:alert(1)) and [home](/cases).'));
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="/cases"');
    expect(safeHref('https://example.com/a')).toBe('https://example.com/a');
    expect(safeHref('//example.com')).toBeNull();
    expect(safeHref('mailto:support@passwork.pro')).toBe('mailto:support@passwork.pro');
    expect(safeHref('#preview-is-not-opening')).toBe('#preview-is-not-opening');
    expect(safeHref('#Which server')).toBeNull();
    expect(headingId('Preview is not opening')).toBe('preview-is-not-opening');
    expect(englishCatalogue()).toBe(englishCatalogue());
  });

  it('reads headings, lists and fenced code without treating the code as Markdown', () => {
    const blocks = parseMarkdown('# Title\n\n- one\n- **two**\n\n```\n# not a heading\n```\n');
    expect(blocks.map((block) => block.kind)).toEqual(['heading', 'list', 'code']);
    const html = blocksToHtml(blocks);
    expect(html).toContain('<h1 id="title">Title</h1>');
    expect(html).toContain('<strong>two</strong>');
    expect(html).toContain('<code># not a heading</code>');
    expect(html).not.toContain('<h1>not a heading</h1>');
  });
});
