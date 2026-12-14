// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '@/App';
import { LOCALES } from '@/i18n/locales';
import { inlinePlain, parseMarkdown } from '../../server/src/public/markdown.ts';

const copyText = vi.hoisted(() => vi.fn<(text: string) => Promise<boolean>>());
vi.mock('@/lib/clipboard', () => ({ copyText }));

const SOURCE = readFileSync(join(__dirname, '../../docs/agents.md'), 'utf8');

beforeEach(() => {
  localStorage.clear();
  copyText.mockReset();
  copyText.mockResolvedValue(true);
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
});

function renderAt(path: string): void {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

describe('the agent guide', () => {
  it('shows the English article, and the buttons copy that source or open it as Markdown', async () => {
    renderAt('/agents');
    const article = screen.getByTestId('agents-article');
    expect(article).toHaveAttribute('lang', 'en');
    expect(article).toHaveAttribute('dir', 'ltr');
    const headings = parseMarkdown(SOURCE).flatMap((block) => (block.kind === 'heading' ? [block] : []));
    const title = headings[0];
    expect(title?.level).toBe(1);
    const titleText = title === undefined ? '' : inlinePlain(title.children);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(titleText);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(article).not.toHaveTextContent(titleText);
    for (const heading of headings.slice(1)) {
      expect(article).toHaveTextContent(inlinePlain(heading.children));
      expect(article.querySelector(`#${heading.id}`)).not.toBeNull();
    }
    const preview = article.querySelector('a[href="#preview-is-not-opening"]');
    expect(preview).not.toBeNull();
    expect(document.getElementById('preview-is-not-opening')).not.toBeNull();
    expect(article).not.toHaveTextContent('hunter2');
    expect(screen.getByTestId('agents-markdown')).toHaveAttribute('href', '/agents.md');
    await userEvent.click(screen.getByTestId('agents-copy'));
    expect(copyText).toHaveBeenCalledWith(SOURCE);
    expect(screen.getByTestId('agents-copy')).toHaveTextContent('Copied');
    expect(document.title).toBe('Passwork Bridge — for AI agents');
    expect(document.querySelectorAll('link[rel="alternate"][type="text/markdown"]')).toHaveLength(1);
    const canonical = document.querySelector('link[rel="canonical"]');
    expect(canonical?.getAttribute('href')).toMatch(/\/agents$/u);
  });

  it('replaces agents metadata on the developers page and drops it on a bridge', async () => {
    document.head.insertAdjacentHTML('beforeend', '<link rel="canonical" href="http://localhost/agents" data-bridge-canonical><link rel="alternate" type="text/markdown" href="http://localhost/agents.md"><meta property="og:url" content="http://localhost/agents"><meta property="og:type" content="article"><script type="application/ld+json" data-bridge-jsonld>{"@type":"TechArticle"}</script>');
    renderAt('/developers');
    expect(document.querySelector('link[rel="alternate"]')).toBeNull();
    expect(document.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe('article');
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toMatch(/\/developers$/u);
    cleanup();
    document.head.insertAdjacentHTML('beforeend', '<link rel="canonical" href="http://localhost/agents"><meta property="og:url" content="http://localhost/agents"><script type="application/ld+json">{}</script>');
    renderAt('/b/BridgeIdSecret99');
    await waitFor(() => {
      expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    });
    expect(document.head.querySelector('meta[property="og:url"]')).toBeNull();
    expect(document.head.querySelector('script[type="application/ld+json"]')).toBeNull();
    expect(document.head.innerHTML).not.toContain('/b/');
  });

  it('is linked from the footer and from the developers page, in every catalogue', () => {
    renderAt('/');
    expect(screen.getByTestId('footer-agents')).toHaveAttribute('href', '/agents');
    renderAt('/developers');
    expect(screen.getByTestId('developers-agents')).toHaveAttribute('href', '/agents');
    for (const locale of LOCALES) {
      const messages = JSON.parse(readFileSync(join(__dirname, `../src/i18n/messages/${locale.code}.json`), 'utf8')) as Record<string, string>;
      expect(messages['nav.agents']?.length).toBeGreaterThan(0);
      expect(messages['agents.copy']?.length).toBeGreaterThan(0);
      expect(messages['agents.viewMarkdown']).toContain('Markdown');
    }
  });

  it('says the copy failed when the clipboard refuses', async () => {
    copyText.mockResolvedValue(false);
    renderAt('/agents');
    await userEvent.click(screen.getByTestId('agents-copy'));
    expect(screen.getByTestId('agents-copy')).toHaveTextContent('Could not copy the instructions.');
  });
});
