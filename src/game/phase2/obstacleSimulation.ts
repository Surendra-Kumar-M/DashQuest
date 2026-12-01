import { DESPAWN_DISTANCE } from './tuning';
import type { Obstacle } from './types';

/** Advances obstacles toward the player. No allocations, no rendering APIs. */
export function stepObstacles(obstacles: Obstacle[], deltaDistance: number): void {
  'worklet';

  for (let i = 0; i < obstacles.length; i += 1) {
    const obstacle = obstacles[i];
    if (!obstacle.active) {
      continue;
    }

    obstacle.distance -= deltaDistance;
    if (obstacle.distance < DESPAWN_DISTANCE) {
      obstacle.active = false;
      obstacle.resolved = true;
    }
  }
}

export function countActiveObstacles(obstacles: Obstacle[]): number {
  'worklet';

  let count = 0;
  for (let i = 0; i < obstacles.length; i += 1) {
    if (obstacles[i].active) {
      count += 1;
    }
  }
  return count;
}
