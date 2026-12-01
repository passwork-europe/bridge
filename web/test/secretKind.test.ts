// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import { looksLikePassword, splitPassword } from '@/lib/secretKind';

describe('telling a password from text', () => {
  it('takes one-line mixes of three kinds of character, or two over 16 characters', () => {
    for (const password of ['vT7#qL9!xR2@mK4s', 'Xq7vR2mL9p', 'Tr0ub4dor&3', 'ghp_a1b2c3d4e5f6g7h8', 'k7Q-p2Lx-9vRm']) {
      expect(looksLikePassword(password), password).toBe(true);
    }
  });

  it('leaves words, links, addresses, short and plain strings as text', () => {
    for (const text of ['hunter2 is my secret', 'Hello,', "Don't", 'Thanks!', 'password123', 'https://example.com/a1B', 'anna@company.com', 'Ab1!', 'correct horse battery staple', 'a'.repeat(70)]) {
      expect(looksLikePassword(text), text).toBe(false);
    }
  });

  it('splits a password from the note after it', () => {
    expect(splitPassword('vT7#qL9!xR2@mK4s\nStaging server')).toEqual({ password: 'vT7#qL9!xR2@mK4s', note: 'Staging server' });
    expect(splitPassword('vT7#qL9!xR2@mK4s')).toEqual({ password: 'vT7#qL9!xR2@mK4s', note: '' });
    expect(splitPassword('Hello there\nvT7#qL9!xR2@mK4s')).toBeNull();
  });
});
