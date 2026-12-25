// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { AppRoutes } from '@/App';
import { getLocale, initLocale, setLocale, t } from '@/i18n';

afterEach(async () => {
  localStorage.clear();
  delete window.bridgeApp;
  Object.defineProperty(navigator, 'languages', { value: ['en-US'], configurable: true });
  await setLocale('en');
  localStorage.clear();
});

describe('the interface language', () => {
  it('starts from the browser preference and falls back to English', async () => {
    Object.defineProperty(navigator, 'languages', { value: ['ru', 'de-AT'], configurable: true });
    await initLocale();
    expect(getLocale().code).toBe('de');
    expect(document.documentElement.lang).toBe('de');
    expect(t('nav.download')).toBe('App laden');
    Object.defineProperty(navigator, 'languages', { value: ['ru'], configurable: true });
    await initLocale();
    expect(getLocale().code).toBe('en');
  });

  it('keeps the person’s choice over the browser preference', async () => {
    Object.defineProperty(navigator, 'languages', { value: ['de'], configurable: true });
    localStorage.setItem('bridge.locale', 'ja');
    await initLocale();
    expect(getLocale().code).toBe('ja');
  });

  it('turns the page right to left for Arabic and back', async () => {
    await setLocale('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    await setLocale('en');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('the footer picker lists every language by its own name and translates the open page', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByText('What would you like to send?')).toBeInTheDocument();
    await user.click(screen.getByTestId('language-menu'));
    const list = within(screen.getByTestId('language-list'));
    for (const name of ['English', '简体中文', '日本語', '한국어', 'Français', 'Español', 'हिन्दी', 'العربية', 'Português (Brasil)', 'Deutsch']) {
      expect(list.getByText(name)).toBeInTheDocument();
    }
    await user.click(list.getByText('Deutsch'));
    await waitFor(() => {
      expect(screen.getByText('Was möchtest du senden?')).toBeInTheDocument();
    });
    expect(localStorage.getItem('bridge.locale')).toBe('de');
    expect(screen.getByTestId('language-menu')).toHaveAccessibleName('Sprache');
  });

  it('the app’s Settings holds the same choice as a branded dropdown', async () => {
    window.bridgeApp = { platform: 'ios', server: 'https://bridge.example.com' };
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await user.click(screen.getByTestId('app-settings-row'));
    const select = screen.getByTestId('language-select');
    expect(select).toHaveTextContent('English');
    await user.click(select);
    const list = screen.getByRole('listbox');
    expect(within(list).getAllByRole('option')).toHaveLength(10);
    expect(within(list).getByRole('option', { name: 'English' })).toHaveAttribute('aria-selected', 'true');
    await user.click(within(list).getByRole('option', { name: 'Français' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Réglages' })).toBeInTheDocument();
    });
    expect(getLocale().code).toBe('fr');
  });

  it('points About and For developers at Passwork in the chosen language', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('nav-about')).toHaveAttribute('href', 'https://passwork.pro/bridge/');
    expect(screen.getByTestId('nav-developers')).toHaveAttribute('href', 'https://passwork.pro/bridge/developers/');
    await user.click(screen.getByTestId('language-menu'));
    await user.click(within(screen.getByTestId('language-list')).getByText('简体中文'));
    await waitFor(() => {
      expect(screen.getByTestId('nav-about')).toHaveAttribute('href', 'https://passwork.pro/zh/bridge/');
    });
    expect(screen.getByTestId('nav-developers')).toHaveAttribute('href', 'https://passwork.pro/zh/bridge/developers/');
    await user.click(screen.getByTestId('language-menu'));
    await user.click(within(screen.getByTestId('language-list')).getByText('日本語'));
    await waitFor(() => {
      expect(screen.getByTestId('nav-about')).toHaveAttribute('href', 'https://passwork.pro/jp/bridge/');
    });
    await user.click(screen.getByTestId('language-menu'));
    await user.click(within(screen.getByTestId('language-list')).getByText('한국어'));
    await waitFor(() => {
      expect(screen.getByTestId('nav-about')).toHaveAttribute('href', 'https://passwork.pro/bridge/');
    });
    expect(screen.getByTestId('nav-developers')).toHaveAttribute('href', 'https://passwork.pro/bridge/developers/');
  });
});
