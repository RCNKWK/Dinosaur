export const TICK_RATE = 30;
export const TICK_MS = 1000 / TICK_RATE;

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 4;

export const RECONNECT_GRACE_MS = 30_000;
export const LOBBY_MAX_WAIT_MS = 180_000;
export const QUICK_PLAY_WAIT_MS = 15_000;
export const PING_INTERVAL_MS = 2_000;
export const MAX_MSGS_PER_SEC = 30;
export const MAX_ROOMS_PER_IP = 5;

export const LANE_SPACING = 2.4;

export const DINO_HALF_W = 0.35;
export const DINO_HALF_D = 0.4;
export const DINO_HEIGHT = 1.1;

export const JUMP_VELOCITY = 13.5;
export const GRAVITY = -34.0;

export const BASE_SPEED = 11.0;
export const SPEED_RAMP_PER_SEC = 0.28;
export const MAX_SPEED = 24.0;

export const OBSTACLE_SPAWN_Z = 52.0;
export const OBSTACLE_DESPAWN_Z = -8.0;

export const AVATAR_COLORS = [
  '#22c55e', // Emerald Dino
  '#f97316', // Orange Dino
  '#3b82f6', // Blue Dino
  '#ec4899', // Pink Dino
  '#eab308', // Gold Dino
  '#8b5cf6', // Purple Dino
] as const;

export const EMOTES = ['👍', '🔥', '😂', '😱', '🏆', '🦖'] as const;
