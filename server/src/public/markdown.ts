// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A small Markdown reader for the public pages. It understands headings, paragraphs, lists, fenced code,
 * inline code, emphasis and links. Anything else is text. The input is our own writing; the reader still
 * escapes HTML and refuses a link that is not a site path, https, or a plain mailto.
 */

export interface TextRun {
  readonly kind: 'text';
  readonly text: string;
}
export interface CodeRun {
  readonly kind: 'code';
  readonly text: string;
}
export interface StrongRun {
  readonly kind: 'strong';
  readonly children: readonly Inline[];
}
export interface EmRun {
  readonly kind: 'em';
  readonly children: readonly Inline[];
}
export interface LinkRun {
  readonly kind: 'link';
  readonly href: string;
  readonly children: readonly Inline[];
}
export type Inline = TextRun | CodeRun | StrongRun | EmRun | LinkRun;

export interface HeadingBlock {
  readonly kind: 'heading';
  readonly level: 1 | 2 | 3;
  /** Stable id shared by the server HTML and the React page, the same shape GitHub uses for the heading. */
  readonly id: string;
  readonly children: readonly Inline[];
}
export interface ParagraphBlock {
  readonly kind: 'paragraph';
  readonly children: readonly Inline[];
}
export interface ListBlock {
  readonly kind: 'list';
  readonly ordered: boolean;
  readonly items: readonly (readonly Inline[])[];
}
export interface CodeBlock {
  readonly kind: 'code';
  readonly text: string;
}
export type Block = HeadingBlock | ParagraphBlock | ListBlock | CodeBlock;

const MAILTO = /^mailto:[a-z0-9._+-]+@[a-z0-9.-]+$/iu;

const FRAGMENT = /^#[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** A link the page may print. Anything else is shown as text, so a pasted script cannot become a link. */
export function safeHref(href: string): string | null {
  if (/[\s"'<>\\]/.test(href)) return null;
  if (FRAGMENT.test(href)) return href;
  if (href.startsWith('/') && !href.startsWith('//')) return href;
  if (href.startsWith('https://')) return href;
  if (MAILTO.test(href)) return href;
  return null;
}

/** The visible words of an inline run, used for heading ids. */
export function inlinePlain(nodes: readonly Inline[]): string {
  return nodes
    .map((node) => {
      switch (node.kind) {
        case 'text':
        case 'code':
          return node.text;
        case 'strong':
        case 'em':
        case 'link':
          return inlinePlain(node.children);
        default: {
          const exhaustive: never = node;
          return exhaustive;
        }
      }
    })
    .join('');
}

/** GitHub-style heading id: lower case, punctuation dropped, words joined by hyphens. */
export function headingId(text: string): string {
  const slug = text
    .trim()
    .toLowerCase()
    .replace(/['’]/gu, '')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  return slug === '' ? 'section' : slug;
}

function uniqueHeadingId(used: Map<string, number>, text: string): string {
  const base = headingId(text);
  const seen = used.get(base) ?? 0;
  used.set(base, seen + 1);
  return seen === 0 ? base : `${base}-${String(seen)}`;
}

function headingLevel(marks: string): 1 | 2 | 3 | null {
  switch (marks) {
    case '#':
      return 1;
    case '##':
      return 2;
    case '###':
      return 3;
    default:
      return null;
  }
}

function parseInline(input: string, depth: number): readonly Inline[] {
  if (depth > 8) return [{ kind: 'text', text: input }];
  const out: Inline[] = [];
  let text = '';
  const flush = (): void => {
    if (text !== '') {
      out.push({ kind: 'text', text });
      text = '';
    }
  };
  let i = 0;
  while (i < input.length) {
    if (input.startsWith('`', i)) {
      const end = input.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ kind: 'code', text: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (input.startsWith('**', i)) {
      const end = input.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ kind: 'strong', children: parseInline(input.slice(i + 2, end), depth + 1) });
        i = end + 2;
        continue;
      }
    }
    if (input.startsWith('[', i)) {
      const close = input.indexOf(']', i + 1);
      if (close > i + 1 && input.charAt(close + 1) === '(') {
        const hrefEnd = input.indexOf(')', close + 2);
        if (hrefEnd > close + 2) {
          const href = safeHref(input.slice(close + 2, hrefEnd).trim());
          const children = parseInline(input.slice(i + 1, close), depth + 1);
          flush();
          if (href === null) out.push(...children);
          else out.push({ kind: 'link', href, children });
          i = hrefEnd + 1;
          continue;
        }
      }
    }
    if (input.startsWith('*', i) && !input.startsWith('**', i)) {
      const end = input.indexOf('*', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ kind: 'em', children: parseInline(input.slice(i + 1, end), depth + 1) });
        i = end + 1;
        continue;
      }
    }
    text += input.charAt(i);
    i += 1;
  }
  flush();
  return out;
}

