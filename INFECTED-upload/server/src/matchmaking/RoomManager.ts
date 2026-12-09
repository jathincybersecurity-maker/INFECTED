import type { Server } from 'socket.io';
import { Room } from '../rooms/Room';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  rooms = new Map<string, Room>();
  /** playerId → room code, so a reconnecting client returns to its room. */
  playerRoom = new Map<string, string>();
  constructor(private io: Server) {}

  private newCode() {
    let c = '';
    do { c = Array.from({ length: 5 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join(''); } while (this.rooms.has(c));
    return c;
  }
  create(isPrivate: boolean) { const r = new Room(this.newCode(), isPrivate, this.io); this.rooms.set(r.code, r); return r; }
  get(code: string) { return this.rooms.get(code.toUpperCase()); }

  /** Quick play: the public lobby with the most humans that still has space, else a new public room. */
  quickPlay(): Room {
    const open = [...this.rooms.values()].filter((r) => !r.isPrivate && r.canJoin()).sort((a, b) => b.humans().length - a.humans().length);
    return open[0] ?? this.create(false);
  }

  tick(dt: number) {
    const now = Date.now();
    for (const r of this.rooms.values()) {
      r.tick(dt);
      if (r.humans().length === 0 && r.emptySince && now - r.emptySince > 60_000) this.rooms.delete(r.code);
    }
  }
}
