// SPDX-License-Identifier: AGPL-3.0-only
import type { PresenceSide, Role } from './types.js';
import { isoOf, type Clock } from './time.js';

interface Connection {
  readonly role: Role;
  readonly device: string | null;
}

interface Room {
  readonly connections: Map<symbol, Connection>;
  /** Per side: the device seen last and when the side last came or went. */
  readonly last: Record<Role, { device: string | null; changedAt: string | null }>;
}

/**
 * Who has a bridge open right now: one entry per live event stream, by role.
 * Nothing is stored beyond the open streams and, per side, the device it last
 * reported and when it last came or went — all of it gone with the bridge.
 */
export class Presence {
  private readonly rooms = new Map<string, Room>();

  constructor(private readonly clock: Clock) {}

  /** A stream opened; returns the call that closes it. `changed` runs after either. */
  join(bridgeId: string, role: Role, device: string | null, changed: () => void): () => void {
    let room = this.rooms.get(bridgeId);
    if (!room) {
      room = { connections: new Map(), last: { owner: { device: null, changedAt: null }, guest: { device: null, changedAt: null } } };
      this.rooms.set(bridgeId, room);
    }
    const id = Symbol(role);
    const wasOnline = this.online(room, role);
    room.connections.set(id, { role, device });
    room.last[role] = { device: device ?? room.last[role].device, changedAt: wasOnline ? room.last[role].changedAt : isoOf(this.clock()) };
    changed();
    let open = true;
    return () => {
      if (!open) return;
      open = false;
      const current = this.rooms.get(bridgeId);
      if (!current) return;
      current.connections.delete(id);
      if (!this.online(current, role)) current.last[role] = { ...current.last[role], changedAt: isoOf(this.clock()) };
      changed();
    };
  }

  /** Both sides as the pages see them. */
  sides(bridgeId: string): Record<Role, PresenceSide> {
    const room = this.rooms.get(bridgeId);
    const side = (role: Role): PresenceSide => {
      if (!room) return { online: false, device: null, changedAt: null };
      const online = this.online(room, role);
      // while online, the device of a stream that is open now; otherwise the one seen last
      const live = [...room.connections.values()].reverse().find((c) => c.role === role && c.device !== null);
      return { online, device: live?.device ?? room.last[role].device, changedAt: room.last[role].changedAt };
    };
    return { owner: side('owner'), guest: side('guest') };
  }

  /** The bridge is gone: forget its room. */
  forget(bridgeId: string): void {
    this.rooms.delete(bridgeId);
  }

  private online(room: Room, role: Role): boolean {
    for (const c of room.connections.values()) if (c.role === role) return true;
    return false;
  }
}