function isOrderedItem(line: string): boolean {
  return /^\d{1,3}\. /u.test(line);
}

/** The blocks of a Markdown document. Fenced code is kept as written and is not read as Markdown. */
export function parseMarkdown(source: string): readonly Block[] {
  const lines = source.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  const blocks: Block[] = [];
  const headingIds = new Map<string, number>();
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    if (line.startsWith('```')) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').startsWith('```')) {
        body.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ kind: 'code', text: body.join('\n') });
      continue;
    }
    const heading = /^(#{1,3}) (.*)$/u.exec(line);
    if (heading) {
      const level = headingLevel(heading[1] ?? '');
      if (level !== null) {
        const children = parseInline(heading[2] ?? '', 0);
        blocks.push({ kind: 'heading', level, id: uniqueHeadingId(headingIds, inlinePlain(children)), children });
      }
      i += 1;
      continue;
    }
    if (line.startsWith('- ')) {
      const items: Inline[][] = [];
      while (i < lines.length && (lines[i] ?? '').startsWith('- ')) {
        items.push([...parseInline((lines[i] ?? '').slice(2), 0)]);
        i += 1;
      }
      blocks.push({ kind: 'list', ordered: false, items });
      continue;
    }
    if (isOrderedItem(line)) {
      const items: Inline[][] = [];
      while (i < lines.length && isOrderedItem(lines[i] ?? '')) {
        items.push([...parseInline((lines[i] ?? '').replace(/^\d{1,3}\. /u, ''), 0)]);
        i += 1;
      }
      blocks.push({ kind: 'list', ordered: true, items });
      continue;
    }
    const paragraph = [line];
    i += 1;
    while (i < lines.length) {
      const next = lines[i] ?? '';
      if (next.trim() === '' || next.startsWith('```') || next.startsWith('#') || next.startsWith('- ') || isOrderedItem(next)) break;
      paragraph.push(next);
      i += 1;
    }
    blocks.push({ kind: 'paragraph', children: parseInline(paragraph.join(' '), 0) });
  }
  return blocks;
}

/** The repository note at the top of a legal page is for people reading the file, not for the site. */
export function stripRepoNote(markdown: string): string {
  return markdown
    .split('\n')
    .filter((line) => !(line.trim().startsWith('*') && line.trim().endsWith('*') && line.includes('this file is the English source')))
    .join('\n');
}

export function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function inlineToHtml(nodes: readonly Inline[]): string {
  return nodes.map((node) => {
    switch (node.kind) {
      case 'text':
        return escapeHtml(node.text);
      case 'code':
        return `<code>${escapeHtml(node.text)}</code>`;
      case 'strong':
        return `<strong>${inlineToHtml(node.children)}</strong>`;
      case 'em':
        return `<em>${inlineToHtml(node.children)}</em>`;
      case 'link':
        return `<a href="${escapeHtml(node.href)}">${inlineToHtml(node.children)}</a>`;
      default: {
        const exhaustive: never = node;
        return exhaustive;
      }
    }
  }).join('');
}

function blockToHtml(block: Block): string {
  switch (block.kind) {
    case 'heading':
      return `<h${String(block.level)} id="${escapeHtml(block.id)}">${inlineToHtml(block.children)}</h${String(block.level)}>`;
    case 'paragraph':
      return `<p>${inlineToHtml(block.children)}</p>`;
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      const items = block.items.map((item) => `<li>${inlineToHtml(item)}</li>`).join('');
      return `<${tag}>${items}</${tag}>`;
    }
    case 'code':
      return `<pre><code>${escapeHtml(block.text)}</code></pre>`;
    default: {
      const exhaustive: never = block;
      return exhaustive;
    }
  }
}

/** HTML for the blocks. Tags come only from the reader; the document's own characters are escaped. */
export function blocksToHtml(blocks: readonly Block[]): string {
  return blocks.map(blockToHtml).join('');
}
