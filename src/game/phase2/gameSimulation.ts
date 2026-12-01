import { createPlayerRuntime, stepPlayer } from '../phase1/playerState';
import type { PlayerInputState, PlayerRuntime } from '../phase1/types';
import {
  START_LANE,
  STANDING_HEIGHT,
} from '../phase1/tuning';

import { checkCollisions } from './collisionSystem';
import { stepObstacles } from './obstacleSimulation';
import {
  createSpawnSystem,
  resetSpawnSystem,
  updateSpawning,
  type SpawnSystem,
} from './spawnSystem';
import {
  BASE_GAME_SPEED,
  MIN_SPAWN_GAP,
  getGameSpeed,
} from './tuning';
import {
  obstacleTypeIndex,
  type CollisionCheckResult,
  type GamePhase,
} from './types';

export interface GameRuntime {
  phase: GamePhase;
  player: PlayerRuntime;
  spawn: SpawnSystem;
  collision: CollisionCheckResult;
  collisionObstacleId: number;
  /** Numeric obstacle type for the collision indicator, -1 when none. */
  collisionType: number;
  traveled: number;
  speed: number;
}

function createCollisionResult(): CollisionCheckResult {
  return { collided: false, obstacleId: -1, obstacleType: null, lane: START_LANE };
}

export function createGameRuntime(seed: number): GameRuntime {
  return {
    phase: 'RUNNING',
    player: createPlayerRuntime(),
    spawn: createSpawnSystem(seed),
    collision: createCollisionResult(),
    collisionObstacleId: -1,
    collisionType: -1,
    traveled: 0,
    speed: BASE_GAME_SPEED,
  };
}

export function resetGame(runtime: GameRuntime, seed: number): void {
  'worklet';

  runtime.phase = 'RUNNING';

  const player = runtime.player;
  player.lane = START_LANE;
  player.laneVisual = START_LANE;
  player.state = 'RUNNING';
  player.previousState = 'RUNNING';
  player.stateElapsedMs = 0;
  player.jumpOffset = 0;
  player.jumpVelocity = 0;
  player.height = STANDING_HEIGHT;
  player.animProgress = 0;
  player.runCycle = 0;
  player.slideRequestedInAir = false;

  resetSpawnSystem(runtime.spawn, seed);

  runtime.collision.collided = false;
  runtime.collision.obstacleId = -1;
  runtime.collision.obstacleType = null;
  runtime.collision.lane = START_LANE;
  runtime.collisionObstacleId = -1;
  runtime.collisionType = -1;
  runtime.traveled = 0;
  runtime.speed = BASE_GAME_SPEED;
}

/**
 * The single gameplay simulation entry point. Collision response is applied
 * here; once COLLIDED, movement, spawning, and collision checks all stop.
 */
export function stepGame(
  runtime: GameRuntime,
  input: PlayerInputState,
  dtMs: number,
  autoSpawn: boolean,
): void {
  'worklet';

  if (runtime.phase === 'COLLIDED') {
    return;
  }

  stepPlayer(runtime.player, input, dtMs);

  const speed = getGameSpeed(runtime.spawn.traveled);
  const deltaDistance = speed * (dtMs / 1000);
  runtime.speed = speed;
  runtime.spawn.traveled += deltaDistance;
  runtime.traveled = runtime.spawn.traveled;

  if (autoSpawn) {
    updateSpawning(runtime.spawn, runtime.spawn.traveled);
  } else {
    // Avoid a burst of delayed spawns when auto spawn is switched back on.
    runtime.spawn.nextSpawnAtTraveled = runtime.spawn.traveled + MIN_SPAWN_GAP;
  }

  stepObstacles(runtime.spawn.obstacles, deltaDistance);
  checkCollisions(runtime.spawn.obstacles, runtime.player, runtime.collision);

  if (runtime.collision.collided) {
    runtime.phase = 'COLLIDED';
    runtime.collisionObstacleId = runtime.collision.obstacleId;
    runtime.collisionType =
      runtime.collision.obstacleType === null
        ? -1
        : obstacleTypeIndex(runtime.collision.obstacleType);
  }
}
