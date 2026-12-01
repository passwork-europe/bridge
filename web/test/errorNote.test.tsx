// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApiError } from '@/api/types';
import { ErrorNote } from '@/components/ErrorNote';
import { noticeOf } from '@/lib/errors';

describe('the error banner', () => {
  it('a request with no answer says so in the same words everywhere and names the button to press again', () => {
    const network = new ApiError('network', 'We could not reach the bridge. Try again.', 0, 'bridge.example.com: TypeError');
    expect(noticeOf(network, 'x', 'Open secure chat')).toEqual({
      title: "Can't reach the bridge",
      text: 'Check your connection and press Open secure chat again.',
      detail: 'bridge.example.com: TypeError',
    });
    // anything else keeps its own words, in a title alone
    expect(noticeOf(new ApiError('rate_limited', 'x', 429), 'x', 'Send')).toEqual({ title: 'Too many requests. Please try again later.' });
    expect(noticeOf(new Error('boom'), 'Could not send. Try again.', 'Send')).toEqual({ title: 'Could not send. Try again.' });
  });

  it('shows the title, the next step and where it was going, once, as an alert', () => {
    render(<ErrorNote notice={{ title: "Can't reach the bridge", text: 'Check your connection and press Send again.', detail: 'bridge.example.com: TypeError' }} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("Can't reach the bridge");
    expect(alert).toHaveTextContent('Check your connection and press Send again. (bridge.example.com: TypeError)');
    render(<ErrorNote notice={{ title: 'Could not connect. Try a new code.' }} />);
    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });
});
