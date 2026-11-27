// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server never reads the cryptography of a key exchange, but it checks the shapes the clients make
 * (`server/src/exchangeKeys.ts`). Those numbers and labels are written twice, there and in `web/src/crypto/labels.ts`;
 * this test is what keeps the two from drifting apart.
 */
import { describe, expect, it } from 'vitest';

import * as serverConfig from '../../server/src/config';
import * as server from '../../server/src/exchangeKeys';
import { CONNECT_CODE_ALPHABET as SERVER_CONNECT_ALPHABET } from '../../server/src/ids';
import { commitOwnerKey, generateGuestKey, generateOwnerKey, toBase64Url } from '@/crypto';
import * as labels from '@/crypto/labels';

const chars = (bytes: number): number => Math.ceil((bytes * 4) / 3);

describe('the labels the server shares with the web client', () => {
  it('agree on the lengths of the exchange values and their base64url text', () => {
    expect(server.OWNER_KEY_BYTES).toBe(labels.OWNER_KEY_BYTES);
    expect(server.GUEST_KEY_BYTES).toBe(labels.GUEST_KEY_BYTES);
    expect(server.WRAPPED_KEY_BYTES).toBe(labels.WRAPPED_KEY_BYTES);
    expect(server.OWNER_KEY_CHARS).toBe(chars(labels.OWNER_KEY_BYTES));
    expect(server.GUEST_KEY_CHARS).toBe(chars(labels.GUEST_KEY_BYTES));
    expect(server.WRAPPED_KEY_CHARS).toBe(chars(labels.WRAPPED_KEY_BYTES));
    expect(server.KEY_COMMITMENT_CHARS).toBe(chars(32));
  });

  it('agree on the version byte', async () => {
    expect(server.EXCHANGE_VERSION).toBe(labels.EXCHANGE_VERSION);
    expect(server.EXCHANGE_SUITE).toBe(labels.EXCHANGE_SUITE);
    const owner = await generateOwnerKey();
    const guest = await generateGuestKey();
    expect(server.isOwnerPublicKey(owner.publicKey)).toBe(true);
    expect(server.isGuestPublicKey(guest.publicKey)).toBe(true);
    // a key of another version is refused by the server
    const other = Buffer.from(owner.publicKey, 'base64url');
    other[0] = labels.EXCHANGE_VERSION + 1;
    expect(server.isOwnerPublicKey(other.toString('base64url'))).toBe(false);
    expect(toBase64Url(other)).toHaveLength(server.OWNER_KEY_CHARS);
  });

  it('agree on the commit labels, so the server and the client make the same commitment', async () => {
    expect(server.NEARBY_COMMIT_LABEL).toBe(labels.COMMIT_LABEL.nearby);
    expect(server.CONNECT_COMMIT_LABEL).toBe(labels.COMMIT_LABEL.connect);
    const { publicKey } = await generateOwnerKey();
    expect(server.keyCommitment(server.NEARBY_COMMIT_LABEL, publicKey)).toBe(await commitOwnerKey('nearby', publicKey));
    expect(server.keyCommitment(server.CONNECT_COMMIT_LABEL, publicKey)).toBe(await commitOwnerKey('connect', publicKey));
  });

  it('agree on the longest file header the server takes: the 4096 size class in an envelope, in base64url', () => {
    expect(serverConfig.FILE_HEADER_MAX_CHARS).toBe(chars(labels.MESSAGE_HEAD_BYTES + labels.PAD_BUCKETS[2]! + labels.TAG_BYTES));
    expect(serverConfig.CHUNK_OVERHEAD).toBe(labels.CHUNK_OVERHEAD);
  });

  it('agree on the connect code alphabet', () => {
    expect(SERVER_CONNECT_ALPHABET).toBe(labels.CONNECT_CODE_ALPHABET);
  });

  it('keep every label distinct, so no two purposes can share one', () => {
    const all = [labels.MESSAGE_LABEL, labels.FILE_CHUNK_LABEL, labels.EXCHANGE_LABEL, ...Object.values(labels.COMMIT_LABEL), ...Object.values(labels.SAS_LABEL)];
    expect(new Set(all).size).toBe(all.length);
    for (const label of all) expect(label.startsWith('passwork-bridge/')).toBe(true);
  });
});
