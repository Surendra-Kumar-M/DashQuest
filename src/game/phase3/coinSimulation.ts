import type { PlayerRuntime } from '../phase1/types';

import type { Coin, CoinCollectionResult } from './types';
import {
  COIN_COLLECT_ANIM_MS,
  COIN_COLLECT_RADIUS,
  COIN_DESPAWN_DISTANCE,
  COIN_LANE_TOLERANCE,
} from './tuning';

export function stepCoins(
  coins: Coin[],
  deltaDistance: number,
  dtMs: number,
): void {
  'worklet';

  for (let i = 0; i < coins.length; i += 1) {
    const coin = coins[i];
    if (!coin.active) {
      continue;
    }

    if (coin.collected) {
      coin.collectProgress += dtMs / COIN_COLLECT_ANIM_MS;
      if (coin.collectProgress >= 1) {
        coin.active = false;
        coin.collected = false;
        coin.collectProgress = 0;
      }
      continue;
    }

    coin.distance -= deltaDistance;
    if (coin.distance < COIN_DESPAWN_DISTANCE) {
      coin.active = false;
    }
  }
}

export function checkCoinCollection(
  coins: Coin[],
  player: PlayerRuntime,
  out: CoinCollectionResult,
): void {
  'worklet';

  out.collected = false;
  out.coinId = -1;

  for (let i = 0; i < coins.length; i += 1) {
    const coin = coins[i];
    if (!coin.active || coin.collected) {
      continue;
    }

    if (Math.abs(coin.distance) > COIN_COLLECT_RADIUS) {
      continue;
    }

    if (Math.abs(player.laneVisual - coin.lane) > COIN_LANE_TOLERANCE) {
      continue;
    }

    coin.collected = true;
    coin.collectProgress = 0;
    out.collected = true;
    out.coinId = coin.id;
    return;
  }
}

export function countActiveCoins(coins: Coin[]): number {
  'worklet';

  let count = 0;
  for (let i = 0; i < coins.length; i += 1) {
    if (coins[i].active) {
      count += 1;
    }
  }
  return count;
}
