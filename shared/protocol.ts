export type RoomState = 'lobby' | 'playing' | 'ended';

export interface RoomOpts {
  isPublic: boolean;
  seats: number;
}

export interface PlayerInfo {
  id: number;
  name: string;
  avatar: number;
  ready: boolean;
  isBot: boolean;
  connected: boolean;
}

export type ObstacleKind = 'cactus_small' | 'cactus_tall' | 'cactus_double' | 'rock';

export interface Obstacle {
  id: number;
  z: number;
  kind: ObstacleKind;
  halfW: number;
  halfD: number;
  height: number;
}

export interface DinoState {
  id: number;
  y: number;
  vy: number;
  alive: boolean;
  score: number;
  jumpedAtTick: number;
}

export interface GameSnapshot {
  tick: number;
  speed: number;
  dinos: DinoState[];
  obstacles: Array<{ id: number; z: number; k: ObstacleKind }>;
}

export interface RankEntry {
  id: number;
  name: string;
  avatar: number;
  isBot: boolean;
  score: number;
  rank: number;
}

export type GameAction = { t: 'jump' };

export type ClientMsg =
  | { t: 'join'; mode: 'quick' | 'create' | 'code'; name: string; avatar: number; code?: string; opts?: Partial<RoomOpts> }
  | { t: 'resume'; code: string; token: string }
  | { t: 'ready'; v: boolean }
  | { t: 'host'; a: 'start' | 'kick' | 'addBot' | 'removeBot' | 'opts'; id?: number; opts?: Partial<RoomOpts> }
  | { t: 'leave' }
  | { t: 'rematch' }
  | { t: 'chat'; e: number }
  | { t: 'ping'; c: number }
  | GameAction;

export type ServerMsg =
  | { t: 'welcome'; you: number; token: string; code: string }
  | { t: 'room'; code: string; state: RoomState; host: number; players: PlayerInfo[]; seats: number; opts: RoomOpts; startsIn: number }
  | { t: 'kicked' }
  | { t: 'error'; msg: string }
  | { t: 'pong'; c: number }
  | { t: 'emote'; id: number; e: number }
  | { t: 'started'; snapshot: GameSnapshot }
  | { t: 'snap'; s: GameSnapshot }
  | { t: 'ended'; ranking: RankEntry[] };
