import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PersistedStats } from './types';
import {
  STORAGE_KEY_BEST_SCORE,
  STORAGE_KEY_LIFETIME_COINS,
  STORAGE_KEY_TOTAL_GAMES,
} from './tuning';

export const DEFAULT_STATS: PersistedStats = {
  bestScore: 0,
  totalLifetimeCoins: 0,
  totalGamesPlayed: 0,
};

function safeInt(value: string | null, fallback: number): number {
  if (value === null) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }
  return parsed;
}

export async function loadPersistedStats(): Promise<PersistedStats> {
  try {
    const [bestScore, totalLifetimeCoins, totalGamesPlayed] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEY_BEST_SCORE),
      AsyncStorage.getItem(STORAGE_KEY_LIFETIME_COINS),
      AsyncStorage.getItem(STORAGE_KEY_TOTAL_GAMES),
    ]);

    return {
      bestScore: safeInt(bestScore, 0),
      totalLifetimeCoins: safeInt(totalLifetimeCoins, 0),
      totalGamesPlayed: safeInt(totalGamesPlayed, 0),
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export async function savePersistedStats(stats: PersistedStats): Promise<void> {
  try {
    await Promise.all([
      AsyncStorage.setItem(STORAGE_KEY_BEST_SCORE, String(Math.max(0, Math.floor(stats.bestScore)))),
      AsyncStorage.setItem(
        STORAGE_KEY_LIFETIME_COINS,
        String(Math.max(0, Math.floor(stats.totalLifetimeCoins))),
      ),
      AsyncStorage.setItem(
        STORAGE_KEY_TOTAL_GAMES,
        String(Math.max(0, Math.floor(stats.totalGamesPlayed))),
      ),
    ]);
  } catch {
    // Offline/local-storage failure should not crash gameplay.
  }
}
