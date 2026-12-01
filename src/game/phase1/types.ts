import type { SharedValue } from 'react-native-reanimated';

export type PlayerState = 'RUNNING' | 'JUMPING' | 'SLIDING';

export type LaneIndex = 0 | 1 | 2;

export type SwipeAction = 'LEFT' | 'RIGHT' | 'JUMP' | 'SLIDE';

/**
 * Mutable simulation state. This is deliberately plain data: no React, no Skia,
 * and no native modules. It lives inside the frame-callback worklet.
 */
export interface PlayerRuntime {
  /** Target lane index, always an integer in [0, 2]. */
  lane: number;
  /** Eased lane position used for rendering. */
  laneVisual: number;
  state: PlayerState;
  previousState: PlayerState;
  stateElapsedMs: number;
  jumpOffset: number;
  jumpVelocity: number;
  height: number;
  animProgress: number;
  runCycle: number;
  slideRequestedInAir: boolean;
}

/**
 * Gesture intent buffer shared between the gesture worklet and the frame
 * worklet. Counters are consumed once per simulation step so a swipe is never
 * dropped or applied twice.
 */
export interface PlayerInputState {
  active: SharedValue<boolean>;
  startX: SharedValue<number>;
  startY: SharedValue<number>;
  triggered: SharedValue<boolean>;
  left: SharedValue<number>;
  right: SharedValue<number>;
  jump: SharedValue<number>;
  slide: SharedValue<number>;
}
