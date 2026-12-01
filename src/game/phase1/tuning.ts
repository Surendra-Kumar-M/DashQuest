export const LANE_COUNT = 3;
export const MIN_LANE = 0;
export const MAX_LANE = 2;
export const START_LANE = 1;

export const MAX_FRAME_MS = 50;

/** Higher values make the character reach the target lane faster. */
export const LANE_FOLLOW_STIFFNESS = 13;
export const HEIGHT_FOLLOW_STIFFNESS = 18;

export const RUN_CYCLE_HZ = 2.1;

export const JUMP_INITIAL_VELOCITY = 620;
export const GRAVITY = 1750;
export const JUMP_DURATION_ESTIMATE_MS = (2 * JUMP_INITIAL_VELOCITY / GRAVITY) * 1000;

export const SLIDE_DURATION_MS = 900;

export const PLAYER_WIDTH = 58;
export const STANDING_HEIGHT = 96;
export const SLIDING_HEIGHT = 46;

export const SWIPE_THRESHOLD_PX = 28;
export const SWIPE_AXIS_BIAS = 1.15;
