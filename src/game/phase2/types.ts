import type { LaneIndex } from '../phase1/types';

export type ObstacleType = 'ROAD_BLOCK' | 'LOW_BARRIER' | 'OVERHEAD_BARRIER';

export type GamePhase = 'RUNNING' | 'COLLIDED';

/** Stable numeric encoding used by render buffers and Skia derived values. */
export const OBSTACLE_TYPE_INDEX = {
  ROAD_BLOCK: 0,
  LOW_BARRIER: 1,
  OVERHEAD_BARRIER: 2,
} as const;

export function obstacleTypeFromIndex(index: number): ObstacleType {
  'worklet';

  if (index === 1) {
    return 'LOW_BARRIER';
  }
  if (index === 2) {
    return 'OVERHEAD_BARRIER';
  }
  return 'ROAD_BLOCK';
}

export function obstacleTypeIndex(type: ObstacleType): number {
  'worklet';

  switch (type) {
    case 'LOW_BARRIER':
      return 1;
    case 'OVERHEAD_BARRIER':
      return 2;
    default:
      return 0;
  }
}

/**
 * Plain mutable obstacle data. Instances are preallocated in a fixed-size pool
 * and reused forever so the frame loop never allocates.
 */
export interface Obstacle {
  id: number;
  type: ObstacleType;
  lane: LaneIndex;
  /** Distance ahead of the player, in world units. */
  distance: number;
  active: boolean;
  /** True once the obstacle has passed the collision resolution window. */
  resolved: boolean;
  width: number;
  height: number;
  depth: number;
  /** Ground-to-bar clearance for overhead barriers, 0 for other types. */
  clearanceHeight: number;
  /** Small visual variation seed, derived from the obstacle id. */
  variant: number;
}

export interface CollisionCheckResult {
  collided: boolean;
  obstacleId: number;
  obstacleType: ObstacleType | null;
  lane: number;
}
