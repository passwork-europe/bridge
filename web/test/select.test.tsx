// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { Select } from '@/components/Select';

const OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'de', label: 'Deutsch' },
  { value: 'ar', label: 'العربية', lang: 'ar', dir: 'rtl' as const },
];

function Harness({ onPick }: { readonly onPick?: (value: string) => void }): React.JSX.Element {
  const [value, setValue] = useState('en');
  return (
    <>
      <label htmlFor="pick">Language</label>
      <Select
        id="pick"
        testId="pick"
        options={OPTIONS}
        value={value}
        onChange={(next) => {
          setValue(next);
          onPick?.(next);
        }}
      />
    </>
  );
}

describe('Select', () => {
  it('is a combobox named by its label, with a listbox that appears on a click and names its options', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole('combobox', { name: 'Language' });
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveTextContent('English');
    await user.click(box);
    expect(box).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('listbox', { name: 'Language' });
    expect(within(list).getAllByRole('option').map((option) => option.textContent)).toEqual(['English', 'Español', 'Deutsch', 'العربية']);
    expect(within(list).getByRole('option', { name: 'English' })).toHaveAttribute('aria-selected', 'true');
    expect(box.getAttribute('aria-activedescendant')).toBe(within(list).getByRole('option', { name: 'English' }).id);
  });

  it('moves with the arrows, Home and End, chooses with Enter and keeps the focus on the button', async () => {
    const user = userEvent.setup();
    const picks: string[] = [];
    render(<Harness onPick={(value) => picks.push(value)} />);
    const box = screen.getByRole('combobox');
    box.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Deutsch' }).id);
    await user.keyboard('{End}');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'العربية' }).id);
    await user.keyboard('{Home}');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'English' }).id);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(picks).toEqual(['es']);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveFocus();
    expect(box).toHaveTextContent('Español');
  });

  it('opens with Space, jumps to a choice by typing and closes with Escape without choosing', async () => {
    const user = userEvent.setup();
    const picks: string[] = [];
    render(<Harness onPick={(value) => picks.push(value)} />);
    const box = screen.getByRole('combobox');
    box.focus();
    await user.keyboard(' ');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('d');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Deutsch' }).id);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(box).toHaveFocus();
    expect(picks).toEqual([]);
  });

  it('Escape closes only the list: the key does not reach the window around it', async () => {
    const user = userEvent.setup();
    let reached = 0;
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') reached += 1;
    });
    render(<Harness />);
    await user.click(screen.getByRole('combobox'));
    await user.keyboard('{Escape}');
    expect(reached).toBe(0);
    await user.keyboard('{Escape}');
    expect(reached).toBe(1);
  });

  it('a click outside closes the list, and a click on a choice chooses it and names it in its own language', async () => {
    const user = userEvent.setup();
    const picks: string[] = [];
    const { container } = render(<Harness onPick={(value) => picks.push(value)} />);
    await user.click(screen.getByRole('combobox'));
    const arabic = screen.getByRole('option', { name: 'العربية' });
    expect(arabic.querySelector('[lang="ar"]')).toHaveAttribute('dir', 'rtl');
    await user.click(document.querySelector('[class*="scrim"]') ?? container);
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'العربية' }));
    expect(picks).toEqual(['ar']);
    expect(screen.getByRole('combobox')).toHaveTextContent('العربية');
  });
});
