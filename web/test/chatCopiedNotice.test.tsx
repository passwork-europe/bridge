// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ChatCopiedNotice } from '@/components/ChatCopiedNotice';

afterEach(cleanup);

describe('the yellow card that says the chat link is copied', () => {
  it('says only that the link is copied and to send it, and holds no link, no key', () => {
    render(<ChatCopiedNotice onClose={() => undefined} />);
    const card = screen.getByTestId('chat-copied-notice');
    expect(card).toHaveTextContent('The chat link is copied');
    expect(card).toHaveTextContent('Send it to the other person to start the secret chat.');
    expect(card).not.toHaveTextContent('Waiting');
    expect(card.textContent).not.toMatch(/https?:|\/b\/|#/);
    expect(card).toHaveAttribute('role', 'status');
  });

  it('keeps the copy icon the whole time: two sheets, no check mark', () => {
    render(<ChatCopiedNotice onClose={() => undefined} />);
    const icon = screen.getByTestId('chat-copied-notice').querySelector('svg');
    expect(icon?.querySelectorAll('path, rect')).toHaveLength(2);
    expect(icon?.querySelector('circle')).toBeNull();
  });

  it('stays until it is closed', async () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<ChatCopiedNotice onClose={onClose} />);
    vi.advanceTimersByTime(60_000);
    expect(screen.getByTestId('chat-copied-notice')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    vi.useRealTimers();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
