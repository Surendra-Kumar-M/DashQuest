import type { PlayerRuntime } from '../phase1/types';

import {
  JUMP_CLEARANCE_TOLERANCE,
  LANE_COLLISION_TOLERANCE,
  PLAYER_COLLISION_DEPTH,
  RESOLVE_DISTANCE,
  SLIDE_CLEARANCE_TOLERANCE,
} from './tuning';
import type { CollisionCheckResult, Obstacle } from './types';

/**
 * Fills `out` in place so the frame loop never allocates. Obstacles that have
 * passed the player are marked resolved and never checked again.
 */
export function checkCollisions(
  obstacles: Obstacle[],
  player: PlayerRuntime,
  out: CollisionCheckResult,
): void {
  'worklet';

  out.collided = false;
  out.obstacleId = -1;
  out.obstacleType = null;
  out.lane = player.lane;

  for (let i = 0; i < obstacles.length; i += 1) {
    const obstacle = obstacles[i];
    if (!obstacle.active || obstacle.resolved) {
      continue;
    }

    if (obstacle.distance < -RESOLVE_DISTANCE) {
      obstacle.resolved = true;
      continue;
    }

    const collisionRange = obstacle.depth * 0.5 + PLAYER_COLLISION_DEPTH;
    if (Math.abs(obstacle.distance) > collisionRange) {
      continue;
    }

    if (Math.abs(player.laneVisual - obstacle.lane) > LANE_COLLISION_TOLERANCE) {
      if (obstacle.distance < -RESOLVE_DISTANCE) {
        obstacle.resolved = true;
      }
      continue;
    }

    let avoided = false;

    if (
      obstacle.type === 'LOW_BARRIER' &&
      player.state === 'JUMPING' &&
      player.jumpOffset >= obstacle.height + JUMP_CLEARANCE_TOLERANCE
    ) {
      avoided = true;
    }

    if (
      obstacle.type === 'OVERHEAD_BARRIER' &&
      player.state === 'SLIDING' &&
      player.height <= obstacle.clearanceHeight + SLIDE_CLEARANCE_TOLERANCE
    ) {
      avoided = true;
    }

    // ROAD_BLOCK has no state-based escape: the only valid answer is a lane
    // change, already enforced by the lane alignment check above.

    if (avoided) {
      if (obstacle.distance < -RESOLVE_DISTANCE) {
        obstacle.resolved = true;
      }
      continue;
    }

    out.collided = true;
    out.obstacleId = obstacle.id;
    out.obstacleType = obstacle.type;
    out.lane = obstacle.lane;
    obstacle.resolved = true;
    return;
  }
}
