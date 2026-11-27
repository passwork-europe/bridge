// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';

import { bridgeLinkFrom } from '@/lib/qrScan';

const origin = 'https://bridge.example';

describe('bridgeLinkFrom', () => {
  it('opens a share link of this server with its key', () => {
    expect(bridgeLinkFrom('https://bridge.example/b/abc_DEF-123#KEY', origin)).toBe('/b/abc_DEF-123#KEY');
    expect(bridgeLinkFrom('  https://bridge.example/b/abc#k=KEY&o=1\n', origin)).toBe('/b/abc#k=KEY&o=1');
  });
  it('refuses another server, other paths, a missing key and plain text', () => {
    expect(bridgeLinkFrom('https://evil.example/b/abc#KEY', origin)).toBeNull();
    expect(bridgeLinkFrom('https://bridge.example.evil.example/b/abc#KEY', origin)).toBeNull();
    expect(bridgeLinkFrom('http://bridge.example/b/abc#KEY', origin)).toBeNull();
    expect(bridgeLinkFrom('https://user:pw@bridge.example/b/abc#KEY', origin)).toBeNull();
    expect(bridgeLinkFrom('https://bridge.example/connect#KEY', origin)).toBeNull();
    expect(bridgeLinkFrom('https://bridge.example/b/abc/extra#KEY', origin)).toBeNull();
    expect(bridgeLinkFrom('https://bridge.example/b/abc', origin)).toBeNull();
    expect(bridgeLinkFrom('https://bridge.example/b/abc#', origin)).toBeNull();
    expect(bridgeLinkFrom('WIFI:S:home;T:WPA;P:secret;;', origin)).toBeNull();
    expect(bridgeLinkFrom('', origin)).toBeNull();
  });
});
