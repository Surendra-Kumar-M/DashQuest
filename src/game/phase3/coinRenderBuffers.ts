import type { Coin, CoinSystem } from './types';
import { MAX_ACTIVE_COINS } from './tuning';

export interface CoinRenderBuffers {
  active: number[];
  lane: number[];
  distance: number[];
  collected: number[];
  collectProgress: number[];
  variant: number[];
}

export function createCoinRenderBuffers(): CoinRenderBuffers {
  return {
    active: new Array<number>(MAX_ACTIVE_COINS).fill(0),
    lane: new Array<number>(MAX_ACTIVE_COINS).fill(1),
    distance: new Array<number>(MAX_ACTIVE_COINS).fill(0),
    collected: new Array<number>(MAX_ACTIVE_COINS).fill(0),
    collectProgress: new Array<number>(MAX_ACTIVE_COINS).fill(0),
    variant: new Array<number>(MAX_ACTIVE_COINS).fill(0),
  };
}

export function syncCoinRenderBuffers(
  system: CoinSystem,
  buffers: CoinRenderBuffers,
): void {
  'worklet';

  const order = system.renderOrder;
  let count = 0;

  for (let i = 0; i < system.coins.length && count < MAX_ACTIVE_COINS; i += 1) {
    const coin = system.coins[i];
    if (coin.active) {
      order[count] = coin;
      count += 1;
    }
  }

  for (let i = 1; i < count; i += 1) {
    const key = order[i];
    let j = i - 1;
    while (j >= 0 && order[j].distance < key.distance) {
      order[j + 1] = order[j];
      j -= 1;
    }
    order[j + 1] = key;
  }

  for (let slot = 0; slot < MAX_ACTIVE_COINS; slot += 1) {
    if (slot < count) {
      const coin: Coin = order[slot];
      buffers.active[slot] = 1;
      buffers.lane[slot] = coin.lane;
      buffers.distance[slot] = coin.distance;
      buffers.collected[slot] = coin.collected ? 1 : 0;
      buffers.collectProgress[slot] = coin.collectProgress;
      buffers.variant[slot] = coin.variant;
    } else {
      buffers.active[slot] = 0;
    }
  }
}
