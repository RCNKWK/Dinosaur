import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  AVATAR_COLORS,
  LOBBY_MAX_WAIT_MS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  QUICK_PLAY_WAIT_MS,
  RECONNECT_GRACE_MS,
  TICK_RATE,
} from '../shared/constants.js';
import type { ClientMsg, PlayerInfo, RoomOpts, RoomState, ServerMsg } from '../shared/protocol.js';
import { computeRanking, createInitialGameState, stepGame, toSnapshot, type GameState } from '../shared/rules.js';
import { decideBotJumps } from './bot.js';
import type { PlatformAdapter } from './platform/adapter.js';
import { sanitizeName } from './platform/local.js';

export interface Seat {
  id: number;
  playerId: string;
  name: string;
  avatar: number;
  ready: boolean;
  isBot: boolean;
  connected: boolean;
  token: string;
  ws: WebSocket | null;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

const BOT_NAMES = ['RexBot', 'TrikeBot', 'RaptorBot', 'StegoBot'];

export class Room {
  readonly code: string;
  state: RoomState = 'lobby';
  opts: RoomOpts;
  hostId = 0;
  seats: Seat[] = [];
  game: GameState | null = null;

  private nextSeatId = 1;
  private pendingJumps = new Set<number>();
  private quickCountdownMs = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private onClosed: (code: string) => void;
  private platform: PlatformAdapter;

  constructor(code: string, opts: RoomOpts, platform: PlatformAdapter, onClosed: (code: string) => void) {
    this.code = code;
    this.opts = opts;
    this.platform = platform;
    this.onClosed = onClosed;
    this.resetLobbyIdleTimer();
  }

