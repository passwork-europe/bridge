// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ToastProvider, useToast } from '@/components/Toast';

function Buttons(): React.JSX.Element {
  const toast = useToast();
  return (
    <>
      <button type="button" onClick={() => { toast.notify('Copied'); }}>info</button>
      <button type="button" onClick={() => { toast.error('Could not copy the code.'); }}>error</button>
    </>
  );
}

describe('the notices that have no room on the screen', () => {
  it('an error notice is the banner in small: its own tint, an alert icon and the text; an info notice keeps its check', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Buttons />
      </ToastProvider>,
    );
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'error' }));
    });
    const error = screen.getByText('Could not copy the code.');
    expect(error.className).toMatch(/toastError/);
    expect(error.querySelector('svg')).not.toBeNull();
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'info' }));
    });
    const info = screen.getByText('Copied');
    expect(info.className).not.toMatch(/toastError/);
    expect(info.querySelector('svg')).not.toBeNull();
  });
});
