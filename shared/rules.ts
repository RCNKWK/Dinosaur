import {
  BASE_SPEED,
  DINO_HALF_D,
  DINO_HEIGHT,
  GRAVITY,
  JUMP_VELOCITY,
  MAX_SPEED,
  OBSTACLE_DESPAWN_Z,
  OBSTACLE_SPAWN_Z,
  SPEED_RAMP_PER_SEC,
} from './constants.js';
import type { DinoState, GameSnapshot, Obstacle, ObstacleKind, PlayerInfo, RankEntry } from './protocol.js';

export interface GameState {
  tick: number;
  elapsed: number;
  speed: number;
  distance: number;
  nextObstacleId: number;
  nextSpawnIn: number;
  dinos: DinoState[];
  obstacles: Obstacle[];
  ended: boolean;
}

export interface GameEvent {
  type: 'jump' | 'crash' | 'ended';
  playerId?: number;
}

export interface ObstacleSpec {
  kind: ObstacleKind;
  halfW: number;
  halfD: number;
  height: number;
}

export const OBSTACLE_SPECS: Record<ObstacleKind, ObstacleSpec> = {
  cactus_small: { kind: 'cactus_small', halfW: 0.35, halfD: 0.35, height: 0.95 },
  cactus_tall: { kind: 'cactus_tall', halfW: 0.4, halfD: 0.35, height: 1.45 },
  cactus_double: { kind: 'cactus_double', halfW: 0.45, halfD: 0.65, height: 1.05 },
  rock: { kind: 'rock', halfW: 0.45, halfD: 0.45, height: 0.78 },
};

const OBSTACLE_KINDS: ObstacleKind[] = ['cactus_small', 'cactus_tall', 'cactus_double', 'rock'];

export function createInitialGameState(playerIds: number[]): GameState {
  return {
    tick: 0,
    elapsed: 0,
    speed: BASE_SPEED,
    distance: 0,
    nextObstacleId: 1,
    nextSpawnIn: 14.0,
    dinos: playerIds.map((id) => ({
      id,
      y: 0,
      vy: 0,
      alive: true,
      score: 0,
      jumpedAtTick: -100,
    })),
    obstacles: [],
    ended: false,
  };
}

export function stepGame(
  state: GameState,
  jumpInputs: ReadonlySet<number>,
  dt: number,
  randomFloat: () => number,
): { state: GameState; events: GameEvent[] } {
  if (state.ended) {
    return { state, events: [] };
  }

  const events: GameEvent[] = [];
  const nextTick = state.tick + 1;
  const nextElapsed = state.elapsed + dt;
  const nextSpeed = Math.min(MAX_SPEED, BASE_SPEED + nextElapsed * SPEED_RAMP_PER_SEC);
  const deltaDist = nextSpeed * dt;
  const nextDistance = state.distance + deltaDist;

  // Move obstacles toward z = 0 and despawn passed ones
  const movedObstacles: Obstacle[] = [];
  for (const obs of state.obstacles) {
    const nz = obs.z - deltaDist;
    if (nz >= OBSTACLE_DESPAWN_Z) {
      movedObstacles.push({ ...obs, z: nz });
    }
  }

  // Spawn new obstacles at fair intervals
  let nextSpawnIn = state.nextSpawnIn - deltaDist;
  let nextObstacleId = state.nextObstacleId;
  if (nextSpawnIn <= 0) {
    const kindIdx = Math.min(OBSTACLE_KINDS.length - 1, Math.floor(randomFloat() * OBSTACLE_KINDS.length));
    const kind = OBSTACLE_KINDS[kindIdx] ?? 'cactus_small';
    const spec = OBSTACLE_SPECS[kind];
    movedObstacles.push({
      id: nextObstacleId++,
      z: OBSTACLE_SPAWN_Z,
      kind: spec.kind,
      halfW: spec.halfW,
      halfD: spec.halfD,
      height: spec.height,
    });
    // Reserve a full jump plus reaction time, even at maximum speed.
    const minGap = nextSpeed * (2 * JUMP_VELOCITY / -GRAVITY + 0.25);
    const maxGap = minGap + 7.5;
    nextSpawnIn = minGap + randomFloat() * (maxGap - minGap);
  }

  // Update each dino
  let aliveCount = 0;
  const nextDinos: DinoState[] = state.dinos.map((dino) => {
    if (!dino.alive) {
      return dino;
    }

    let y = dino.y;
    let vy = dino.vy;
    let jumpedAtTick = dino.jumpedAtTick;

    // Jump only when grounded (or very close to ground)
    if (jumpInputs.has(dino.id) && y <= 0.001 && vy <= 0) {
      vy = JUMP_VELOCITY;
      y = 0.001;
      jumpedAtTick = nextTick;
      events.push({ type: 'jump', playerId: dino.id });
    }

    // Apply gravity
    if (y > 0 || vy > 0) {
      vy += GRAVITY * dt;
      y += vy * dt;
      if (y <= 0) {
        y = 0;
        vy = 0;
      }
    }

    // Check AABB collision with obstacles (dino is at z = 0)
    let hit = false;
    for (const obs of movedObstacles) {
      const zOverlap = Math.abs(obs.z) < DINO_HALF_D + obs.halfD * 0.8;
      const yOverlap = y < obs.height * 0.88 && y + DINO_HEIGHT > 0;
      if (zOverlap && yOverlap) {
        hit = true;
        break;
      }
    }

    if (hit) {
      events.push({ type: 'crash', playerId: dino.id });
      return {
        ...dino,
        y,
        vy,
        alive: false,
        jumpedAtTick,
      };
    }

    aliveCount++;
    return {
      ...dino,
      y,
      vy,
      score: Math.floor(nextDistance * 10),
      jumpedAtTick,
    };
  });

  const ended = aliveCount === 0 && nextDinos.length > 0;
  if (ended) {
    events.push({ type: 'ended' });
  }

  return {
    state: {
      tick: nextTick,
      elapsed: nextElapsed,
      speed: nextSpeed,
      distance: nextDistance,
      nextObstacleId,
      nextSpawnIn,
      dinos: nextDinos,
      obstacles: movedObstacles,
      ended,
    },
    events,
  };
}

export function toSnapshot(state: GameState): GameSnapshot {
  return {
    tick: state.tick,
    speed: Math.round(state.speed * 100) / 100,
    dinos: state.dinos.map((d) => ({ ...d, y: Math.round(d.y * 1000) / 1000, vy: Math.round(d.vy * 100) / 100 })),
    obstacles: state.obstacles.map((o) => ({
      id: o.id,
      z: Math.round(o.z * 100) / 100,
      k: o.kind,
    })),
  };
}

export function computeRanking(state: GameState, players: PlayerInfo[]): RankEntry[] {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const sorted = [...state.dinos].sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    return b.score - a.score;
  });

  return sorted.map((d, idx) => {
    const info = playerMap.get(d.id);
    return {
      id: d.id,
      name: info?.name ?? `Dino #${d.id}`,
      avatar: info?.avatar ?? 0,
      isBot: info?.isBot ?? false,
      score: d.score,
      rank: idx + 1,
    };
  });
}
