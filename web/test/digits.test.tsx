// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { Digits } from '@/components/Digits';
import { MetaLine } from '@/components/MetaLine';

/** The characters drawn for the eye, in order, with `[n]` for a digit in its box. */
function drawn(root: HTMLElement): string {
  return Array.from(root.querySelectorAll('[data-char]'))
    .map((box) => {
      const char = box.getAttribute('data-char') ?? '';
      return /\d/u.test(char) ? `[${char}]` : char;
    })
    .join('');
}

describe('Digits: a number that keeps its width while it counts', () => {
  it('draws every digit of a countdown in a box of its own, and the colons between them as they are', () => {
    const { container } = render(<Digits text="23:59:51" />);
    expect(drawn(container)).toBe('[2][3]:[5][9]:[5][1]');
  });

  it('is read, selected and copied as the number itself, once: the boxes hold no text and are hidden from a screen reader', () => {
    const { container } = render(<Digits text="23:59:51" />);
    expect(container.textContent).toBe('23:59:51');
    expect(screen.getByText('23:59:51')).toHaveClass('visually-hidden');
    const boxes = container.querySelector('[aria-hidden="true"]');
    expect(boxes).not.toBeNull();
    expect(boxes?.textContent).toBe('');
    expect(boxes?.querySelectorAll('[data-char]')).toHaveLength(8);
  });

  it('leaves the words of a sentence as they are and boxes each number in it', () => {
    const { container } = render(
      <p>
        <Digits text="2 days 03:04:05 left" />
      </p>,
    );
    expect(container.textContent).toBe('2 days 03:04:05 left');
    expect(drawn(container)).toBe('[2][0][3]:[0][4]:[0][5]');
    // two numbers, each with what is read beside what is drawn
    expect(container.querySelectorAll('.visually-hidden')).toHaveLength(2);
    expect(Array.from(container.querySelectorAll('.visually-hidden')).map((el) => el.textContent)).toEqual(['2', '03:04:05']);
  });

  it('keeps a text with no number in it untouched', () => {
    const { container } = render(
      <p>
        <Digits text="Generating a code" />
      </p>,
    );
    expect(container.querySelector('p')?.innerHTML).toBe('Generating a code');
  });

  it('keeps a mark at the end of a number out of it: the full stop of a sentence is a word’s', () => {
    const { container } = render(
      <p>
        <Digits text="Changes in 0:59." />
      </p>,
    );
    expect(drawn(container)).toBe('[0]:[5][9]');
    expect(container.textContent).toBe('Changes in 0:59.');
  });
});

describe('the countdown of an open bridge', () => {
  it('is drawn in boxes and read as the time, under the test id the tests look for', () => {
    const view = { id: 'b', mode: 'secret', views: 0, maxViews: 1, expiresAt: new Date(Date.UTC(2030, 0, 2)).toISOString(), messages: [] } as unknown as Parameters<typeof MetaLine>[0]['view'];
    render(<MetaLine view={view} online now={Date.UTC(2030, 0, 1, 0, 0, 9)} />);
    const countdown = screen.getByTestId('countdown');
    expect(countdown.textContent).toBe('23:59:51');
    expect(drawn(countdown)).toBe('[2][3]:[5][9]:[5][1]');
  });

  it('stands alone in its tag in every language, so the tag can be drawn from the countdown itself', () => {
    const folder = join(__dirname, '..', 'src', 'i18n', 'messages');
    const catalogues = readdirSync(folder).filter((name) => name.endsWith('.json') && name !== 'untranslated.json');
    expect(catalogues.length).toBe(10);
    for (const name of catalogues) {
      const messages = JSON.parse(readFileSync(join(folder, name), 'utf8')) as Record<string, string>;
      expect(messages['common.expiresInCountdown'], name).toContain('<strong>{countdown}</strong>');
      // and the clock of the Cases page's showcase in its own
      expect(messages['cases.erasedIn'], name).toContain('<clock>{time}</clock>');
    }
  });
});
