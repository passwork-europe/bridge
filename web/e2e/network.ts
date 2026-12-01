// SPDX-License-Identifier: AGPL-3.0-only
import { test } from '@playwright/test';

/**
 * A network of the test's own. Not a test file.
 *
 * The server calls devices "nearby" when their requests come from one address (server/src/nearby.ts), and every page of every test
 * comes from 127.0.0.1. Left there, a test that opens the list of devices nearby sees the pages of the tests running beside it: their
 * rows come and go, each fading in, under the wait for the animations to end and under axe's reading of the colours, and a name a test
 * asks for may be taken by another test's page.
 *
 * The server the tests start counts one proxy in front of it (BRIDGE_TRUST_PROXY in playwright.config.ts), so it reads a page's address
 * from X-Forwarded-For. These headers give the pages of one test an address no other test has: devices of the test find each other,
 * and nobody else's device is in their list. A retry gets another address, so nothing of the first try is in its way.
 *
 *     await page.context().setExtraHTTPHeaders(ownNetwork());                                // before the page's first request
 *     const phoneContext = await browser.newContext({ extraHTTPHeaders: ownNetwork() });     // a second device on that network
 */
export function ownNetwork(): { 'X-Forwarded-For': string } {
  return { 'X-Forwarded-For': addressOf('own') };
}

/** A network that is not the test's own and nobody else's: a device there must not be in the test's list. */
export function anotherNetwork(): { 'X-Forwarded-For': string } {
  return { 'X-Forwarded-For': addressOf('another') };
}

/** An address in 10.0.0.0/8 made from the test's id, the try and the turn of a repeat: a hash, FNV-1a, folded to the three free bytes. */
function addressOf(which: string): string {
  const info = test.info();
  const key = `${info.testId} ${String(info.repeatEachIndex)} ${String(info.retry)} ${which}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193) >>> 0;
  const folded = ((hash >>> 24) ^ hash) & 0xffffff;
  return `10.${String(folded >>> 16)}.${String((folded >>> 8) & 0xff)}.${String(folded & 0xff)}`;
}
