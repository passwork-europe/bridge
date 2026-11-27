// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A draft kept on one device (docs/format.md §10): the text of a message written without a connection, sealed under its own key
 * derived from the link key, so that nothing readable is kept at rest. It is not a message: it has no sender, no number and no
 * message id, and never leaves the device. It becomes a message (is sealed again, as a message) at the moment it is posted.
 */
import { fromBase64Url, toBase64Url } from './base64url';
import { DRAFT_LABEL } from './labels';
import { openBytes, sealBytes } from './primitives';
import { draftKey } from './subkeys';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function aad(bridgeId: string, draftId: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array([...encoder.encode(DRAFT_LABEL), 0, ...encoder.encode(bridgeId), 0, ...encoder.encode(draftId)]);
}

/** The draft as base64url text: `IV ‖ AES-256-GCM output`, bound to its bridge and to the message id it will be posted under. */
export async function sealDraft(linkKey: CryptoKey, bridgeId: string, draftId: string, text: string): Promise<string> {
  return toBase64Url(await sealBytes(await draftKey(linkKey), encoder.encode(text), aad(bridgeId, draftId)));
}

/** The text of a draft, or a DecryptError when it was altered or belongs to another bridge or another draft id. */
export async function openDraft(linkKey: CryptoKey, bridgeId: string, draftId: string, sealed: string): Promise<string> {
  return decoder.decode(await openBytes(await draftKey(linkKey), fromBase64Url(sealed), aad(bridgeId, draftId)));
}
