import crypto from 'node:crypto';
import type { RankEntry } from '../../shared/protocol.js';
import type { JoinMsg, PlatformAdapter } from './adapter.js';

export function sanitizeName(raw: string): string {
  const cleaned = raw.replace(/[<>]/g, '').trim().slice(0, 14);
  if (cleaned.length > 0) return cleaned;
  return `Dino${crypto.randomInt(1000, 9999)}`;
}

export class LocalAdapter implements PlatformAdapter {
  async identify(join: JoinMsg) {
    const name = sanitizeName(join.name);
    const playerId = `local-${crypto.randomBytes(6).toString('hex')}`;
    return {
      playerId,
      name,
      avatar: join.avatar,
      roomHint: join.code,
    };
  }

  async canPlay(_playerId: string, _roomCode: string): Promise<boolean> {
    return true;
  }

  async saveResult(roomCode: string, ranking: RankEntry[]): Promise<{ ok: boolean; retry: boolean }> {
    console.log(`[LocalAdapter] Room ${roomCode} result:`, ranking.map((r) => `#${r.rank} ${r.name} (${r.score})`).join(', '));
    return { ok: true, retry: false };
  }
}
