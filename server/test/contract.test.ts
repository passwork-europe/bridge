// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const shared = read('shared/contract.d.ts');
const sharedNames = [...shared.matchAll(/^export (?:type|interface) (\w+)/gm)].map((m) => m[1] ?? '');

/** Names a file declares itself (`type X`, `interface X`, `class X`), not the ones it re-exports. */
function declared(source: string): string[] {
  return [...source.matchAll(/^(?:export )?(?:type|interface|class) (\w+)/gm)].map((m) => m[1] ?? '');
}

describe('the API contract is declared once', () => {
  it('has something to share', () => {
    expect(sharedNames).toEqual(expect.arrayContaining(['Role', 'ErrorCode', 'BridgeMode', 'Message', 'FileMessage', 'BridgeView', 'PresenceSide', 'BridgeEvent', 'NearbyEvent', 'PollResult']));
  });

  for (const path of ['server/src/types.ts', 'web/src/api/types.ts']) {
    it(`${path} does not declare a shared type again`, () => {
      const source = read(path);
      // The client adds its own `connection` event on top of the shared ones: that declaration is built from the shared type.
      const builtFromShared = (name: string): boolean => source.includes(`${name} = Shared${name} |`);
      const again = declared(source).filter((name) => sharedNames.includes(name) && !builtFromShared(name));
      expect(again).toEqual([]);
    });

    it(`${path} takes the shared types from the shared package`, () => {
      expect(read(path)).toContain("from '@passwork-bridge/shared'");
    });
  }

  it('lets neither side re-declare a shared name under another file', () => {
    // A copy anywhere in the API layers would mean the two sides can drift.
    for (const path of ['server/src/service.ts', 'server/src/app.ts', 'web/src/api/http.ts', 'web/src/api/memory.ts']) {
      expect(declared(read(path)).filter((name) => sharedNames.includes(name)), path).toEqual([]);
    }
  });
});
