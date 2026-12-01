import type { LaneIndex } from '../phase1/types';
import type { Obstacle } from '../phase2/types';
import { nextRandom } from '../phase2/random';

import type { Coin, CoinSystem } from './types';
import {
  COIN_DESPAWN_DISTANCE,
  COIN_LINE_CHANCE,
  COIN_LINE_LENGTH_MAX,
  COIN_LINE_LENGTH_MIN,
  COIN_LINE_SPACING,
  COIN_SPAWN_DISTANCE,
  COIN_SPAWN_GAP_MAX,
  COIN_SPAWN_GAP_MIN,
  FIRST_COIN_SPAWN_TRAVEL,
  MAX_ACTIVE_COINS,
} from './tuning';

function createInactiveCoin(): Coin {
  return {
    id: 0,
    lane: 1,
    distance: 0,
    active: false,
    collected: false,
    collectProgress: 0,
    variant: 0,
  };
}

export function createCoinSystem(seed: number): CoinSystem {
  const coins: Coin[] = [];
  for (let i = 0; i < MAX_ACTIVE_COINS; i += 1) {
    coins.push(createInactiveCoin());
  }
  return {
    coins,
    renderOrder: new Array<Coin>(MAX_ACTIVE_COINS),
    nextId: 1,
    rngState: ((seed ^ 0x9e3779b9) >>> 0) || 1,
    nextCoinSpawnAtTraveled: FIRST_COIN_SPAWN_TRAVEL,
    lastCoinSpawnTraveled: -1e9,
  };
}

export function resetCoinSystem(system: CoinSystem, seed: number): void {
  'worklet';

  system.nextId = 1;
  system.rngState = ((seed ^ 0x9e3779b9) >>> 0) || 1;
  system.nextCoinSpawnAtTraveled = FIRST_COIN_SPAWN_TRAVEL;
  system.lastCoinSpawnTraveled = -1e9;

  for (let i = 0; i < system.coins.length; i += 1) {
    const coin = system.coins[i];
    coin.id = 0;
    coin.lane = 1;
    coin.distance = 0;
    coin.active = false;
    coin.collected = false;
    coin.collectProgress = 0;
    coin.variant = 0;
  }
}

function findCoinSlot(system: CoinSystem): Coin | null {
  'worklet';

  for (let i = 0; i < system.coins.length; i += 1) {
    if (!system.coins[i].active) {
      return system.coins[i];
    }
  }
  // Reuse oldest if pool is exhausted.
  let oldest: Coin | null = null;
  for (let i = 0; i < system.coins.length; i += 1) {
    const coin = system.coins[i];
    if (oldest === null || coin.id < oldest.id) {
      oldest = coin;
    }
  }
  return oldest;
}

export function spawnCoin(
  system: CoinSystem,
  lane: LaneIndex,
  distance: number,
): Coin | null {
  'worklet';

  const coin = findCoinSlot(system);
  if (coin === null) {
    return null;
  }

  coin.id = system.nextId;
  coin.lane = lane;
  coin.distance = distance;
  coin.active = true;
  coin.collected = false;
  coin.collectProgress = 0;
  coin.variant = system.nextId % 4;
  system.nextId += 1;
  return coin;
}

function isDistanceBlockedByObstacle(
  obstacles: Obstacle[],
  lane: number,
  distance: number,
): boolean {
  'worklet';

  for (let i = 0; i < obstacles.length; i += 1) {
    const obs = obstacles[i];
    if (!obs.active) {
      continue;
    }
    if (obs.lane !== lane) {
      continue;
    }
    const halfDepth = obs.depth * 0.5;
    const margin = 55; // keep coins clear of obstacle bodies
    if (distance >= obs.distance - halfDepth - margin && distance <= obs.distance + halfDepth + margin) {
      return true;
    }
  }
  return false;
}

function isLaneSafeForLine(
  obstacles: Obstacle[],
  lane: number,
  startDistance: number,
  count: number,
): boolean {
  'worklet';

  for (let i = 0; i < count; i += 1) {
    const d = startDistance + i * COIN_LINE_SPACING;
    if (isDistanceBlockedByObstacle(obstacles, lane, d)) {
      return false;
    }
  }
  return true;
}

function pickCoinLane(system: CoinSystem, obstacles: Obstacle[], distance: number): LaneIndex {
  'worklet';

  // Try lanes in random order and pick one not blocked at the anchor distance.
  const start = Math.floor(nextRandom(system) * 3);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const lane = ((start + attempt) % 3) as LaneIndex;
    if (!isDistanceBlockedByObstacle(obstacles, lane, distance)) {
      return lane;
    }
  }
  return start as LaneIndex;
}

export function updateCoinSpawning(
  system: CoinSystem,
  obstacles: Obstacle[],
  traveled: number,
): void {
  'worklet';

  if (traveled < system.nextCoinSpawnAtTraveled) {
    return;
  }

  const lane = pickCoinLane(system, obstacles, COIN_SPAWN_DISTANCE);
  const makeLine = nextRandom(system) < COIN_LINE_CHANCE;

  if (makeLine) {
    const count =
      COIN_LINE_LENGTH_MIN +
      Math.floor(nextRandom(system) * (COIN_LINE_LENGTH_MAX - COIN_LINE_LENGTH_MIN + 1));
    if (isLaneSafeForLine(obstacles, lane, COIN_SPAWN_DISTANCE, count)) {
      for (let i = 0; i < count; i += 1) {
        spawnCoin(system, lane, COIN_SPAWN_DISTANCE + i * COIN_LINE_SPACING);
      }
      system.lastCoinSpawnTraveled = traveled;
      system.nextCoinSpawnAtTraveled =
        traveled + COIN_LINE_SPACING * count + 180 + nextRandom(system) * 200;
      return;
    }
  }

  if (!isDistanceBlockedByObstacle(obstacles, lane, COIN_SPAWN_DISTANCE)) {
    spawnCoin(system, lane, COIN_SPAWN_DISTANCE);
  }

  system.lastCoinSpawnTraveled = traveled;
  const gap =
    COIN_SPAWN_GAP_MIN + nextRandom(system) * (COIN_SPAWN_GAP_MAX - COIN_SPAWN_GAP_MIN);
  system.nextCoinSpawnAtTraveled = traveled + gap;
}
