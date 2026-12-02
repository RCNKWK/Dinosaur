import type { GameState } from '../shared/rules.js';

export function decideBotJumps(state: GameState, botIds: ReadonlySet<number>): Set<number> {
  const jumps = new Set<number>();
  if (state.ended || botIds.size === 0) return jumps;

  // Find closest upcoming obstacle in front of dinos
  let nearestZ = Infinity;
  for (const obs of state.obstacles) {
    if (obs.z > -0.2 && obs.z < nearestZ) {
      nearestZ = obs.z;
    }
  }

  // Trigger jump when obstacle is within reaction distance scaled by current speed
  const triggerDist = Math.max(2.6, state.speed * 0.24);
  if (nearestZ <= triggerDist) {
    for (const dino of state.dinos) {
      if (dino.alive && botIds.has(dino.id) && dino.y <= 0.001) {
        jumps.add(dino.id);
      }
    }
  }

  return jumps;
}
