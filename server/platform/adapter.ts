import type { RankEntry } from '../../shared/protocol.js';

export interface JoinMsg {
  name: string;
  avatar: number;
  code?: string;
}

export interface PlatformAdapter {
  identify(join: JoinMsg): Promise<{ playerId: string; name: string; avatar?: number; roomHint?: string } | { error: string }>;
  canPlay(playerId: string, roomCode: string): Promise<boolean>;
  saveResult(roomCode: string, ranking: RankEntry[]): Promise<{ ok: boolean; retry: boolean }>;
}
