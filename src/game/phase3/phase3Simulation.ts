import { createPlayerRuntime, stepPlayer } from '../phase1/playerState';
import type { PlayerInputState, PlayerRuntime } from '../phase1/types';
import { START_LANE, STANDING_HEIGHT } from '../phase1/tuning';
import { checkCollisions } from '../phase2/collisionSystem';
import { stepObstacles } from '../phase2/obstacleSimulation';
import { createSpawnSystem, resetSpawnSystem, updateSpawning } from '../phase2/spawnSystem';
import { BASE_GAME_SPEED, MIN_SPAWN_GAP, getGameSpeed } from '../phase2/tuning';
import { obstacleTypeIndex } from '../phase2/types';

import { checkCoinCollection, stepCoins } from './coinSimulation';
import { createCoinSystem, resetCoinSystem, updateCoinSpawning } from './coinSystem';
import {
  COIN_SCORE_VALUE,
  COIN_SPAWN_GAP_MIN,
  COLLISION_TO_GAME_OVER_MS,
  DISTANCE_SCORE_MULTIPLIER,
} from './tuning';
import type { CoinCollectionResult, Phase3Runtime, ScoreState } from './types';

function createCollisionResult() {
  return { collided: false, obstacleId: -1, obstacleType: null, lane: START_LANE as number };
}

function createCoinCollectionResult(): CoinCollectionResult {
  return { collected: false, coinId: -1 };
}

function createScoreState(): ScoreState {
  return {
    distanceScore: 0,
    coinScore: 0,
    coinsCollected: 0,
    distanceTraveled: 0,
  };
}

function resetPlayer(player: PlayerRuntime): void {
  'worklet';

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
}

export function createPhase3Runtime(seed: number, sessionId: number): Phase3Runtime {
  return {
    phase: 'READY',
    collidedElapsedMs: 0,
    player: createPlayerRuntime(),
    spawn: createSpawnSystem(seed),
    collision: createCollisionResult(),
    collisionObstacleId: -1,
    collisionType: -1,
    coins: createCoinSystem(seed),
    coinCollection: createCoinCollectionResult(),
    score: createScoreState(),
    traveled: 0,
    speed: BASE_GAME_SPEED,
    sessionId,
  };
}

export function resetPhase3Runtime(
  runtime: Phase3Runtime,
  seed: number,
  sessionId: number,
): void {
  'worklet';

  runtime.phase = 'RUNNING';
  runtime.collidedElapsedMs = 0;
  resetPlayer(runtime.player);
  resetSpawnSystem(runtime.spawn, seed);
  resetCoinSystem(runtime.coins, seed);

  runtime.collision.collided = false;
  runtime.collision.obstacleId = -1;
  runtime.collision.obstacleType = null;
  runtime.collision.lane = START_LANE;
  runtime.collisionObstacleId = -1;
  runtime.collisionType = -1;

  runtime.coinCollection.collected = false;
  runtime.coinCollection.coinId = -1;

  runtime.score.distanceScore = 0;
  runtime.score.coinScore = 0;
  runtime.score.coinsCollected = 0;
  runtime.score.distanceTraveled = 0;

  runtime.traveled = 0;
  runtime.speed = BASE_GAME_SPEED;
  runtime.sessionId = sessionId;
}

export function startPhase3Run(runtime: Phase3Runtime): void {
  'worklet';

  if (runtime.phase === 'READY') {
    runtime.phase = 'RUNNING';
  }
}

export function pausePhase3Run(runtime: Phase3Runtime): void {
  'worklet';

  if (runtime.phase === 'RUNNING') {
    runtime.phase = 'PAUSED';
  }
}

export function resumePhase3Run(runtime: Phase3Runtime): void {
  'worklet';

  if (runtime.phase === 'PAUSED') {
    runtime.phase = 'RUNNING';
  }
}

export function stepPhase3(
  runtime: Phase3Runtime,
  input: PlayerInputState,
  dtMs: number,
  autoSpawn: boolean,
): boolean {
  'worklet';

  if (runtime.phase === 'GAME_OVER' || runtime.phase === 'PAUSED' || runtime.phase === 'READY') {
    return false;
  }

  if (runtime.phase === 'COLLIDED') {
    runtime.collidedElapsedMs += dtMs;
    if (runtime.collidedElapsedMs >= COLLISION_TO_GAME_OVER_MS) {
      runtime.phase = 'GAME_OVER';
      return true; // transitioned to GAME_OVER
    }
    return false;
  }

  stepPlayer(runtime.player, input, dtMs);

  const speed = getGameSpeed(runtime.spawn.traveled);
  const deltaDistance = speed * (dtMs / 1000);
  runtime.speed = speed;
  runtime.spawn.traveled += deltaDistance;
  runtime.traveled = runtime.spawn.traveled;
  runtime.score.distanceTraveled = runtime.spawn.traveled;
  runtime.score.distanceScore += deltaDistance * DISTANCE_SCORE_MULTIPLIER;

  if (autoSpawn) {
    updateSpawning(runtime.spawn, runtime.spawn.traveled);
    updateCoinSpawning(runtime.coins, runtime.spawn.obstacles, runtime.spawn.traveled);
  } else {
    runtime.spawn.nextSpawnAtTraveled = runtime.spawn.traveled + MIN_SPAWN_GAP;
    runtime.coins.nextCoinSpawnAtTraveled = runtime.spawn.traveled + COIN_SPAWN_GAP_MIN;
  }

  stepObstacles(runtime.spawn.obstacles, deltaDistance);
  stepCoins(runtime.coins.coins, deltaDistance, dtMs);

  checkCoinCollection(runtime.coins.coins, runtime.player, runtime.coinCollection);
  if (runtime.coinCollection.collected) {
    runtime.score.coinsCollected += 1;
    runtime.score.coinScore += COIN_SCORE_VALUE;
  }

  checkCollisions(runtime.spawn.obstacles, runtime.player, runtime.collision);
  if (runtime.collision.collided) {
    runtime.phase = 'COLLIDED';
    runtime.collidedElapsedMs = 0;
    runtime.collisionObstacleId = runtime.collision.obstacleId;
    runtime.collisionType =
      runtime.collision.obstacleType === null
        ? -1
        : obstacleTypeIndex(runtime.collision.obstacleType);
  }

  return false;
}

export function getTotalScore(runtime: Phase3Runtime): number {
  'worklet';

  return Math.floor(runtime.score.distanceScore + runtime.score.coinScore);
}
