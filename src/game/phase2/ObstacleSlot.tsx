import { memo } from 'react';
import {
  Circle,
  Group,
  Oval,
  Rect,
  RoundedRect,
} from '@shopify/react-native-skia';
import {
  useDerivedValue,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { laneCenterAtY, type RoadGeometry } from '../phase1/geometry';

import type { ObstacleRenderBuffers } from './renderBuffers';
import {
  clamp01,
  DESPAWN_FADE_DISTANCE,
  getObstacleSpec,
  HORIZON_FADE_DISTANCE,
  MIN_OBSTACLE_SCALE,
  VIEW_DISTANCE,
} from './tuning';
import { obstacleTypeFromIndex } from './types';

interface ObstacleSlotProps {
  index: number;
  buffers: SharedValue<ObstacleRenderBuffers>;
  version: SharedValue<number>;
  geometry: DerivedValue<RoadGeometry>;
}

export const ObstacleSlot = memo(function ObstacleSlot({
  index,
  buffers,
  version,
  geometry,
}: ObstacleSlotProps) {
  const active = useDerivedValue(() => {
    version.value;
    return buffers.value.active[index] > 0.5 ? 1 : 0;
  });
  const typeIndex = useDerivedValue(() => {
    version.value;
    return buffers.value.type[index];
  });
  const lane = useDerivedValue(() => {
    version.value;
    return buffers.value.lane[index];
  });
  const distance = useDerivedValue(() => {
    version.value;
    return buffers.value.distance[index];
  });
  const variant = useDerivedValue(() => {
    version.value;
    return buffers.value.variant[index];
  });

  const depthT = useDerivedValue(() => clamp01(1 - distance.value / VIEW_DISTANCE));
  const perspective = useDerivedValue(() => depthT.value * depthT.value);
  const baseY = useDerivedValue(() => {
    const value = geometry.value;
    return value.horizonY + (value.playerBaseY - value.horizonY) * perspective.value;
  });
  const scale = useDerivedValue(
    () => MIN_OBSTACLE_SCALE + (1 - MIN_OBSTACLE_SCALE) * perspective.value,
  );
  const fadeIn = useDerivedValue(() =>
    clamp01((VIEW_DISTANCE - distance.value) / HORIZON_FADE_DISTANCE),
  );
  const fadeOut = useDerivedValue(() =>
    clamp01((distance.value + DESPAWN_FADE_DISTANCE) / DESPAWN_FADE_DISTANCE),
  );
  const opacity = useDerivedValue(
    () => active.value * fadeIn.value * fadeOut.value,
  );
  const centerX = useDerivedValue(() =>
    laneCenterAtY(geometry.value, lane.value, baseY.value),
  );

  const spec = useDerivedValue(() =>
    getObstacleSpec(obstacleTypeFromIndex(typeIndex.value)),
  );
  const width = useDerivedValue(() => spec.value.width * scale.value);
  const height = useDerivedValue(() => spec.value.height * scale.value);
  const top = useDerivedValue(() => baseY.value - height.value);

  const roadOpacity = useDerivedValue(() =>
    typeIndex.value === 0 ? opacity.value : 0,
  );
  const lowOpacity = useDerivedValue(() =>
    typeIndex.value === 1 ? opacity.value : 0,
  );
  const overheadOpacity = useDerivedValue(() =>
    typeIndex.value === 2 ? opacity.value : 0,
  );

  const roadCornerRadius = useDerivedValue(() => 8 * scale.value);
  const lowCornerRadius = useDerivedValue(() => 3 * scale.value);
  const lowBeamCornerRadius = useDerivedValue(() => 4 * scale.value);
  const overheadCornerRadius = useDerivedValue(() => 3 * scale.value);
  const overheadBeamCornerRadius = useDerivedValue(() => 4 * scale.value);
  const overheadSignInnerRadius = useDerivedValue(() => 3 * scale.value);

  const shadowWidth = useDerivedValue(() => width.value * 1.12);
  const shadowX = useDerivedValue(() => centerX.value - shadowWidth.value / 2);
  const shadowY = useDerivedValue(() => baseY.value - 4 * scale.value);
  const shadowHeight = useDerivedValue(() => 13 * scale.value);

  // ROAD_BLOCK: solid hazard crate with dark diagonal-style stripes.
  const bodyX = useDerivedValue(() => centerX.value - width.value / 2);
  const stripeShift = useDerivedValue(() => (variant.value - 1) * width.value * 0.04);
  const stripeWidth = useDerivedValue(() => width.value * 0.09);
  const stripeY = useDerivedValue(() => top.value + height.value * 0.25);
  const stripeHeight = useDerivedValue(() => height.value * 0.5);
  const stripe1X = useDerivedValue(() => bodyX.value + width.value * 0.2 + stripeShift.value);
  const stripe2X = useDerivedValue(() => bodyX.value + width.value * 0.52 + stripeShift.value);

  // LOW_BARRIER: short hurdle with a striped low beam; jump over it.
  const lowPostWidth = useDerivedValue(() => width.value * 0.11);
  const lowLeftPostX = useDerivedValue(() => centerX.value - width.value / 2);
  const lowRightPostX = useDerivedValue(
    () => centerX.value + width.value / 2 - lowPostWidth.value,
  );
  const lowBeamHeight = useDerivedValue(() => height.value * 0.38);
  const lowBeamY = useDerivedValue(() => top.value + height.value * 0.44);
  const lowStripeY = useDerivedValue(() => lowBeamY.value + lowBeamHeight.value * 0.22);
  const lowStripeHeight = useDerivedValue(() => lowBeamHeight.value * 0.56);
  const lowStripeWidth = useDerivedValue(() => width.value * 0.055);
  const lowStripe1X = useDerivedValue(() => centerX.value - width.value * 0.27);
  const lowStripe2X = useDerivedValue(() => centerX.value - width.value * 0.02);
  const lowStripe3X = useDerivedValue(() => centerX.value + width.value * 0.23);

  // OVERHEAD_BARRIER: tall posts with a warning beam; slide under the gap.
  const overheadPostWidth = useDerivedValue(() => width.value * 0.085);
  const overheadLeftPostX = useDerivedValue(() => centerX.value - width.value / 2);
  const overheadRightPostX = useDerivedValue(
    () => centerX.value + width.value / 2 - overheadPostWidth.value,
  );
  const overheadBeamHeight = useDerivedValue(
    () => (spec.value.height - spec.value.clearanceHeight) * scale.value,
  );
  const overheadSignRadius = useDerivedValue(() => 7 * scale.value);
  const overheadSignY = useDerivedValue(
    () => top.value + overheadBeamHeight.value * 0.5,
  );

  return (
    <>
      <Group opacity={roadOpacity}>
        <Oval
          x={shadowX}
          y={shadowY}
          width={shadowWidth}
          height={shadowHeight}
          color="#050A12"
          opacity={0.42}
        />
        <RoundedRect
          x={bodyX}
          y={top}
          width={width}
          height={height}
          r={roadCornerRadius}
          color="#E76F51"
        />
        <Rect
          x={bodyX}
          y={top}
          width={width}
          height={roadCornerRadius}
          color="#FFB703"
        />
        <Rect
          x={stripe1X}
          y={stripeY}
          width={stripeWidth}
          height={stripeHeight}
          color="#1B1B1B"
        />
        <Rect
          x={stripe2X}
          y={stripeY}
          width={stripeWidth}
          height={stripeHeight}
          color="#1B1B1B"
        />
      </Group>

      <Group opacity={lowOpacity}>
        <Oval
          x={shadowX}
          y={shadowY}
          width={shadowWidth}
          height={shadowHeight}
          color="#050A12"
          opacity={0.42}
        />
        <RoundedRect
          x={lowLeftPostX}
          y={top}
          width={lowPostWidth}
          height={height}
          r={lowCornerRadius}
          color="#8D99AE"
        />
        <RoundedRect
          x={lowRightPostX}
          y={top}
          width={lowPostWidth}
          height={height}
          r={lowCornerRadius}
          color="#8D99AE"
        />
        <RoundedRect
          x={bodyX}
          y={lowBeamY}
          width={width}
          height={lowBeamHeight}
          r={lowBeamCornerRadius}
          color="#FFD166"
        />
        <Rect
          x={lowStripe1X}
          y={lowStripeY}
          width={lowStripeWidth}
          height={lowStripeHeight}
          color="#1B1B1B"
        />
        <Rect
          x={lowStripe2X}
          y={lowStripeY}
          width={lowStripeWidth}
          height={lowStripeHeight}
          color="#1B1B1B"
        />
        <Rect
          x={lowStripe3X}
          y={lowStripeY}
          width={lowStripeWidth}
          height={lowStripeHeight}
          color="#1B1B1B"
        />
      </Group>

      <Group opacity={overheadOpacity}>
        <Oval
          x={shadowX}
          y={shadowY}
          width={shadowWidth}
          height={shadowHeight}
          color="#050A12"
          opacity={0.42}
        />
        <RoundedRect
          x={overheadLeftPostX}
          y={top}
          width={overheadPostWidth}
          height={height}
          r={overheadCornerRadius}
          color="#6C63FF"
        />
        <RoundedRect
          x={overheadRightPostX}
          y={top}
          width={overheadPostWidth}
          height={height}
          r={overheadCornerRadius}
          color="#6C63FF"
        />
        <RoundedRect
          x={bodyX}
          y={top}
          width={width}
          height={overheadBeamHeight}
          r={overheadBeamCornerRadius}
          color="#9D4EDD"
        />
        <Circle
          cx={centerX}
          cy={overheadSignY}
          r={overheadSignRadius}
          color="#FFE066"
        />
        <Circle
          cx={centerX}
          cy={overheadSignY}
          r={overheadSignInnerRadius}
          color="#1B1B1B"
        />
      </Group>
    </>
  );
});
