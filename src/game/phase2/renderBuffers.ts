import {
  obstacleTypeIndex,
  type Obstacle,
} from './types';
import type { SpawnSystem } from './spawnSystem';
import { MAX_ACTIVE_OBSTACLES } from './tuning';

/**
 * Fixed arrays shared with Skia derived values. `version` is bumped by the
 * frame loop so derived values recompute after in-place buffer updates.
 */
export interface ObstacleRenderBuffers {
  active: number[];
  type: number[];
  lane: number[];
  distance: number[];
  variant: number[];
}

export function createObstacleRenderBuffers(): ObstacleRenderBuffers {
  return {
    active: new Array<number>(MAX_ACTIVE_OBSTACLES).fill(0),
    type: new Array<number>(MAX_ACTIVE_OBSTACLES).fill(0),
    lane: new Array<number>(MAX_ACTIVE_OBSTACLES).fill(1),
    distance: new Array<number>(MAX_ACTIVE_OBSTACLES).fill(0),
    variant: new Array<number>(MAX_ACTIVE_OBSTACLES).fill(0),
  };
}

/** Writes active obstacles into render slots, sorted far-to-near. */
export function syncObstacleRenderBuffers(
  system: SpawnSystem,
  buffers: ObstacleRenderBuffers,
): void {
  'worklet';

  const order = system.renderOrder;
  let count = 0;

  for (let i = 0; i < system.obstacles.length && count < MAX_ACTIVE_OBSTACLES; i += 1) {
    const obstacle = system.obstacles[i];
    if (obstacle.active) {
      order[count] = obstacle;
      count += 1;
    }
  }

  // Insertion sort is optimal here: the pool is tiny and usually nearly sorted.
  for (let i = 1; i < count; i += 1) {
    const key = order[i];
    let j = i - 1;
    while (j >= 0 && order[j].distance < key.distance) {
      order[j + 1] = order[j];
      j -= 1;
    }
    order[j + 1] = key;
  }

  for (let slot = 0; slot < MAX_ACTIVE_OBSTACLES; slot += 1) {
    if (slot < count) {
      const obstacle: Obstacle = order[slot];
      buffers.active[slot] = 1;
      buffers.type[slot] = obstacleTypeIndex(obstacle.type);
      buffers.lane[slot] = obstacle.lane;
      buffers.distance[slot] = obstacle.distance;
      buffers.variant[slot] = obstacle.variant;
    } else {
      buffers.active[slot] = 0;
    }
  }
}
