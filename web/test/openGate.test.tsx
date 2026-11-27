// SPDX-License-Identifier: AGPL-3.0-only
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OpenGate } from '@/components/OpenGate';

afterEach(cleanup);

function gate(onOpen: () => void = () => undefined): void {
  render(
    <MemoryRouter>
      <OpenGate onOpen={onOpen} />
    </MemoryRouter>,
  );
}

describe('the gate of a shared chat link', () => {
  it('says it is a secure chat, locked, and keeps the app window with its guide', () => {
    gate();
    expect(screen.getByRole('heading', { name: 'Someone shared a secure chat with you' })).toBeInTheDocument();
    expect(screen.getByText(/Text and files both ways, encrypted end to end/)).toBeInTheDocument();
    expect(screen.getByTestId('flow-guide')).toHaveAttribute('data-flow', 'guestGate');
    expect(screen.getAllByTestId('flow-step')).toHaveLength(3);
  });

  it('shows the chat as an empty locked prototype: no messages, a disabled composer', () => {
    gate();
    const locked = screen.getByTestId('locked-chat');
    expect(locked).toHaveTextContent('Locked until opened');
    expect(screen.getByRole('button', { name: 'Hide messages, locked' })).toBeDisabled();
    // the rows are outlines, hidden from assistive technology, with no text in them
    expect(locked.querySelector('[aria-hidden="true"]')?.textContent).toBe('');
    expect(screen.queryByRole('log')).toBeNull();
    expect(screen.getByRole('button', { name: 'Attach a file, locked' })).toBeDisabled();
    expect(screen.getByLabelText('Message, locked until the chat is opened')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send, locked' })).toBeDisabled();
  });

  it('spends the view only when Open chat is pressed', async () => {
    const onOpen = vi.fn();
    gate(onOpen);
    expect(onOpen).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Open chat' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
