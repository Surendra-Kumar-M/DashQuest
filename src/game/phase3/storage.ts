import AsyncStorage from '@react-native-async-storage/async-storage';

import type { PersistedStats } from './types';
import {
  STORAGE_KEY_BEST_SCORE,
  STORAGE_KEY_LIFETIME_COINS,
  STORAGE_KEY_TOTAL_GAMES,
} from './tuning';

export type StatField = keyof PersistedStats;

export interface LoadStatsResult {
  stats: PersistedStats;
  failedFields: StatField[];
}

export interface SaveStatsOptions {
  skipFields?: ReadonlySet<StatField> | readonly StatField[];
}

export interface SaveStatsResult {
  ok: boolean;
  writtenFields: StatField[];
  failedFields: StatField[];
  error?: unknown;
}

export const DEFAULT_STATS: PersistedStats = {
  bestScore: 0,
  totalLifetimeCoins: 0,
  totalGamesPlayed: 0,
};

const STAT_KEY_MAP: ReadonlyArray<{ field: StatField; key: string }> = [
  { field: 'bestScore', key: STORAGE_KEY_BEST_SCORE },
  { field: 'totalLifetimeCoins', key: STORAGE_KEY_LIFETIME_COINS },
  { field: 'totalGamesPlayed', key: STORAGE_KEY_TOTAL_GAMES },
];

const STRICT_NON_NEGATIVE_INT_RE = /^\d+$/;

let writeQueue: Promise<void> = Promise.resolve();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function parseStoredInt(value: string | null | undefined, field: StatField, fallback: number): number {
  if (value === null || value === undefined) {
    return fallback;
  }
  if (!STRICT_NON_NEGATIVE_INT_RE.test(value)) {
    console.warn(`[DashQuest][storage] Rejected malformed stored ${field} value: "${value}".`);
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    console.warn(`[DashQuest][storage] Rejected unsafe/negative stored ${field} value: "${value}".`);
    return fallback;
  }
  return parsed;
}

function sanitizeCounter(value: number, field: StatField): number {
  if (!Number.isFinite(value) || value < 0) {
    console.warn(`[DashQuest][storage] Invalid ${field} value (${String(value)}); clamping to 0.`);
    return 0;
  }
  const floored = Math.floor(value);
  if (floored > Number.MAX_SAFE_INTEGER) {
    console.warn(`[DashQuest][storage] ${field} exceeded MAX_SAFE_INTEGER; clamping.`);
    return Number.MAX_SAFE_INTEGER;
  }
  return floored;
}

export async function loadPersistedStatsDetailed(): Promise<LoadStatsResult> {
  const stats: PersistedStats = { ...DEFAULT_STATS };
  const failedFields: StatField[] = [];

  try {
    const pairs = await AsyncStorage.multiGet(STAT_KEY_MAP.map((entry) => entry.key));
    const pairMap = new Map<string, string | null>(pairs);
    for (const entry of STAT_KEY_MAP) {
      stats[entry.field] = parseStoredInt(pairMap.get(entry.key) ?? null, entry.field, 0);
    }
    return { stats, failedFields };
  } catch (batchErr) {
    console.warn(
      '[DashQuest][storage] multiGet failed; falling back to per-key reads:',
      batchErr,
    );
  }

  const settled = await Promise.allSettled(
    STAT_KEY_MAP.map((entry) => AsyncStorage.getItem(entry.key)),
  );

  for (let i = 0; i < STAT_KEY_MAP.length; i += 1) {
    const entry = STAT_KEY_MAP[i];
    const result = settled[i];
    if (result.status === 'fulfilled') {
      stats[entry.field] = parseStoredInt(result.value, entry.field, 0);
    } else {
      console.warn(
        `[DashQuest][storage] Failed to read ${entry.field} (${entry.key}):`,
        result.reason,
      );
      failedFields.push(entry.field);
    }
  }

  return { stats, failedFields };
}

export async function retryReadFailedFields(
  fields: readonly StatField[],
): Promise<{ values: Partial<PersistedStats>; failedFields: StatField[] }> {
  const targetEntries = STAT_KEY_MAP.filter((entry) => fields.includes(entry.field));
  if (targetEntries.length === 0) {
    return { values: {}, failedFields: [] };
  }

  const settled = await Promise.allSettled(
    targetEntries.map((entry) => AsyncStorage.getItem(entry.key)),
  );
  const values: Partial<PersistedStats> = {};
  const failedFields: StatField[] = [];

  for (let i = 0; i < targetEntries.length; i += 1) {
    const entry = targetEntries[i];
    const result = settled[i];
    if (result.status === 'fulfilled') {
      values[entry.field] = parseStoredInt(result.value, entry.field, 0);
    } else {
      console.warn(
        `[DashQuest][storage] Retry read failed for ${entry.field} (${entry.key}):`,
        result.reason,
      );
      failedFields.push(entry.field);
    }
  }

  return { values, failedFields };
}

export async function loadPersistedStats(): Promise<PersistedStats> {
  const { stats } = await loadPersistedStatsDetailed();
  return stats;
}

export async function savePersistedStatsDetailed(
  stats: PersistedStats,
  options?: SaveStatsOptions,
): Promise<SaveStatsResult> {
  const skipSet = options?.skipFields
    ? options.skipFields instanceof Set
      ? options.skipFields
      : new Set(options.skipFields)
    : null;

  const pairs: Array<readonly [string, string]> = [];
  const writtenFields: StatField[] = [];
  const skippedFields: StatField[] = [];

  for (const entry of STAT_KEY_MAP) {
    if (skipSet?.has(entry.field)) {
      skippedFields.push(entry.field);
      continue;
    }
    const cleanValue = sanitizeCounter(stats[entry.field], entry.field);
    pairs.push([entry.key, String(cleanValue)] as const);
    writtenFields.push(entry.field);
  }

  if (pairs.length === 0) {
    return { ok: false, writtenFields: [], failedFields: skippedFields };
  }

  return enqueueWrite(async () => {
    try {
      await AsyncStorage.multiSet(pairs);
      return {
        ok: skippedFields.length === 0,
        writtenFields,
        failedFields: skippedFields,
      };
    } catch (error) {
      console.warn('[DashQuest][storage] multiSet failed:', error);
      return {
        ok: false,
        writtenFields: [],
        failedFields: [...writtenFields, ...skippedFields],
        error,
      };
    }
  });
}

export async function savePersistedStats(stats: PersistedStats): Promise<void> {
  await savePersistedStatsDetailed(stats);
}
