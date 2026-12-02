import { memo } from 'react';
import { Circle, Group, Oval } from '@shopify/react-native-skia';
import {
  useDerivedValue,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { laneCenterAtY, type RoadGeometry } from '../phase1/geometry';
import { clamp01 } from '../phase2/tuning';

import type { CoinRenderBuffers } from './coinRenderBuffers';
import {
  COIN_BASE_RADIUS,
  COIN_DESPAWN_FADE_DISTANCE,
  COIN_HORIZON_FADE_DISTANCE,
  COIN_VIEW_DISTANCE,
  MIN_COIN_SCALE,
} from './tuning';

interface CoinSlotProps {
  index: number;
  buffers: SharedValue<CoinRenderBuffers>;
  version: SharedValue<number>;
  geometry: DerivedValue<RoadGeometry>;
}

export const CoinSlot = memo(function CoinSlot({
  index,
  buffers,
  version,
  geometry,
}: CoinSlotProps) {
  const active = useDerivedValue(() => {
    version.value;
    return buffers.value.active[index] > 0.5 ? 1 : 0;
  });
  const lane = useDerivedValue(() => {
    version.value;
    return buffers.value.lane[index];
  });
  const distance = useDerivedValue(() => {
    version.value;
    return buffers.value.distance[index];
  });
  const collected = useDerivedValue(() => {
    version.value;
    return buffers.value.collected[index];
  });
  const collectProgress = useDerivedValue(() => {
    version.value;
    return buffers.value.collectProgress[index];
  });
  const variant = useDerivedValue(() => {
    version.value;
    return buffers.value.variant[index];
  });

  const depthT = useDerivedValue(() => clamp01(1 - distance.value / COIN_VIEW_DISTANCE));
  const perspective = useDerivedValue(() => depthT.value * depthT.value);
  const baseY = useDerivedValue(() => {
    const g = geometry.value;
    return g.horizonY + (g.playerBaseY - g.horizonY) * perspective.value;
  });
  const scale = useDerivedValue(
    () => MIN_COIN_SCALE + (1 - MIN_COIN_SCALE) * perspective.value,
  );

  const fadeIn = useDerivedValue(() =>
    clamp01((COIN_VIEW_DISTANCE - distance.value) / COIN_HORIZON_FADE_DISTANCE),
  );
  const fadeOut = useDerivedValue(() =>
    clamp01((distance.value + COIN_DESPAWN_FADE_DISTANCE) / COIN_DESPAWN_FADE_DISTANCE),
  );

  const collectRise = useDerivedValue(() => collectProgress.value * 36 * scale.value);
  const collectScaleBoost = useDerivedValue(() => 1 + collectProgress.value * 0.35);
  const collectFade = useDerivedValue(() => 1 - collectProgress.value);

  const opacity = useDerivedValue(() => {
    if (active.value < 0.5) {
      return 0;
    }
    if (collected.value > 0.5) {
      return collectFade.value;
    }
    return fadeIn.value * fadeOut.value;
  });

  const centerX = useDerivedValue(() =>
    laneCenterAtY(geometry.value, lane.value, baseY.value),
  );
  const bob = useDerivedValue(() => {
    if (collected.value > 0.5) {
      return 0;
    }
    return Math.sin((distance.value + variant.value * 70) * 0.015) * 3 * scale.value;
  });
  const centerY = useDerivedValue(() => baseY.value - 28 * scale.value - bob.value - collectRise.value);

  const radius = useDerivedValue(
    () => COIN_BASE_RADIUS * scale.value * collectScaleBoost.value,
  );
  const innerRadius = useDerivedValue(() => radius.value * 0.72);
  const coreRadius = useDerivedValue(() => radius.value * 0.42);
  const highlightR = useDerivedValue(() => radius.value * 0.28);
  const highlightX = useDerivedValue(() => centerX.value - radius.value * 0.25);
  const highlightY = useDerivedValue(() => centerY.value - radius.value * 0.28);

  const shadowW = useDerivedValue(() => radius.value * 2.2);
  const shadowH = useDerivedValue(() => radius.value * 0.55);
  const shadowX = useDerivedValue(() => centerX.value - shadowW.value / 2);
  const shadowY = useDerivedValue(() => baseY.value - shadowH.value * 0.5);
  const shadowOpacity = useDerivedValue(() => {
    if (collected.value > 0.5) {
      return 0;
    }
    return opacity.value * 0.28;
  });

  return (
    <Group opacity={opacity}>
      <Oval
        x={shadowX}
        y={shadowY}
        width={shadowW}
        height={shadowH}
        color="#050A12"
        opacity={shadowOpacity}
      />
      {/* outer rim */}
      <Circle cx={centerX} cy={centerY} r={radius} color="#B8860B" />
      {/* face */}
      <Circle cx={centerX} cy={centerY} r={innerRadius} color="#FFD700" />
      {/* inner core */}
      <Circle cx={centerX} cy={centerY} r={coreRadius} color="#FFEC80" />
      {/* highlight */}
      <Circle cx={highlightX} cy={highlightY} r={highlightR} color="#FFF8DC" opacity={0.55} />
    </Group>
  );
});
