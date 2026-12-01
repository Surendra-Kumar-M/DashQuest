/** Scoring */
export const DISTANCE_SCORE_MULTIPLIER = 0.1; // points per world unit
export const COIN_SCORE_VALUE = 100;

/** Coin spawning */
export const MAX_ACTIVE_COINS = 24;
export const COIN_SPAWN_DISTANCE = 1200;
export const COIN_DESPAWN_DISTANCE = -90;
export const COIN_VIEW_DISTANCE = 1200;
export const FIRST_COIN_SPAWN_TRAVEL = 180;
export const COIN_SPAWN_GAP_MIN = 320;
export const COIN_SPAWN_GAP_MAX = 620;
export const COIN_LINE_LENGTH_MIN = 3;
export const COIN_LINE_LENGTH_MAX = 6;
export const COIN_LINE_SPACING = 110;
export const COIN_LINE_CHANCE = 0.45;

/** Coin collection */
export const COIN_COLLECT_RADIUS = 42;
export const COIN_LANE_TOLERANCE = 0.45;
export const COIN_COLLECT_ANIM_MS = 220;

/** Coin rendering */
export const COIN_BASE_RADIUS = 18;
export const MIN_COIN_SCALE = 0.28;
export const COIN_HORIZON_FADE_DISTANCE = 180;
export const COIN_DESPAWN_FADE_DISTANCE = 90;
export const COIN_FLOAT_AMPLITUDE = 4;

/** Lifecycle */
export const COLLISION_TO_GAME_OVER_MS = 900;

/** Persistence keys */
export const STORAGE_KEY_BEST_SCORE = '@dashquest/bestScore';
export const STORAGE_KEY_LIFETIME_COINS = '@dashquest/lifetimeCoins';
export const STORAGE_KEY_TOTAL_GAMES = '@dashquest/totalGames';

/** HUD */
export const HUD_UPDATE_INTERVAL_MS = 100; // throttle JS HUD updates if needed; Skia HUD is per-frame derived