import type { LaneIndex } from '../phase1/types';
import type { Obstacle, CollisionCheckResult } from '../phase2/types';
import type { SpawnSystem } from '../phase2/spawnSystem';

export type GamePhase = 'READY' | 'RUNNING' | 'PAUSED' | 'COLLIDED' | 'GAME_OVER';

export interface Coin {
  id: number;
  lane: LaneIndex;
  /** Distance ahead of the player, in world units. */
  distance: number;
  active: boolean;
  collected: boolean;
  /** 0..1 animation progress when collected. */
  collectProgress: number;
  /** Visual size variation seed. */
  variant: number;
}

export interface CoinSystem {
  coins: Coin[];
  renderOrder: Coin[];
  nextId: number;
  rngState: number;
  nextCoinSpawnAtTraveled: number;
  lastCoinSpawnTraveled: number;
}

export interface ScoreState {
  distanceScore: number;
  coinScore: number;
  coinsCollected: number;
  distanceTraveled: number;
}

export interface PersistedStats {
  bestScore: number;
  totalLifetimeCoins: number;
  totalGamesPlayed: number;
}

export interface CoinCollectionResult {
  collected: boolean;
  coinId: number;
}

export interface Phase3Runtime {
  phase: GamePhase;
  /** Time spent in COLLIDED before transitioning to GAME_OVER. */
  collidedElapsedMs: number;
  player: import('../phase1/types').PlayerRuntime;
  spawn: SpawnSystem;
  collision: CollisionCheckResult;
  collisionObstacleId: number;
  collisionType: number;
  coins: CoinSystem;
  coinCollection: CoinCollectionResult;
  score: ScoreState;
  traveled: number;
  speed: number;
  /** Session id used to invalidate stale async persistence callbacks. */
  sessionId: number;
}