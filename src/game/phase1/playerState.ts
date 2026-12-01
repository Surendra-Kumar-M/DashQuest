import {
  GRAVITY,
  HEIGHT_FOLLOW_STIFFNESS,
  JUMP_DURATION_ESTIMATE_MS,
  JUMP_INITIAL_VELOCITY,
  LANE_FOLLOW_STIFFNESS,
  MAX_LANE,
  MIN_LANE,
  RUN_CYCLE_HZ,
  SLIDE_DURATION_MS,
  SLIDING_HEIGHT,
  START_LANE,
  STANDING_HEIGHT,
} from './tuning';
import type { PlayerInputState, PlayerRuntime } from './types';

export function createPlayerRuntime(): PlayerRuntime {
  return {
    lane: START_LANE,
    laneVisual: START_LANE,
    state: 'RUNNING',
    previousState: 'RUNNING',
    stateElapsedMs: 0,
    jumpOffset: 0,
    jumpVelocity: 0,
    height: STANDING_HEIGHT,
    animProgress: 0,
    runCycle: 0,
    slideRequestedInAir: false,
  };
}

function startJump(player: PlayerRuntime): void {
  'worklet';
  player.state = 'JUMPING';
  player.stateElapsedMs = 0;
  player.jumpVelocity = JUMP_INITIAL_VELOCITY;
  player.jumpOffset = Math.max(player.jumpOffset, 0.01);
  player.slideRequestedInAir = false;
}

function startSlide(player: PlayerRuntime): void {
  'worklet';
  player.state = 'SLIDING';
  player.stateElapsedMs = 0;
  player.jumpOffset = 0;
  player.jumpVelocity = 0;
  player.slideRequestedInAir = false;
}

function consumeLaneInput(player: PlayerRuntime, input: PlayerInputState): void {
  'worklet';

  if (input.left.value > 0) {
    player.lane = Math.max(MIN_LANE, player.lane - 1);
    input.left.value -= 1;
  }

  if (input.right.value > 0) {
    player.lane = Math.min(MAX_LANE, player.lane + 1);
    input.right.value -= 1;
  }
}

/**
 * Advances the player simulation by one fixed-duration step.
 * Pure with respect to rendering: no React, no Skia, no native modules.
 */
export function stepPlayer(
  player: PlayerRuntime,
  input: PlayerInputState,
  dtMs: number,
): void {
  'worklet';

  const dt = dtMs / 1000;
  player.previousState = player.state;

  consumeLaneInput(player, input);

  const jumpPressed = input.jump.value > 0;
  if (jumpPressed) {
    input.jump.value -= 1;
  }

  const slidePressed = input.slide.value > 0;
  if (slidePressed) {
    input.slide.value -= 1;
  }

  const laneAlpha = 1 - Math.exp(-LANE_FOLLOW_STIFFNESS * dt);
  player.laneVisual += (player.lane - player.laneVisual) * laneAlpha;
  if (Math.abs(player.lane - player.laneVisual) < 0.001) {
    player.laneVisual = player.lane;
  }

  if (jumpPressed) {
    startJump(player);
  } else if (slidePressed) {
    if (player.state === 'JUMPING') {
      player.slideRequestedInAir = true;
    } else {
      startSlide(player);
    }
  }

  if (player.state === 'JUMPING') {
    player.stateElapsedMs += dtMs;
    player.jumpVelocity -= GRAVITY * dt;
    player.jumpOffset += player.jumpVelocity * dt;

    if (player.jumpOffset <= 0) {
      player.jumpOffset = 0;
      player.jumpVelocity = 0;
      if (player.slideRequestedInAir) {
        startSlide(player);
      } else {
        player.state = 'RUNNING';
        player.stateElapsedMs = 0;
      }
    }
  } else if (player.state === 'SLIDING') {
    player.stateElapsedMs += dtMs;
    if (player.stateElapsedMs >= SLIDE_DURATION_MS) {
      player.state = 'RUNNING';
      player.stateElapsedMs = 0;
    }
  } else {
    player.stateElapsedMs += dtMs;
    player.runCycle = (player.runCycle + dt * RUN_CYCLE_HZ) % 1;
  }

  const targetHeight = player.state === 'SLIDING' ? SLIDING_HEIGHT : STANDING_HEIGHT;
  const heightAlpha = 1 - Math.exp(-HEIGHT_FOLLOW_STIFFNESS * dt);
  player.height += (targetHeight - player.height) * heightAlpha;

  if (player.state === 'RUNNING') {
    player.animProgress = player.runCycle;
  } else {
    const duration =
      player.state === 'SLIDING' ? SLIDE_DURATION_MS : JUMP_DURATION_ESTIMATE_MS;
    player.animProgress = Math.min(player.stateElapsedMs / duration, 1);
  }
}
