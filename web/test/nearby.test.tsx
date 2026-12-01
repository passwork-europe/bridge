// SPDX-License-Identifier: AGPL-3.0-only
import { bind } from './support/binding';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { commitOwnerKey, decryptText, generateBridgeKey, generateGuestKey, generateOwnerKey, importBridgeKey, unwrapBridgeKey, wrapBridgeKey } from '@/crypto';
import { MemoryTransport } from '@/api/memory';
import type { NearbyEvent, NearbyPeer } from '@/api/types';

const memory = new MemoryTransport();
vi.mock('@transport', () => ({ get transport() { return memory; } }));

import { AppRoutes as App } from '@/App';
import { describeDevice, SAS_EMOJI, sasEmoji } from '@/lib/nearby';
import { sealText } from '@/services/outgoing';
import { getClaimToken } from '@/lib/storage';

function renderAt(path: string): ReturnType<typeof render> {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

/** Waits until `device` sees the page under test in its list, and returns it as a peer. */
async function pageSeenBy(device: { events: NearbyEvent[] }): Promise<NearbyPeer> {
  let peer: NearbyPeer | undefined;
  await waitFor(
    () => {
      const latest = [...device.events].reverse().find((e) => e.type === 'peers');
      peer = latest?.type === 'peers' ? latest.peers[0] : undefined;
      expect(peer).toBeDefined();
    },
    { timeout: 5000 },
  );
  return peer as NearbyPeer;
}

/** Another device on the same network, driven by the test. */
function otherDevice(device = 'iPhone · Safari'): {
  events: NearbyEvent[];
  me: () => NearbyPeer;
  token: () => string;
  next: <T extends NearbyEvent['type']>(type: T) => Promise<Extract<NearbyEvent, { type: T }>>;
  leave: () => void;
} {
  const events: NearbyEvent[] = [];
  const leave = memory.nearby(device, null, (event) => events.push(event));
  const hello = (): Extract<NearbyEvent, { type: 'hello' }> => {
    const found = events.find((e) => e.type === 'hello');
    if (found?.type !== 'hello') throw new Error('not joined yet');
    return found;
  };
  return {
    events,
    me: () => hello().me,
    token: () => hello().token,
    next: async (type) => {
      let found: NearbyEvent | undefined;
      await waitFor(
        () => {
          found = [...events].reverse().find((e) => e.type === type);
          expect(found).toBeDefined();
        },
        { timeout: 5000 },
      );
      return found as never;
    },
    leave,
  };
}

beforeEach(() => {
  memory.bridges.clear();
  memory.sessions.clear();
  memory.presences.clear();
  memory.offers.clear();
  localStorage.clear();
  sessionStorage.clear();
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('nearby helpers', () => {
  it('names the device and the browser from the user agent', () => {
    expect(describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari');
    expect(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36')).toBe('Mac · Chrome');
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0')).toBe('Windows PC · Edge');
    expect(describeDevice('Mozilla/5.0 (Linux; Android 14) Gecko/20100101 Firefox/131.0')).toBe('Android phone · Firefox');
    expect(describeDevice('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) CriOS/130.0 Mobile Safari/604.1')).toBe('iPad · Chrome');
    expect(describeDevice('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36')).toBe('Linux computer · Chrome');
    expect(describeDevice('curl/8.0')).toBe('Computer · a browser');
  });

  it('derives the same four emoji from the same two keys, and others from other keys', async () => {
    expect(new Set(SAS_EMOJI.map((e) => e.emoji)).size).toBe(64);
    expect(new Set(SAS_EMOJI.map((e) => e.name)).size).toBe(64);
    const owner = await generateOwnerKey();
    const guest = await generateGuestKey();
    const other = await generateGuestKey();
    const a = await sasEmoji('nearby', owner.publicKey, guest.publicKey);
    expect(a).toHaveLength(4);
    expect(await sasEmoji('nearby', owner.publicKey, guest.publicKey)).toEqual(a);
    // a swapped key gives other emoji (the odds of a match are 1 in 16 777 216; three tries all matching would be absurd)
    const swapped = await Promise.all([other, await generateGuestKey(), await generateGuestKey()].map((pair) => sasEmoji('nearby', owner.publicKey, pair.publicKey)));
    expect(swapped.every((emoji) => JSON.stringify(emoji) === JSON.stringify(a))).toBe(false);
  });
});

describe('the commitment to the owner key', () => {
  it('is a fixed-size hash of the key: the same key gives the same value, any other key another one', async () => {
    const owner = await generateOwnerKey();
    const other = await generateOwnerKey();
    const hash = await commitOwnerKey('nearby', owner.publicKey);
    expect(hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await commitOwnerKey('nearby', owner.publicKey)).toBe(hash);
    expect(await commitOwnerKey('nearby', other.publicKey)).not.toBe(hash);
    await expect(commitOwnerKey('nearby', 'AAAA')).rejects.toThrow();
    // the same value the server computes for the check at the reveal (docs/api.md)
    const { createHash } = await import('node:crypto');
    const expected = createHash('sha256').update('passwork-bridge/nearby/commit/v2').update(Buffer.from([0])).update(Buffer.from(owner.publicKey, 'base64url')).digest('base64url');
    expect(hash).toBe(expected);
  });
});

describe('nearby in the memory transport', () => {
  it('walks an offer through answer, accept and key, and refuses the wrong device', async () => {
    const owner = otherDevice('Mac · Chrome');
    const guest = otherDevice();
    await owner.next('hello');
    await guest.next('hello');
    const created = await memory.createBridge(3600, 1, 'secret');
    await expect(memory.nearbyOffer(owner.token(), { to: owner.me().id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: 'AAAA' })).rejects.toThrow(/no longer nearby/);
    await expect(memory.nearbyOffer(owner.token(), { to: guest.me().id, bridgeId: created.bridgeId, ownerToken: 'nope', ownerKeyHash: 'AAAA' })).rejects.toThrow(/does not open/);
    await expect(memory.nearbyOffer('nobody', { to: guest.me().id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: 'AAAA' })).rejects.toThrow(/no longer nearby/);
    const { offerId } = await memory.nearbyOffer(owner.token(), { to: guest.me().id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: 'AAAA' });
    expect(await guest.next('offer')).toMatchObject({ offerId, mode: 'secret', from: { device: 'Mac · Chrome' } });
    expect(await guest.next('offer')).not.toHaveProperty('ownerPublicKey');
    await expect(memory.nearbyAccept({ token: guest.token(), offerId })).rejects.toThrow(/Compare the emoji/);
    await expect(memory.nearbyAnswer({ token: owner.token(), offerId, guestPublicKey: 'BBBB' })).rejects.toThrow(/not for this device/);
    await memory.nearbyAnswer({ token: guest.token(), offerId, guestPublicKey: 'BBBB' });
    await expect(memory.nearbyAnswer({ token: guest.token(), offerId, guestPublicKey: 'BBBB' })).rejects.toThrow(/already answered/);
    expect(await owner.next('answer')).toMatchObject({ guestPublicKey: 'BBBB' });
    await expect(memory.nearbyReveal({ token: guest.token(), offerId, ownerPublicKey: 'AAAA' })).rejects.toThrow(/Only the device/);
    await memory.nearbyReveal({ token: owner.token(), offerId, ownerPublicKey: 'AAAA' });
    await expect(memory.nearbyReveal({ token: owner.token(), offerId, ownerPublicKey: 'AAAA' })).rejects.toThrow(/not answered/);
    expect(await guest.next('reveal')).toEqual({ type: 'reveal', offerId, ownerPublicKey: 'AAAA' });
    await expect(memory.nearbyKey({ token: owner.token(), offerId, ownerToken: created.ownerToken, wrappedKey: 'CCCC' })).rejects.toThrow(/not accepted/);
    await expect(memory.nearbyAccept({ token: owner.token(), offerId })).rejects.toThrow(/not for this device/);
    await memory.nearbyAccept({ token: guest.token(), offerId });
    await owner.next('accepted');
    await expect(memory.nearbyKey({ token: guest.token(), offerId, ownerToken: created.ownerToken, wrappedKey: 'CCCC' })).rejects.toThrow(/Only the device/);
    await memory.nearbyKey({ token: owner.token(), offerId, ownerToken: created.ownerToken, wrappedKey: 'CCCC' });
    const ready = await guest.next('ready');
    expect(ready).toMatchObject({ bridgeId: created.bridgeId, wrappedKey: 'CCCC' });
    expect((await memory.getBridge(created.bridgeId, ready.claimToken)).role).toBe('guest');
    // no view left: a new offer is refused
    await expect(memory.nearbyOffer(owner.token(), { to: guest.me().id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: 'AAAA' })).rejects.toThrow(/No views left/);
    // declining, and leaving, close the offer on both sides
    const second = await memory.createBridge(3600, 2, 'chat');
    const again = await memory.nearbyOffer(owner.token(), { to: guest.me().id, bridgeId: second.bridgeId, ownerToken: second.ownerToken, ownerKeyHash: 'AAAA' });
    await memory.nearbyDecline({ token: guest.token(), offerId: again.offerId });
    expect(await owner.next('closed')).toEqual({ type: 'closed', offerId: again.offerId, reason: 'declined' });
    await expect(memory.nearbyDecline({ token: owner.token(), offerId: 'missing' })).resolves.toBeUndefined();
    const third = await memory.nearbyOffer(owner.token(), { to: guest.me().id, bridgeId: second.bridgeId, ownerToken: second.ownerToken, ownerKeyHash: 'AAAA' });
    guest.leave();
    expect(await owner.next('closed')).toEqual({ type: 'closed', offerId: third.offerId, reason: 'gone' });
    owner.leave();
  });
});

describe('nearby on the page', () => {
  it('sends a secret to a device nearby: both screens show the same emoji, the key goes over wrapped', async () => {
    const user = userEvent.setup();
    const phone = otherDevice();
    const created = await memory.createBridge(3600, 1, 'secret');
    const { key, encoded } = await generateBridgeKey();
    await memory.postMessage(created.bridgeId, created.ownerToken, await sealText(key, 'wifi password', { bridgeId: created.bridgeId, from: 'owner' }));
    localStorage.setItem(`bridge.owner.${created.bridgeId}`, created.ownerToken);
    renderAt(`/b/${created.bridgeId}#${encoded}`);

    await user.click(await screen.findByRole('button', { name: 'Share' }));
    await user.click(screen.getByRole('tab', { name: 'Nearby' }));
    const nearby = screen.getByTestId('nearby');
    const peer = await within(nearby).findByTestId('nearby-peer', {}, { timeout: 5000 });
    expect(peer).toHaveTextContent(phone.me().name);
    expect(peer).toHaveTextContent('iPhone · Safari');
    expect(nearby).toHaveTextContent(/This device is [A-Z][a-z]+ [A-Z][a-z]+/);
    await user.click(within(peer).getByRole('button', { name: `Send to ${phone.me().name}` }));

    // the phone gets the offer and answers with its own key
    const offer = await phone.next('offer');
    expect(offer.mode).toBe('secret');
    // the offer shows no key, only a commitment to it
    expect(offer).not.toHaveProperty('ownerPublicKey');
    expect(offer.ownerKeyHash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const pair = await generateGuestKey();
    expect(phone.events.some((e) => e.type === 'reveal')).toBe(false);
    await memory.nearbyAnswer({ token: phone.token(), offerId: offer.offerId, guestPublicKey: pair.publicKey });
    // only after the answer does the owner show its key, and it is the one committed to
    const revealed = await phone.next('reveal');
    expect(await commitOwnerKey('nearby', revealed.ownerPublicKey)).toBe(offer.ownerKeyHash);
    const expected = await sasEmoji('nearby', revealed.ownerPublicKey, pair.publicKey);
    const shown = await screen.findByTestId('nearby-emoji', {}, { timeout: 5000 });
    expect(shown).toHaveTextContent(expected.map((e) => e.emoji).join(''));
    expect(shown).toHaveAccessibleName(expected.map((e) => e.name).join(', '));
    // the phone says yes before this person has compared anything: that alone releases nothing
    await memory.nearbyAccept({ token: phone.token(), offerId: offer.offerId });
    await waitFor(() => {
      expect(screen.getByTestId('nearby-match')).toBeInTheDocument();
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(phone.events.some((e) => e.type === 'ready')).toBe(false);

    // this person compared the two screens and presses Match: the key goes over, wrapped for the phone alone
    await user.click(screen.getByTestId('nearby-match'));
    const ready = await phone.next('ready');
    expect(ready.bridgeId).toBe(created.bridgeId);
    expect(await unwrapBridgeKey(pair, revealed.ownerPublicKey, ready.wrappedKey, { flow: 'nearby', id: offer.offerId })).toBe(encoded);
    const view = await memory.getBridge(created.bridgeId, ready.claimToken);
    expect(view.role).toBe('guest');
    expect(await decryptText(await importBridgeKey(encoded), view.messages[0]?.kind === 'text' ? view.messages[0].body : '', bind('owner', view.messages[0]?.id ?? '', created.bridgeId))).toBe('wifi password');
    expect(await screen.findByTestId('nearby-sent')).toHaveTextContent(`Sent to ${phone.me().name}`);
    phone.leave();
  });

  it('tells the owner when the other device says no, and lets them pick again', async () => {
    const user = userEvent.setup();
    const phone = otherDevice();
    const created = await memory.createBridge(3600, 2, 'chat');
    const { encoded } = await generateBridgeKey();
    localStorage.setItem(`bridge.owner.${created.bridgeId}`, created.ownerToken);
    renderAt(`/b/${created.bridgeId}#${encoded}`);
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    await user.click(screen.getByRole('tab', { name: 'Nearby' }));
    await user.click(within(await screen.findByTestId('nearby-peer', {}, { timeout: 5000 })).getByRole('button', { name: /^Send to/ }));
    const offer = await phone.next('offer');
    expect(offer.mode).toBe('chat');
    await memory.nearbyDecline({ token: phone.token(), offerId: offer.offerId });
    expect(await screen.findByTestId('nearby-closed')).toHaveTextContent(`${phone.me().name} said no.`);
    await user.click(screen.getByRole('button', { name: 'Back to the list' }));
    // cancelling from this side tells the phone
    await user.click(within(await screen.findByTestId('nearby-peer')).getByRole('button', { name: /^Send to/ }));
    let secondId = offer.offerId;
    await waitFor(() => {
      const latest = [...phone.events].reverse().find((e) => e.type === 'offer');
      secondId = latest?.type === 'offer' ? latest.offerId : offer.offerId;
      expect(secondId).not.toBe(offer.offerId);
    });
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(phone.events.at(-1)).toEqual({ type: 'closed', offerId: secondId, reason: 'cancelled' });
    });
    phone.leave();
  });

  it('on the other device: shows who offers what with the emoji, and opens the bridge once accepted', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const laptop = otherDevice('Mac · Chrome');
    const pagePeer = await pageSeenBy(laptop);
    // the home page says under which name it is visible
    expect(await screen.findByTestId('nearby-badge')).toHaveTextContent(`Visible nearby as ${pagePeer.name}`);
    // the how lives in a small “i”: a hint on mouse hover or keyboard focus, a tap toggles it, Escape hides it
    const info = screen.getByRole('button', { name: 'What does this mean?' });
    await userEvent.setup().hover(info);
    expect(screen.getByRole('tooltip')).toHaveTextContent(`choose Share → Nearby and pick ${pagePeer.name}`);
    expect(info).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    const created = await memory.createBridge(3600, 1, 'secret');
    const { key, encoded } = await generateBridgeKey();
    await memory.postMessage(created.bridgeId, created.ownerToken, await sealText(key, 'the door code is 4711', { bridgeId: created.bridgeId, from: 'owner' }));
    const ownerPair = await generateOwnerKey();
    const sent = await memory.nearbyOffer(laptop.token(), { to: pagePeer.id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: await commitOwnerKey('nearby', ownerPair.publicKey) });

    const dialog = await screen.findByRole('alertdialog', {}, { timeout: 5000 });
    expect(dialog).toHaveTextContent(`${laptop.me().name} wants to send you a secret`);
    expect(dialog).toHaveTextContent('Mac · Chrome');
    const answer = await laptop.next('answer');
    // until the owner shows its key there is nothing to compare: the reels spin and Accept waits
    expect(within(dialog).getByTestId('nearby-reels')).toBeInTheDocument();
    expect(within(dialog).queryByTestId('nearby-incoming-emoji')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Accept' })).toBeDisabled();
    await memory.nearbyReveal({ token: laptop.token(), offerId: sent.offerId, ownerPublicKey: ownerPair.publicKey });
    const expected = await sasEmoji('nearby', ownerPair.publicKey, answer.guestPublicKey);
    await waitFor(() => {
      expect(within(dialog).getByTestId('nearby-incoming-emoji')).toHaveTextContent(expected.map((e) => e.emoji).join(''));
    });
    await user.click(within(dialog).getByRole('button', { name: 'Accept' }));
    await laptop.next('accepted');
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Receiving the bridge…');
    await memory.nearbyKey({ token: laptop.token(), offerId: sent.offerId, ownerToken: created.ownerToken, wrappedKey: await wrapBridgeKey(ownerPair, answer.guestPublicKey, encoded, { flow: 'nearby', id: sent.offerId }) });

    // the bridge opens here, decrypted on this device
    expect(await screen.findByText('Someone shared a secret with you', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(getClaimToken(created.bridgeId)).not.toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Show secret' }, { timeout: 8000 }));
    await waitFor(
      () => {
        expect(screen.getByTestId('message-text')).toHaveTextContent('the door code is 4711');
      },
      { timeout: 8000 },
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    laptop.leave();
  });

  it('on the other device: a key that is not the one committed to is refused, the person never sees emoji, and the owner is told no', async () => {
    renderAt('/');
    const laptop = otherDevice('Mac · Chrome');
    const pagePeer = await pageSeenBy(laptop);
    const created = await memory.createBridge(3600, 1, 'secret');
    const real = await generateOwnerKey();
    const forged = await generateOwnerKey();
    const sent = await memory.nearbyOffer(laptop.token(), { to: pagePeer.id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: await commitOwnerKey('nearby', real.publicKey) });
    const dialog = await screen.findByRole('alertdialog', {}, { timeout: 5000 });
    await laptop.next('answer');
    // the server (or anyone in the path) shows a different key than the one committed to
    await memory.nearbyReveal({ token: laptop.token(), offerId: sent.offerId, ownerPublicKey: forged.publicKey });
    expect(await within(dialog).findByText(/could not be verified/)).toBeInTheDocument();
    expect(within(dialog).queryByTestId('nearby-incoming-emoji')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
    expect(await laptop.next('closed')).toEqual({ type: 'closed', offerId: sent.offerId, reason: 'declined' });
    laptop.leave();
  });

  it('owner side: pressing Match first and the phone accepting after also hands the key over, and Cancel hands nothing', async () => {
    const user = userEvent.setup();
    const phone = otherDevice();
    const created = await memory.createBridge(3600, 2, 'secret');
    const { encoded } = await generateBridgeKey();
    localStorage.setItem(`bridge.owner.${created.bridgeId}`, created.ownerToken);
    renderAt(`/b/${created.bridgeId}#${encoded}`);
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    await user.click(screen.getByRole('tab', { name: 'Nearby' }));
    await user.click(within(await screen.findByTestId('nearby-peer', {}, { timeout: 5000 })).getByRole('button', { name: /^Send to/ }));
    const offer = await phone.next('offer');
    const pair = await generateGuestKey();
    await memory.nearbyAnswer({ token: phone.token(), offerId: offer.offerId, guestPublicKey: pair.publicKey });
    await user.click(await screen.findByTestId('nearby-match', {}, { timeout: 5000 }));
    expect(screen.getByTestId('nearby-compare')).toHaveTextContent(`Waiting for ${phone.me().name} to accept…`);
    expect(phone.events.some((e) => e.type === 'ready')).toBe(false);
    await memory.nearbyAccept({ token: phone.token(), offerId: offer.offerId });
    expect((await phone.next('ready')).bridgeId).toBe(created.bridgeId);
    expect(await screen.findByTestId('nearby-sent')).toBeInTheDocument();
    phone.leave();
  });

  it('on the screen after creating a chat: the footer button says Match, is off until the emoji are shown, and nothing goes before it is pressed', async () => {
    const user = userEvent.setup();
    const phone = otherDevice();
    renderAt('/');
    await user.click(await screen.findByTestId('tile-chat'));
    await user.click(await screen.findByRole('button', { name: 'Open secure chat' }));
    const footer = await screen.findByTestId('share-done', {}, { timeout: 10_000 });
    // Link, QR code: the footer is as ever
    expect(footer).toHaveTextContent('Open the chat');
    expect(footer).not.toHaveAttribute('data-compare');
    await user.click(screen.getByRole('tab', { name: 'QR code' }));
    expect(screen.getByTestId('share-done')).toHaveTextContent('Open the chat');
    await user.click(screen.getByRole('tab', { name: 'Nearby' }));
    expect(screen.getByTestId('share-done')).toHaveTextContent('Open the chat');
    await user.click(within(await screen.findByTestId('nearby-peer', {}, { timeout: 5000 })).getByRole('button', { name: /^Send to/ }));
    const offer = await phone.next('offer');
    // the offer is out and the other device has not answered: the emoji are not there, the button is off
    await waitFor(() => {
      expect(screen.getByTestId('share-done')).toHaveAttribute('data-compare', 'loading');
    });
    expect(screen.getByTestId('share-done')).toBeDisabled();
    expect(screen.getByTestId('share-done')).toHaveTextContent('Match · Open chat');
    const pair = await generateGuestKey();
    await memory.nearbyAnswer({ token: phone.token(), offerId: offer.offerId, guestPublicKey: pair.publicKey });
    // the emoji are on screen: on at once, and the card keeps its caption but has no button of its own for this
    await waitFor(() => {
      expect(screen.getByTestId('share-done')).toHaveAttribute('data-compare', 'ready');
    });
    expect(screen.getByTestId('share-done')).toBeEnabled();
    expect(screen.getByTestId('nearby-compare')).toHaveTextContent('Then press Match.');
    expect(screen.queryByTestId('nearby-match')).not.toBeInTheDocument();
    // the other device says yes: still nothing leaves before this person presses the button
    await memory.nearbyAccept({ token: phone.token(), offerId: offer.offerId });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(phone.events.some((e) => e.type === 'ready')).toBe(false);
    await user.click(screen.getByTestId('share-done'));
    await phone.next('ready');
    expect(await screen.findByTestId('nearby-sent')).toBeInTheDocument();
    phone.leave();
  });

  it('on the other device: a key that arrives before the person pressed Accept is refused; so is another offer while a dialog is open', async () => {
    renderAt('/');
    const laptop = otherDevice('Mac · Chrome');
    const pagePeer = await pageSeenBy(laptop);
    const created = await memory.createBridge(3600, 3, 'secret');
    const ownerPair = await generateOwnerKey();
    const hash = await commitOwnerKey('nearby', ownerPair.publicKey);
    const first = await memory.nearbyOffer(laptop.token(), { to: pagePeer.id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: hash });
    const dialog = await screen.findByRole('alertdialog', {}, { timeout: 5000 });
    const answer = await laptop.next('answer');
    await memory.nearbyReveal({ token: laptop.token(), offerId: first.offerId, ownerPublicKey: ownerPair.publicKey });
    await waitFor(() => {
      expect(within(dialog).getByTestId('nearby-incoming-emoji')).toBeInTheDocument();
    });
    // a dishonest server sends the key at once, with nobody pressing Accept; this page must not open anything
    const wrapped = await wrapBridgeKey(ownerPair, answer.guestPublicKey, 'A'.repeat(43), { flow: 'nearby', id: first.offerId });
    memory.presences.get(pagePeer.id)?.send({ type: 'ready', offerId: first.offerId, bridgeId: created.bridgeId, wrappedKey: wrapped, claimToken: 'forged' });
    expect(await within(dialog).findByText(/could not be opened/)).toBeInTheDocument();
    expect(getClaimToken(created.bridgeId)).toBeNull();
    expect(await laptop.next('closed')).toEqual({ type: 'closed', offerId: first.offerId, reason: 'declined' });
    // the dialog is still up (it has ended): a new offer is declined, not answered with a fresh key
    const second = await memory.nearbyOffer(laptop.token(), { to: pagePeer.id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: hash });
    expect(await laptop.next('closed')).toEqual({ type: 'closed', offerId: second.offerId, reason: 'declined' });
    expect(laptop.events.filter((e) => e.type === 'answer')).toHaveLength(1);
    laptop.leave();
  });

  it('on the other device: a person can always leave a dialog, even while receiving, and a dropped stream ends what was in progress', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const laptop = otherDevice('Mac · Chrome');
    const pagePeer = await pageSeenBy(laptop);
    const created = await memory.createBridge(3600, 3, 'secret');
    const ownerPair = await generateOwnerKey();
    const hash = await commitOwnerKey('nearby', ownerPair.publicKey);
    const first = await memory.nearbyOffer(laptop.token(), { to: pagePeer.id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: hash });
    const dialog = await screen.findByRole('alertdialog', {}, { timeout: 5000 });
    await laptop.next('answer');
    await memory.nearbyReveal({ token: laptop.token(), offerId: first.offerId, ownerPublicKey: ownerPair.publicKey });
    await user.click(await within(dialog).findByRole('button', { name: 'Accept' }, { timeout: 5000 }));
    // nothing arrives after Accept: the person can still call it off (Cancel replaces the Accept button after the page's work on Accept; on a loaded runner that took longer than findBy's default 1 s, so the waits are 5 s as for the dialog)
    await user.click(await within(dialog).findByRole('button', { name: 'Cancel' }, { timeout: 5000 }));
    expect(await laptop.next('closed')).toEqual({ type: 'closed', offerId: first.offerId, reason: 'declined' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    // the stream drops and comes back with a new page token while a dialog waits: it ends with “no longer nearby”
    const second = await memory.nearbyOffer(laptop.token(), { to: pagePeer.id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: hash });
    await screen.findByRole('alertdialog', {}, { timeout: 5000 });
    expect(second.offerId).not.toBe(first.offerId);
    memory.presences.get(pagePeer.id)?.send({ type: 'hello', me: pagePeer, token: 'a-new-page-token' });
    expect(await screen.findByText(`${laptop.me().name} is no longer nearby.`)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    // and the next offer is answered again
    await memory.nearbyOffer(laptop.token(), { to: pagePeer.id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: hash });
    expect(await screen.findByRole('alertdialog', {}, { timeout: 5000 })).toBeInTheDocument();
    laptop.leave();
  });

  it('on the other device: declining tells the owner; an offer called off shows why', async () => {
    const user = userEvent.setup();
    renderAt('/connect');
    const laptop = otherDevice('Mac · Chrome');
    const pagePeer = await pageSeenBy(laptop);
    const created = await memory.createBridge(3600, 3, 'chat');
    const ownerPair = await generateOwnerKey();
    const hash = await commitOwnerKey('nearby', ownerPair.publicKey);
    const first = await memory.nearbyOffer(laptop.token(), { to: pagePeer.id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: hash });
    const dialog = await screen.findByRole('alertdialog', {}, { timeout: 5000 });
    expect(dialog).toHaveTextContent('invites you to a secure chat');
    await laptop.next('answer');
    await user.click(within(dialog).getByRole('button', { name: 'Decline' }));
    expect(await laptop.next('closed')).toEqual({ type: 'closed', offerId: first.offerId, reason: 'declined' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    const second = await memory.nearbyOffer(laptop.token(), { to: pagePeer.id, bridgeId: created.bridgeId, ownerToken: created.ownerToken, ownerKeyHash: hash });
    await screen.findByRole('alertdialog', {}, { timeout: 5000 });
    await memory.nearbyDecline({ token: laptop.token(), offerId: second.offerId });
    expect(await screen.findByText(`${laptop.me().name} called it off.`)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    laptop.leave();
  });
});
