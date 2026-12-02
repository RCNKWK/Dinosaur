import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import { MAX_PLAYERS, MAX_ROOMS_PER_IP } from '../shared/constants.js';
import type { RoomOpts } from '../shared/protocol.js';
import type { PlatformAdapter } from './platform/adapter.js';
import { Room } from './room.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export class RoomManager {
  private rooms = new Map<string, Room>();
  private roomsByIp = new Map<string, Set<string>>();
  private platform: PlatformAdapter;

  constructor(platform: PlatformAdapter) {
    this.platform = platform;
  }

  private makeCode(): string {
    let code: string;
    do {
      code = Array.from({ length: 4 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]!).join('');
    } while (this.rooms.has(code));
    return code;
  }

  createRoom(ip: string, opts?: Partial<RoomOpts>): Room | { error: string } {
    const ipSet = this.roomsByIp.get(ip) ?? new Set<string>();
    if (ipSet.size >= MAX_ROOMS_PER_IP) {
      return { error: 'Too many rooms created from this IP' };
    }

    const code = this.makeCode();
    const roomOpts: RoomOpts = {
      isPublic: opts?.isPublic ?? true,
      seats: Math.max(1, Math.min(MAX_PLAYERS, Math.floor(opts?.seats ?? MAX_PLAYERS))),
    };

    const room = new Room(code, roomOpts, this.platform, (closedCode) => {
      this.rooms.delete(closedCode);
      for (const set of this.roomsByIp.values()) {
        set.delete(closedCode);
      }
    });

    this.rooms.set(code, room);
    ipSet.add(code);
    this.roomsByIp.set(ip, ipSet);
    return room;
  }

  findQuickRoom(ip: string): Room | { error: string } {
    let best: Room | null = null;
    for (const room of this.rooms.values()) {
      if (room.state === 'lobby' && room.opts.isPublic && !room.isFull()) {
        if (!best || room.seats.length > best.seats.length) {
          best = room;
        }
      }
    }
    if (best) return best;
    return this.createRoom(ip, { isPublic: true, seats: MAX_PLAYERS });
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  resume(ws: WebSocket, code: string, token: string): { room: Room; seatId: number } | { error: string } {
    const room = this.getRoom(code);
    if (!room) return { error: 'Room not found' };
    const seat = room.resumeHuman(ws, token);
    if (!seat) return { error: 'Session expired' };
    return { room, seatId: seat.id };
  }

  tickAll(dtMs: number): void {
    for (const room of this.rooms.values()) {
      room.tick(dtMs);
    }
  }
}