  private resetLobbyIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.state === 'lobby') {
      this.idleTimer = setTimeout(() => {
        if (this.state === 'lobby') {
          this.close();
        }
      }, LOBBY_MAX_WAIT_MS);
    }
  }

  close(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    for (const s of this.seats) {
      if (s.disconnectTimer) clearTimeout(s.disconnectTimer);
      if (s.ws && s.ws.readyState === 1) {
        s.ws.close(1000, 'Room closed');
      }
    }
    this.seats = [];
    this.onClosed(this.code);
  }

  isFull(): boolean {
    return this.seats.length >= this.opts.seats;
  }

  humanCount(): number {
    return this.seats.filter((s) => !s.isBot && s.connected).length;
  }

  addHuman(ws: WebSocket, playerId: string, name: string, avatar: number): Seat | null {
    if (this.state !== 'lobby' || this.isFull()) return null;

    const id = this.nextSeatId++;
    const token = crypto.randomBytes(16).toString('hex');
    const seat: Seat = {
      id,
      playerId,
      name: sanitizeName(name),
      avatar: ((avatar % AVATAR_COLORS.length) + AVATAR_COLORS.length) % AVATAR_COLORS.length,
      ready: false,
      isBot: false,
      connected: true,
      token,
      ws,
      disconnectTimer: null,
    };
    this.seats.push(seat);

    if (this.hostId === 0) {
      this.hostId = seat.id;
    }

    this.send(ws, { t: 'welcome', you: seat.id, token, code: this.code });
    this.resetLobbyIdleTimer();
    this.broadcastRoom();
    return seat;
  }

  resumeHuman(ws: WebSocket, token: string): Seat | null {
    const seat = this.seats.find((s) => !s.isBot && s.token === token);
    if (!seat) return null;

    if (seat.disconnectTimer) {
      clearTimeout(seat.disconnectTimer);
      seat.disconnectTimer = null;
    }
    seat.ws = ws;
    seat.connected = true;

    this.send(ws, { t: 'welcome', you: seat.id, token: seat.token, code: this.code });
    this.broadcastRoom();

    if (this.state === 'playing' && this.game) {
      this.send(ws, { t: 'started', snapshot: toSnapshot(this.game) });
    } else if (this.state === 'ended' && this.game) {
      this.send(ws, { t: 'ended', ranking: computeRanking(this.game, this.toPlayerInfos()) });
    }

    return seat;
  }

  handleDisconnect(seatId: number): void {
    const seat = this.seats.find((s) => s.id === seatId);
    if (!seat || seat.isBot) return;

    seat.connected = false;
    seat.ws = null;

    if (this.state === 'lobby') {
      this.removeSeat(seatId);
      return;
    }

    // In playing/ended state: keep seat for RECONNECT_GRACE_MS
    this.broadcastRoom();
    seat.disconnectTimer = setTimeout(() => {
      if (!seat.connected) {
        if (this.humanCount() === 0) {
          this.close();
        } else {
          seat.isBot = true;
          this.broadcastRoom();
        }
      }
    }, RECONNECT_GRACE_MS);
  }

  removeSeat(seatId: number): void {
    const idx = this.seats.findIndex((s) => s.id === seatId);
    if (idx === -1) return;
    const [removed] = this.seats.splice(idx, 1);
    if (removed?.disconnectTimer) clearTimeout(removed.disconnectTimer);

    if (this.seats.every((s) => s.isBot)) {
      this.close();
      return;
    }

    if (this.hostId === seatId) {
      const nextHuman = this.seats.find((s) => !s.isBot);
      this.hostId = nextHuman ? nextHuman.id : 0;
    }

    this.broadcastRoom();
  }

  handleMsg(seatId: number, msg: ClientMsg): void {
    const seat = this.seats.find((s) => s.id === seatId);
    if (!seat) return;

    switch (msg.t) {
      case 'ready': {
        if (this.state !== 'lobby') return;
        seat.ready = Boolean(msg.v);
        this.broadcastRoom();
        break;
      }
      case 'host': {
        if (seat.id !== this.hostId) return;
        this.handleHostAction(msg);
        break;
      }
      case 'leave': {
        if (seat.ws && seat.ws.readyState === 1) {
          seat.ws.close(1000, 'Left room');
        }
        this.removeSeat(seatId);
        break;
      }
      case 'rematch': {
        if (this.state !== 'ended' || seat.id !== this.hostId) return;
        this.state = 'lobby';
        this.game = null;
        this.pendingJumps.clear();
        for (const s of this.seats) {
          if (!s.isBot) s.ready = false;
        }
        this.resetLobbyIdleTimer();
        this.broadcastRoom();
        break;
      }
      case 'chat': {
        if (typeof msg.e === 'number' && Number.isInteger(msg.e) && msg.e >= 0 && msg.e < 6) {
          this.broadcast({ t: 'emote', id: seat.id, e: msg.e });
        }
        break;
      }
      case 'jump': {
        if (this.state === 'playing') {
          this.pendingJumps.add(seat.id);
        }
        break;
      }
    }
  }

  private handleHostAction(msg: Extract<ClientMsg, { t: 'host' }>): void {
    if (this.state !== 'lobby') return;

    if (msg.a === 'start') {
      const allHumansReady = this.seats.filter((s) => !s.isBot).every((s) => s.ready || s.id === this.hostId);
      if (this.seats.length >= MIN_PLAYERS && allHumansReady) {
        this.startGame();
      } else {
        if (this.seats.find((s) => s.id === this.hostId)?.ws) {
          this.send(this.seats.find((s) => s.id === this.hostId)!.ws!, {
            t: 'error',
            msg: 'All players must be ready to start',
          });
        }
      }
    } else if (msg.a === 'addBot') {
      if (this.isFull()) return;
      const botIndex = this.seats.filter((s) => s.isBot).length;
      const id = this.nextSeatId++;
      this.seats.push({
        id,
        playerId: `bot-${id}`,
        name: BOT_NAMES[botIndex % BOT_NAMES.length] ?? `DinoBot${id}`,
        avatar: (id + 1) % AVATAR_COLORS.length,
        ready: true,
        isBot: true,
        connected: true,
        token: '',
        ws: null,
        disconnectTimer: null,
      });
      this.broadcastRoom();
    } else if (msg.a === 'removeBot') {
      const bot = [...this.seats].reverse().find((s) => s.isBot);
      if (bot) this.removeSeat(bot.id);
    } else if (msg.a === 'kick' && typeof msg.id === 'number') {
      if (msg.id === this.hostId) return;
      const target = this.seats.find((s) => s.id === msg.id);
      if (target) {
        if (target.ws && target.ws.readyState === 1) {
          this.send(target.ws, { t: 'kicked' });
          target.ws.close(1000, 'Kicked');
        }
        this.removeSeat(target.id);
      }
    } else if (msg.a === 'opts' && msg.opts) {
      if (typeof msg.opts.isPublic === 'boolean') this.opts.isPublic = msg.opts.isPublic;
      if (typeof msg.opts.seats === 'number') {
        this.opts.seats = Math.max(this.seats.length, Math.min(MAX_PLAYERS, Math.floor(msg.opts.seats)));
      }
      this.broadcastRoom();
    }
  }

  startGame(): void {
    if (this.state !== 'lobby') return;
    if (this.idleTimer) clearTimeout(this.idleTimer);

    this.state = 'playing';
    this.pendingJumps.clear();
    this.game = createInitialGameState(this.seats.map((s) => s.id));
    this.broadcastRoom();
    this.broadcast({ t: 'started', snapshot: toSnapshot(this.game) });
  }

  tick(dtMs: number): void {
    if (this.state === 'lobby' && this.opts.isPublic && this.seats.length >= 2) {
      const allReady = this.seats.every((s) => s.ready || s.isBot || s.id === this.hostId);
      if (allReady) {
        if (this.quickCountdownMs === 0) {
          this.quickCountdownMs = QUICK_PLAY_WAIT_MS;
          this.broadcastRoom();
        } else {
          this.quickCountdownMs = Math.max(0, this.quickCountdownMs - dtMs);
          if (this.quickCountdownMs === 0) {
            this.startGame();
          }
        }
      } else if (this.quickCountdownMs > 0) {
        this.quickCountdownMs = 0;
        this.broadcastRoom();
      }
      return;
    }

    if (this.state !== 'playing' || !this.game) return;

    const botIds = new Set(this.seats.filter((s) => s.isBot).map((s) => s.id));
    const botJumps = decideBotJumps(this.game, botIds);
    for (const id of botJumps) {
      this.pendingJumps.add(id);
    }

    const { state: nextState, events } = stepGame(
      this.game,
      this.pendingJumps,
      1 / TICK_RATE,
      () => crypto.randomInt(0, 1_000_000) / 1_000_000,
    );
    this.pendingJumps.clear();
    this.game = nextState;

    this.broadcast({ t: 'snap', s: toSnapshot(this.game) });

    if (events.some((e) => e.type === 'ended')) {
      this.state = 'ended';
      const ranking = computeRanking(this.game, this.toPlayerInfos());
      this.broadcastRoom();
      this.broadcast({ t: 'ended', ranking });
      void this.platform.saveResult(this.code, ranking);
    }
  }

  private toPlayerInfos(): PlayerInfo[] {
    return this.seats.map((s) => ({
      id: s.id,
      name: s.name,
      avatar: s.avatar,
      ready: s.ready,
      isBot: s.isBot,
      connected: s.connected,
    }));
  }

  private broadcastRoom(): void {
    this.broadcast({
      t: 'room',
      code: this.code,
      state: this.state,
      host: this.hostId,
      players: this.toPlayerInfos(),
      seats: this.opts.seats,
      opts: this.opts,
      startsIn: Math.ceil(this.quickCountdownMs / 1000),
    });
  }

  private send(ws: WebSocket, msg: ServerMsg): void {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
    }
  }

  private broadcast(msg: ServerMsg): void {
    const payload = JSON.stringify(msg);
    for (const s of this.seats) {
      if (s.ws && s.ws.readyState === 1) {
        s.ws.send(payload);
      }
    }
  }
}
