import type { ObstacleType } from './types';

/** Simulation speed, in world units per second. */
export const BASE_GAME_SPEED = 520;
export const MAX_SPEED_BONUS = 180;
export const DIFFICULTY_RAMP_DISTANCE = 8000;

export const SPAWN_DISTANCE = 1200;
export const VIEW_DISTANCE = 1200;
export const FIRST_SPAWN_TRAVEL = 0;

export const START_SPAWN_GAP = 860;
export const MIN_SPAWN_GAP = 540;
export const SPAWN_GAP_JITTER = 160;

/** Spacing rules used to avoid impossible lane/action combinations. */
export const MIN_SAME_LANE_GAP = 700;
export const MIN_POST_ACTION_GAP = 760;

export const MAX_ACTIVE_OBSTACLES = 8;
export const DESPAWN_DISTANCE = -90;
export const RESOLVE_DISTANCE = 12;

/** Collision tolerances, in the same world units as obstacle dimensions. */
export const PLAYER_COLLISION_DEPTH = 20;
export const LANE_COLLISION_TOLERANCE = 0.42;
export const JUMP_CLEARANCE_TOLERANCE = 4;
export const SLIDE_CLEARANCE_TOLERANCE = 2;

/** Perspective rendering ranges. */
export const MIN_OBSTACLE_SCALE = 0.26;
export const HORIZON_FADE_DISTANCE = 180;
export const DESPAWN_FADE_DISTANCE = 90;

/**
 * Fixed development seed. Production uses createRuntimeSeed() instead, so
 * automated scenarios stay reproducible without changing normal gameplay.
 */
export const DEFAULT_DEBUG_SEED = 20261130;

export interface ObstacleSpec {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly clearanceHeight: number;
}

const LOW_BARRIER_SPEC: ObstacleSpec = Object.freeze({
  width: 86,
  height: 38,
  depth: 52,
  clearanceHeight: 0,
});

const OVERHEAD_BARRIER_SPEC: ObstacleSpec = Object.freeze({
  width: 96,
  height: 88,
  depth: 54,
  clearanceHeight: 72,
});

const ROAD_BLOCK_SPEC: ObstacleSpec = Object.freeze({
  width: 78,
  height: 66,
  depth: 64,
  clearanceHeight: 0,
});

export function clamp01(value: number): number {
  'worklet';

  return Math.max(0, Math.min(1, value));
}

export function getObstacleSpec(type: ObstacleType): ObstacleSpec {
  'worklet';

  switch (type) {
    case 'LOW_BARRIER':
      return LOW_BARRIER_SPEC;
    case 'OVERHEAD_BARRIER':
      return OVERHEAD_BARRIER_SPEC;
    case 'ROAD_BLOCK':
    default:
      return ROAD_BLOCK_SPEC;
  }
}

export function getGameSpeed(traveled: number): number {
  'worklet';

  const progress = clamp01(traveled / DIFFICULTY_RAMP_DISTANCE);
  return BASE_GAME_SPEED + progress * MAX_SPEED_BONUS;
}

export function getSpawnGap(traveled: number, randomValue: number): number {
  'worklet';

  const progress = clamp01(traveled / DIFFICULTY_RAMP_DISTANCE);
  const base = START_SPAWN_GAP - progress * (START_SPAWN_GAP - MIN_SPAWN_GAP);
  const jitter = (randomValue - 0.5) * SPAWN_GAP_JITTER;
  return Math.max(MIN_SPAWN_GAP * 0.8, base + jitter);
}
