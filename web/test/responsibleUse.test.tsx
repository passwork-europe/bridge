// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '@/App';
import { LOCALES } from '@/i18n/locales';

import en from '../src/i18n/messages/en.json';

const REPO = join(__dirname, '..', '..');
const KEYS = Object.keys(en).filter((key) => key.startsWith('responsible.'));
const ADDRESS = 'support@passwork.pro';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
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

describe('responsible use page (RU-01…RU-06)', () => {
  it('shows the manifesto: one heading, nine sections, the report button and the date', () => {
    renderAt('/responsible-use');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Built for trust, never for harm');
    const titles = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(titles).toEqual([
      'What Bridge is for',
      'Where we stand',
      'Every tool can be misused',
      'Who is responsible for what',
      'What we can and cannot do',
      'If you see abuse',
      'The law and your rights',
      'Who this covers',
    ]);
    const report = screen.getByTestId('report-abuse');
    expect(report.getAttribute('href')).toMatch(new RegExp(`^mailto:${ADDRESS}\\?`));
    expect(screen.getByTestId('responsible-updated')).toHaveTextContent('Last updated: November 8, 2026');
    expect(document.title).toBe('Passwork Bridge — responsible use');
  });

  it('puts the report address in the text and tells people to leave the key out', () => {
    renderAt('/responsible-use');
    expect(screen.getByText(new RegExp(`Write to ${ADDRESS} with the address`))).toBeInTheDocument();
    expect(screen.getByText(/up to the # sign/)).toBeInTheDocument();
  });

  it('lists what we cannot and can do in two columns', () => {
    renderAt('/responsible-use');
    const cannot = screen.getByRole('heading', { level: 3, name: 'We cannot' }).parentElement as HTMLElement;
    const can = screen.getByRole('heading', { level: 3, name: 'We can' }).parentElement as HTMLElement;
    expect(within(cannot).getAllByRole('listitem')).toHaveLength(3);
    expect(within(can).getAllByRole('listitem')).toHaveLength(3);
  });

  it('is linked from the footer', () => {
    renderAt('/cases');
    expect(screen.getByTestId('footer-responsible')).toHaveAttribute('href', '/responsible-use');
  });

  it('is in every one of the ten catalogues', () => {
    expect(KEYS.length).toBeGreaterThan(40);
    for (const locale of LOCALES) {
      const catalogue = JSON.parse(readFileSync(join(REPO, 'web/src/i18n/messages', `${locale.code}.json`), 'utf8')) as Record<string, string>;
      for (const key of [...KEYS, 'nav.responsible']) expect(catalogue[key], `${locale.code} ${key}`).toBeTruthy();
    }
  });

  it('has the same English text in docs/legal/responsible-use.md', () => {
    const doc = readFileSync(join(REPO, 'docs/legal/responsible-use.md'), 'utf8');
    for (const key of KEYS) {
      if (key === 'responsible.docTitle' || key === 'responsible.updated' || key === 'responsible.report' || key === 'responsible.back' || key === 'responsible.glanceLabel' || key === 'responsible.eyebrow') continue;
      const text = (en as Record<string, string>)[key] ?? '';
      expect(doc, key).toContain(text.replaceAll('{address}', ADDRESS));
    }
  });

  it('never promises what Bridge cannot do: no claim to read, scan or restore content', () => {
    const text = KEYS.map((key) => (en as Record<string, string>)[key]).join('\n');
    expect(text).not.toMatch(/we (monitor|moderate|scan every|read your)/i);
    expect(text).not.toMatch(/zero (liability|responsibility)/i);
  });
});
