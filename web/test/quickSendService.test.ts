// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/api/types';

const createBridge = vi.hoisted(() => vi.fn());
vi.mock('@/services/createBridge', () => ({ createBridge }));

import { createChat, QuickSendError, sendQuick } from '@/services/quickSend';

afterEach(() => {
  createBridge.mockReset();
});

describe('sendQuick', () => {
  it('turns a failed request into a message for the person', async () => {
    createBridge.mockRejectedValueOnce(new ApiError('internal', 'boom', 500));
    await expect(sendQuick({ text: 'hunter2', file: null })).rejects.toBeInstanceOf(QuickSendError);
  });

  it('turns an unexpected failure into the same kind of message', async () => {
    createBridge.mockRejectedValueOnce(new Error('network down'));
    await expect(sendQuick({ text: 'hunter2', file: null })).rejects.toThrow('Could not create the bridge');
  });

  it('says where a request that got no answer was going and why it failed', async () => {
    createBridge.mockRejectedValueOnce(new ApiError('network', 'We could not reach the bridge. Try again.', 0, 'bridge.example.com: TypeError'));
    await expect(sendQuick({ text: 'hunter2', file: null })).rejects.toThrow('We could not reach the bridge. Try again. (bridge.example.com: TypeError)');
  });

  it('refuses a text that is too long before any request is made', async () => {
    await expect(sendQuick({ text: 'a'.repeat(1024 * 1024), file: null })).rejects.toBeInstanceOf(QuickSendError);
    expect(createBridge).not.toHaveBeenCalled();
  });

  it('never puts the secret into the error message', async () => {
    createBridge.mockRejectedValueOnce(new Error('hunter2 leaked'));
    await expect(sendQuick({ text: 'hunter2', file: null })).rejects.not.toThrow('hunter2');
  });
});

describe('createChat', () => {
  it('resolves to the link the bridge was made at', async () => {
    createBridge.mockResolvedValueOnce('/b/abc#key');
    await expect(createChat()).resolves.toMatch(/\/b\/abc#key$/);
  });

  it('turns failures into a message for the person', async () => {
    createBridge.mockRejectedValueOnce(new ApiError('network', 'slow down', 429));
    await expect(createChat()).rejects.toBeInstanceOf(QuickSendError);
    createBridge.mockRejectedValueOnce(new Error('offline'));
    await expect(createChat()).rejects.toThrow('Could not create the chat');
  });
});
