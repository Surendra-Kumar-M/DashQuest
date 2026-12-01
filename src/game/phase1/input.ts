import { useMemo } from 'react';
import { useSharedValue } from 'react-native-reanimated';

import { SWIPE_AXIS_BIAS, SWIPE_THRESHOLD_PX } from './tuning';
import type { PlayerInputState } from './types';

export function usePlayerInput(): PlayerInputState {
  const active = useSharedValue(false);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const triggered = useSharedValue(false);
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const jump = useSharedValue(0);
  const slide = useSharedValue(0);

  return useMemo(
    () => ({ active, startX, startY, triggered, left, right, jump, slide }),
    [active, startX, startY, triggered, left, right, jump, slide],
  );
}

export function beginSwipe(input: PlayerInputState, x: number, y: number): void {
  'worklet';
  input.active.value = true;
  input.startX.value = x;
  input.startY.value = y;
  input.triggered.value = false;
}

export function updateSwipe(
  input: PlayerInputState,
  translationX: number,
  translationY: number,
): void {
  'worklet';

  if (!input.active.value || input.triggered.value) {
    return;
  }

  const absX = Math.abs(translationX);
  const absY = Math.abs(translationY);

  if (absX >= SWIPE_THRESHOLD_PX && absX > absY * SWIPE_AXIS_BIAS) {
    if (translationX < 0) {
      input.left.value += 1;
    } else {
      input.right.value += 1;
    }
    input.triggered.value = true;
    return;
  }

  if (absY >= SWIPE_THRESHOLD_PX && absY > absX * SWIPE_AXIS_BIAS) {
    if (translationY < 0) {
      input.jump.value += 1;
    } else {
      input.slide.value += 1;
    }
    input.triggered.value = true;
  }
}

export function endSwipe(input: PlayerInputState): void {
  'worklet';
  input.active.value = false;
  input.triggered.value = false;
}
