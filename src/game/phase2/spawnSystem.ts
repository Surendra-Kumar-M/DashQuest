import type { LaneIndex } from '../phase1/types';
import { START_LANE } from '../phase1/tuning';

import { nextRandom } from './random';
import {
  FIRST_SPAWN_TRAVEL,
  getObstacleSpec,
  getSpawnGap,
  MAX_ACTIVE_OBSTACLES,
  MIN_POST_ACTION_GAP,
  MIN_SAME_LANE_GAP,
  MIN_SPAWN_GAP,
  SPAWN_DISTANCE,
} from './tuning';
import {
  obstacleTypeFromIndex,
  type Obstacle,
  type ObstacleType,
} from './types';

export interface SpawnSystem {
  /** Fixed-size obstacle pool. */
  obstacles: Obstacle[];
  /** Reused scratch array used only for far-to-near render ordering. */
  renderOrder: Obstacle[];
  nextId: number;
  rngState: number;
  seed: number;
  traveled: number;
  nextSpawnAtTraveled: number;
  lastSpawnTraveled: number;
  lastLane: number;
  lastType: ObstacleType | null;
}

function createInactiveObstacle(): Obstacle {
  return {
    id: 0,
    type: 'ROAD_BLOCK',
    lane: START_LANE as LaneIndex,
    distance: 0,
    active: false,
    resolved: true,
    width: 0,
    height: 0,
    depth: 0,
    clearanceHeight: 0,
    variant: 0,
  };
}

export function createSpawnSystem(seed: number): SpawnSystem {
  const obstacles: Obstacle[] = [];
  for (let i = 0; i < MAX_ACTIVE_OBSTACLES; i += 1) {
    obstacles.push(createInactiveObstacle());
  }

  return {
    obstacles,
    renderOrder: new Array<Obstacle>(MAX_ACTIVE_OBSTACLES),
    nextId: 1,
    rngState: (seed >>> 0) || 1,
    seed,
    traveled: 0,
    nextSpawnAtTraveled: FIRST_SPAWN_TRAVEL,
    lastSpawnTraveled: -1e9,
    lastLane: START_LANE,
    lastType: null,
  };
}

export function resetSpawnSystem(system: SpawnSystem, seed: number): void {
  'worklet';

  system.nextId = 1;
  system.rngState = (seed >>> 0) || 1;
  system.seed = seed;
  system.traveled = 0;
  system.nextSpawnAtTraveled = FIRST_SPAWN_TRAVEL;
  system.lastSpawnTraveled = -1e9;
  system.lastLane = START_LANE;
  system.lastType = null;

  for (let i = 0; i < system.obstacles.length; i += 1) {
    const obstacle = system.obstacles[i];
    obstacle.id = 0;
    obstacle.type = 'ROAD_BLOCK';
    obstacle.lane = START_LANE as LaneIndex;
    obstacle.distance = 0;
    obstacle.active = false;
    obstacle.resolved = true;
    obstacle.width = 0;
    obstacle.height = 0;
    obstacle.depth = 0;
    obstacle.clearanceHeight = 0;
    obstacle.variant = 0;
  }
}

function findSpawnSlot(system: SpawnSystem): Obstacle | null {
  'worklet';

  let oldest: Obstacle | null = null;
  for (let i = 0; i < system.obstacles.length; i += 1) {
    const obstacle = system.obstacles[i];
    if (!obstacle.active) {
      return obstacle;
    }
    if (oldest === null || obstacle.id < oldest.id) {
      oldest = obstacle;
    }
  }
  return oldest;
}

export function spawnObstacle(
  system: SpawnSystem,
  type: ObstacleType,
  lane: LaneIndex,
  distance: number,
): Obstacle | null {
  'worklet';

  const obstacle = findSpawnSlot(system);
  if (obstacle === null) {
    return null;
  }

  const spec = getObstacleSpec(type);
  obstacle.id = system.nextId;
  obstacle.type = type;
  obstacle.lane = lane;
  obstacle.distance = distance;
  obstacle.active = true;
  obstacle.resolved = false;
  obstacle.width = spec.width;
  obstacle.height = spec.height;
  obstacle.depth = spec.depth;
  obstacle.clearanceHeight = spec.clearanceHeight;
  obstacle.variant = system.nextId % 3;
  system.nextId += 1;

  return obstacle;
}

function chooseType(system: SpawnSystem): ObstacleType {
  'worklet';

  let index = Math.floor(nextRandom(system) * 3);
  let type = obstacleTypeFromIndex(index);

  if (type === system.lastType && nextRandom(system) < 0.7) {
    index = (index + 1 + Math.floor(nextRandom(system) * 2)) % 3;
    type = obstacleTypeFromIndex(index);
  }

  return type;
}

function chooseLane(system: SpawnSystem, elapsed: number): LaneIndex {
  'worklet';

  let lane = Math.floor(nextRandom(system) * 3);

  if (lane === system.lastLane && elapsed < MIN_SAME_LANE_GAP) {
    lane = (lane + (nextRandom(system) < 0.5 ? 1 : 2)) % 3;
  }

  return lane as LaneIndex;
}

export function updateSpawning(system: SpawnSystem, traveled: number): void {
  'worklet';

  if (traveled < system.nextSpawnAtTraveled) {
    return;
  }

  const elapsed = traveled - system.lastSpawnTraveled;

  // Never place a new obstacle too soon after an action obstacle: the player
  // needs time to land from a jump or stand up from a slide.
  if (
    system.lastType !== null &&
    system.lastType !== 'ROAD_BLOCK' &&
    elapsed < MIN_POST_ACTION_GAP
  ) {
    system.nextSpawnAtTraveled = traveled + (MIN_POST_ACTION_GAP - elapsed);
    return;
  }

  const type = chooseType(system);
  const lane = chooseLane(system, elapsed);
  const obstacle = spawnObstacle(system, type, lane, SPAWN_DISTANCE);

  if (obstacle === null) {
    system.nextSpawnAtTraveled = traveled + MIN_SPAWN_GAP;
    return;
  }

  system.lastSpawnTraveled = traveled;
  system.lastLane = lane;
  system.lastType = type;
  system.nextSpawnAtTraveled = traveled + getSpawnGap(traveled, nextRandom(system));
}
