// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { AppRoutes } from '@/App';
import { DownloadDialog } from '@/components/DownloadDialog';
import { isOfficialInstance } from '@/lib/instance';

function setOfficial(on: boolean): void {
  document.querySelector('meta[name="bridge-instance"]')?.setAttribute('content', on ? 'official' : '');
}

describe('isOfficialInstance', () => {
  afterEach(() => {
    setOfficial(true);
  });

  it('is true when the server marked the page as official', () => {
    expect(isOfficialInstance()).toBe(true);
  });

  it('is false on a self-hosted copy', () => {
    setOfficial(false);
    expect(isOfficialInstance()).toBe(false);
  });
});

describe('self-hosted instance UI', () => {
  afterEach(() => {
    setOfficial(true);
  });

  it('hides Passwork privacy routes and the footer link', () => {
    setOfficial(false);
    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('footer-responsible')).not.toBeInTheDocument();
    expect(screen.getByTestId('footer-agents')).toHaveAttribute('href', '/agents');
  });

  it('points the Mac download at the official site', () => {
    setOfficial(false);
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: () => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15',
    });
    render(<DownloadDialog onClose={() => undefined} />);
    expect(screen.getByTestId('download-main')).toHaveAttribute('href', 'https://bridge.passwork.pro/download-macos');
    expect(screen.getByTestId('download-ios')).toHaveAttribute('href', 'https://bridge.passwork.pro/download-ios');
  });
});
