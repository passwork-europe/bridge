// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '@/App';
import { LOCALES } from '@/i18n/locales';

import en from '../src/i18n/messages/en.json';

const REPO = join(__dirname, '..', '..');
const KEYS = Object.keys(en).filter((key) => key.startsWith('privacy.'));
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

describe('privacy page (PRIV-01…PRIV-04)', () => {
  it('shows the policy: one heading, thirteen sections, the date and the document title', () => {
    renderAt('/privacy');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('We can’t read what you send');
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Who is responsible',
      'What we do not collect',
      'What happens to what you send',
      'What the server sees while you use it',
      'Who else receives data',
      'Why we process it, and on what basis',
      'How long we keep it',
      'On your device',
      'Permissions in the apps',
      'Your own server',
      'Children',
      'Your rights',
      'Contact',
    ]);
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByTestId('privacy-updated')).toHaveTextContent('Last updated: December 16, 2026');
    expect(document.title).toBe('Passwork Bridge — privacy');
  });

  it('puts the contact address in the text', () => {
    renderAt('/privacy');
    expect(screen.getByText(new RegExp(`Write to ${ADDRESS}\\.`))).toBeInTheDocument();
  });

  it('is in every one of the ten catalogues, with the same placeholders as English', () => {
    expect(KEYS).toHaveLength(39);
    for (const locale of LOCALES) {
      const catalogue = JSON.parse(readFileSync(join(REPO, 'web/src/i18n/messages', `${locale.code}.json`), 'utf8')) as Record<string, string>;
      for (const key of KEYS) {
        expect(catalogue[key], `${locale.code} ${key}`).toBeTruthy();
        expect(catalogue[key]?.includes('{address}'), `${locale.code} ${key} placeholder`).toBe((en as Record<string, string>)[key]?.includes('{address}'));
      }
    }
  });

  it('has the same English text in docs/legal/privacy.md', () => {
    const doc = readFileSync(join(REPO, 'docs/legal/privacy.md'), 'utf8');
    for (const key of KEYS) {
      if (key === 'privacy.docTitle' || key === 'privacy.eyebrow') continue;
      expect(doc, key).toContain(((en as Record<string, string>)[key] ?? '').replaceAll('{address}', ADDRESS));
    }
  });

  it('claims nothing the product does not do: no analytics, no accounts, no reading of content', () => {
    const text = KEYS.map((key) => (en as Record<string, string>)[key]).join('\n');
    expect(text).not.toMatch(/we (monitor|moderate|read your|sell)/i);
    expect(text).not.toMatch(/100 ?%|military/i);
  });

  it('says what the code does about time and erasure (PRIV-07)', () => {
    const text = KEYS.map((key) => (en as Record<string, string>)[key]).join('\n');
    // The longest life of a bridge is 3 days (`01` "Limits"); a restart follows `09` "Engines".
    expect(text).toContain('after 3 days at most');
    expect(text).toContain('with MongoDB, bridges that have not expired remain');
    expect(text).not.toMatch(/held in memory only|erases everything/i);
    expect(text).not.toMatch(/7 days|after its last view|no third-party/i);
    expect(text).toMatch(/Apple/);
    expect(text).toMatch(/Google/);
  });

  it('names the controller and the supervisory authority (PRIV-08)', () => {
    const text = KEYS.map((key) => (en as Record<string, string>)[key]).join('\n');
    expect(text).toContain('Passwork Europe S.L.');
    expect(text).toContain('aepd.es');
  });

  it('puts the label of the map buttons in the text as the catalogue spells it', () => {
    const catalogue = en as Record<string, string>;
    expect(catalogue['privacy.othersI2']).toContain(`“${catalogue['location.showMap']}”`);
    expect(catalogue['privacy.othersI2']).toContain(`“${catalogue['location.openGoogle']}”`);
  });
});
