// SPDX-License-Identifier: AGPL-3.0-only
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DownloadDialog } from '@/components/DownloadDialog';
import { IncomingDialog } from '@/components/IncomingDialog';
import { LocationMap } from '@/components/LocationMap';
import { forgetMacRelease } from '@/hooks/useMacRelease';
import type { Incoming } from '@/lib/nearbyGuest';

/*
 * A window puts the focus on its control once, when it opens (docs/specs/app-frame.md, FRAME-FOCUS-01). The page behind it
 * goes on drawing itself (a bridge counts its seconds down, once a second) and hands the window a callback made anew each
 * time: the window must not take the focus back from the control the person has moved it to, and Escape must still reach
 * the newest callback. Each window here is drawn again the way its page draws it.
 */

const offer: Incoming = {
  offerId: 'offer-1',
  from: { id: 'peer-1', name: 'Teal Otter', device: 'Mac · Safari' },
  mode: 'secret',
  ownerKeyHash: 'A'.repeat(43),
  ownerPublicKey: null,
  // the window never reads the key pair
  pair: {} as Incoming['pair'],
  emoji: null,
  phase: 'ask',
};

beforeEach(() => {
  forgetMacRelease();
  // the download window asks for the appcast; no answer is needed here
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: 404 }))));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a window drawn again by the page behind it', () => {
  it('a confirmation leaves the focus on the button the person went to, and Escape calls the newest Cancel', () => {
    const first = vi.fn();
    const second = vi.fn();
    const draw = (onCancel: () => void): React.JSX.Element => <ConfirmDialog open title="Delete this bridge?" text="Nobody will be able to open it." confirmLabel="Delete bridge" danger onConfirm={() => undefined} onCancel={onCancel} />;
    const { rerender } = render(draw(first));
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    const other = screen.getByRole('button', { name: 'Delete bridge' });
    other.focus();
    rerender(draw(second));
    expect(other).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('a confirmation that opens again puts the focus on Cancel again', () => {
    const draw = (open: boolean): React.JSX.Element => <ConfirmDialog open={open} title="Delete this bridge?" confirmLabel="Delete bridge" onConfirm={() => undefined} onCancel={() => undefined} />;
    const { rerender } = render(draw(true));
    screen.getByRole('button', { name: 'Delete bridge' }).focus();
    rerender(draw(false));
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(draw(true));
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('the map over the whole window leaves the focus on the control the person went to, and Escape calls the newest Close', () => {
    const first = vi.fn();
    const second = vi.fn();
    const draw = (onClose: () => void): React.JSX.Element => <LocationMap place={{ latitude: 51.500729, longitude: -0.124625, accuracy: null }} onClose={onClose} />;
    const { rerender } = render(draw(first));
    expect(screen.getByTestId('location-full-close')).toHaveFocus();
    const other = screen.getByTestId('location-zoom-in');
    other.focus();
    rerender(draw(second));
    expect(other).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('Get the Bridge app leaves the focus on the control the person went to, and Escape calls the newest Close', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Safari/605.1.15');
    const first = vi.fn();
    const second = vi.fn();
    const draw = (onClose: () => void): React.JSX.Element => <DownloadDialog onClose={onClose} />;
    const { rerender } = render(draw(first));
    const dialog = within(screen.getByTestId('download-dialog'));
    expect(dialog.getByRole('button', { name: 'Close' })).toHaveFocus();
    const other = dialog.getByTestId('download-main');
    other.focus();
    expect(other).toHaveFocus();
    rerender(draw(second));
    expect(other).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('a request from a device nearby leaves the focus where the person put it, and puts it on the new button when the step changes', () => {
    const first = vi.fn();
    const second = vi.fn();
    const draw = (incoming: Incoming, onDecline: () => void): React.JSX.Element => <IncomingDialog incoming={incoming} me={null} onAccept={() => undefined} onDecline={onDecline} />;
    const { rerender } = render(draw(offer, first));
    const dialog = screen.getByTestId('nearby-incoming');
    expect(within(dialog).getByRole('button', { name: 'Decline' })).toHaveFocus();
    // the scrolling middle of the request is a stop of its own
    const other = dialog.querySelector<HTMLElement>('[tabindex="0"]');
    expect(other).not.toBeNull();
    other?.focus();
    rerender(draw(offer, second));
    expect(other).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    // Accept and Decline give way to Cancel: the focus goes to it
    rerender(draw({ ...offer, phase: 'receiving' }, second));
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });
});
