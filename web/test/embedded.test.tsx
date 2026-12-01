// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { generateBridgeKey } from '@/crypto';
import { MemoryTransport } from '@/api/memory';

const memory = new MemoryTransport();
vi.mock('@transport', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/api/http')>()), get transport() { return memory; } }));

import { AppRoutes as App } from '@/App';

// This page runs in another site's frame.
vi.mock('@/lib/embed', async (original) => ({ ...(await original<typeof import('@/lib/embed')>()), isEmbedded: () => true }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a bridge page inside another site’s frame', () => {
  it('shows the link and nothing that acts on the bridge, and spends no view', async () => {
    const created = await memory.createBridge(3600, 2, 'chat');
    const { encoded } = await generateBridgeKey();
    localStorage.setItem(`bridge.owner.${created.bridgeId}`, created.ownerToken);
    render(
      <MemoryRouter initialEntries={[`/b/${created.bridgeId}#${encoded}`]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('embedded-link')).toBeInTheDocument();
    for (const name of [/delete/i, /share/i, /allow/i, /nearby/i]) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    const open = screen.getByTestId('embedded-open');
    expect(open).toHaveAttribute('href', expect.stringContaining(`/b/${created.bridgeId}#${encoded}`));
    expect(open).toHaveAttribute('target', '_blank');
    expect(open).toHaveAttribute('rel', expect.stringContaining('noopener'));
    await userEvent.click(screen.getByTestId('embedded-copy'));
    expect((await memory.getBridge(created.bridgeId, created.ownerToken)).views).toBe(0);
  });
});

describe('pairing inside another site’s frame', () => {
  it('has no way to enter a code, and does not join Nearby, so no dialog can be put over the emoji', async () => {
    const nearby = vi.spyOn(memory, 'nearby');
    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('tile-receive')).toBeInTheDocument();
    expect(screen.queryByTestId('go-connect')).not.toBeInTheDocument();
    expect(nearby).not.toHaveBeenCalled();
    unmount();

    render(
      <MemoryRouter initialEntries={['/connect']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/happens on Bridge’s own page|happens on Bridge's own page/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Letter 1 of 6')).not.toBeInTheDocument();
    expect(nearby).not.toHaveBeenCalled();
  });
});
