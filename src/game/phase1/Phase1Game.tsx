import {
  Canvas,
  Circle,
  Fill,
  Line,
  Oval,
  Path,
  Rect,
  RoundedRect,
  Skia,
  Text as SkText,
  matchFont,
  type SkPath,
} from '@shopify/react-native-skia';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { getRoadGeometry, laneCenterAtY } from './geometry';
import { beginSwipe, endSwipe, updateSwipe, usePlayerInput } from './input';
import { createPlayerRuntime, stepPlayer } from './playerState';
import { MAX_FRAME_MS, PLAYER_WIDTH } from './tuning';

function buildRoadPath(width: number, height: number): SkPath {
  'worklet';

  const geometry = getRoadGeometry(width, height);
  return Skia.Path.Polygon(
    [
      { x: geometry.width / 2 - geometry.topHalfWidth, y: geometry.horizonY },
      { x: geometry.width / 2 + geometry.topHalfWidth, y: geometry.horizonY },
      { x: geometry.width / 2 + geometry.bottomHalfWidth, y: geometry.bottomY },
      { x: geometry.width / 2 - geometry.bottomHalfWidth, y: geometry.bottomY },
    ],
    true,
  );
}

function buildLanePath(width: number, height: number, lane: number): SkPath {
  'worklet';

  const geometry = getRoadGeometry(width, height);
  const left = lane - 0.5;
  const right = lane + 0.5;

  return Skia.Path.Polygon(
    [
      { x: laneCenterAtY(geometry, left, geometry.horizonY), y: geometry.horizonY },
      { x: laneCenterAtY(geometry, right, geometry.horizonY), y: geometry.horizonY },
      { x: laneCenterAtY(geometry, right, geometry.bottomY), y: geometry.bottomY },
      { x: laneCenterAtY(geometry, left, geometry.bottomY), y: geometry.bottomY },
    ],
    true,
  );
}

export function Phase1Game() {
  const canvasSize = useSharedValue({ width: 0, height: 0 });

  const input = usePlayerInput();
  const player = useMemo(createPlayerRuntime, []);

  const lane = useSharedValue(1);
  const laneVisual = useSharedValue(1);
  const state = useSharedValue<'RUNNING' | 'JUMPING' | 'SLIDING'>('RUNNING');
  const playerHeight = useSharedValue(96);
  const jumpOffset = useSharedValue(0);
  const animProgress = useSharedValue(0);
  const smoothedFrameMs = useSharedValue(16.7);

  const systemFontFamily = Platform.OS === 'android' ? 'sans-serif' : 'Helvetica';
  const bodyFont = useMemo(
    () => matchFont({ fontFamily: systemFontFamily, fontSize: 14, fontWeight: 'bold' }),
    [systemFontFamily],
  );
  const titleFont = useMemo(
    () => matchFont({ fontFamily: systemFontFamily, fontSize: 20, fontWeight: 'bold' }),
    [systemFontFamily],
  );

  useFrameCallback((frameInfo) => {
    'worklet';

    const rawFrameMs = frameInfo.timeSincePreviousFrame;
    if (rawFrameMs === null) {
      return;
    }

    const frameMs = Math.min(rawFrameMs, MAX_FRAME_MS);
    smoothedFrameMs.value = smoothedFrameMs.value * 0.9 + frameMs * 0.1;

    stepPlayer(player, input, frameMs);

    lane.value = player.lane;
    laneVisual.value = player.laneVisual;
    state.value = player.state;
    playerHeight.value = player.height;
    jumpOffset.value = player.jumpOffset;
    animProgress.value = player.animProgress;
  });

  const panGesture = usePanGesture({
    minDistance: 8,
    shouldCancelWhenOutside: false,
    onBegin: (event) => {
      'worklet';
      beginSwipe(input, event.x, event.y);
    },
    onUpdate: (event) => {
      'worklet';
      updateSwipe(input, event.translationX, event.translationY);
    },
    onFinalize: () => {
      'worklet';
      endSwipe(input);
    },
  });

  const canvasWidth = useDerivedValue(() => canvasSize.value.width);

  const roadPath = useDerivedValue(() => {
    const { width, height: heightValue } = canvasSize.value;
    return buildRoadPath(width, heightValue);
  });

  const lane0Path = useDerivedValue(() => {
    const { width, height: heightValue } = canvasSize.value;
    return buildLanePath(width, heightValue, 0);
  });

  const lane2Path = useDerivedValue(() => {
    const { width, height: heightValue } = canvasSize.value;
    return buildLanePath(width, heightValue, 2);
  });

  const geometry = useDerivedValue(() => {
    const { width, height: heightValue } = canvasSize.value;
    return getRoadGeometry(width, heightValue);
  });

  const skyHeight = useDerivedValue(() => geometry.value.horizonY);
  const horizonLineY = useDerivedValue(() => geometry.value.horizonY);

  const dividerTop0 = useDerivedValue(() => {
    const value = geometry.value;
    return {
      x: laneCenterAtY(value, 0.5, value.horizonY),
      y: value.horizonY,
    };
  });

  const dividerBottom0 = useDerivedValue(() => {
    const value = geometry.value;
    return {
      x: laneCenterAtY(value, 0.5, value.bottomY),
      y: value.bottomY,
    };
  });

  const dividerTop1 = useDerivedValue(() => {
    const value = geometry.value;
    return {
      x: laneCenterAtY(value, 1.5, value.horizonY),
      y: value.horizonY,
    };
  });

  const dividerBottom1 = useDerivedValue(() => {
    const value = geometry.value;
    return {
      x: laneCenterAtY(value, 1.5, value.bottomY),
      y: value.bottomY,
    };
  });

  const playerX = useDerivedValue(() => {
    const value = geometry.value;
    return laneCenterAtY(value, laneVisual.value, value.playerBaseY);
  });

  const playerBaseY = useDerivedValue(() => {
    return geometry.value.playerBaseY - jumpOffset.value * geometry.value.playerScale;
  });

  const playerTopY = useDerivedValue(() => playerBaseY.value - playerHeight.value);

  const headRadius = useDerivedValue(() => (state.value === 'SLIDING' ? 13 : 16));
  const headCenterY = useDerivedValue(() => playerTopY.value + headRadius.value);
  const eyeY = useDerivedValue(() => playerTopY.value + headRadius.value * 0.9);
  const eyeLeftX = useDerivedValue(() => playerX.value - 6);
  const eyeRightX = useDerivedValue(() => playerX.value + 6);

  const bodyWidth = useDerivedValue(() =>
    state.value === 'SLIDING' ? PLAYER_WIDTH + 14 : PLAYER_WIDTH,
  );
  const bodyX = useDerivedValue(() => playerX.value - bodyWidth.value / 2);
  const bodyY = useDerivedValue(() => playerTopY.value + headRadius.value * 1.05);
  const bodyHeight = useDerivedValue(() => {
    const legSpace = state.value === 'SLIDING' ? 0 : 15;
    return Math.max(10, playerBaseY.value - bodyY.value - legSpace);
  });

  const beltX = useDerivedValue(() => bodyX.value + 8);
  const beltY = useDerivedValue(() => bodyY.value + bodyHeight.value * 0.42);
  const beltWidth = useDerivedValue(() => bodyWidth.value - 16);

  const runSwing = useDerivedValue(() => {
    if (state.value !== 'RUNNING') {
      return 0;
    }
    return Math.sin(animProgress.value * Math.PI * 2);
  });

  const leftLegX = useDerivedValue(() => playerX.value - 14);
  const rightLegX = useDerivedValue(() => playerX.value + 4);
  const leftLegY = useDerivedValue(() => {
    const swing = state.value === 'RUNNING' ? runSwing.value * 7 : 0;
    return playerBaseY.value - 16 + swing;
  });
  const rightLegY = useDerivedValue(() => {
    const swing = state.value === 'RUNNING' ? runSwing.value * 7 : 0;
    return playerBaseY.value - 16 - swing;
  });
  const legHeight = useDerivedValue(() => (state.value === 'SLIDING' ? 8 : 16));

  const leftArmX = useDerivedValue(() => bodyX.value - 7);
  const rightArmX = useDerivedValue(() => bodyX.value + bodyWidth.value - 2);
  const leftArmY = useDerivedValue(() => bodyY.value + 12 + runSwing.value * 6);
  const rightArmY = useDerivedValue(() => bodyY.value + 12 - runSwing.value * 6);

  const shadowWidth = useDerivedValue(() => {
    if (state.value !== 'JUMPING') {
      return 62;
    }
    return Math.max(38, 62 - jumpOffset.value * 0.18);
  });
  const shadowX = useDerivedValue(() => playerX.value - shadowWidth.value / 2);
  const shadowY = useDerivedValue(() => geometry.value.playerBaseY - 8);
  const shadowOpacity = useDerivedValue(() => {
    if (state.value !== 'JUMPING') {
      return 0.34;
    }
    return Math.max(0.12, 0.34 - jumpOffset.value / 420);
  });

  const debugBoxY = useDerivedValue(() => Math.max(16, canvasSize.value.height - 112));
  const debugLine1Y = useDerivedValue(() => debugBoxY.value + 28);
  const debugLine2Y = useDerivedValue(() => debugBoxY.value + 54);
  const debugText = useDerivedValue(() => {
    const progress = Math.round(animProgress.value * 100);
    return `STATE ${state.value}  |  LANE ${Math.round(lane.value) + 1}/3  |  ANIM ${progress}%`;
  });
  const fpsText = useDerivedValue(() => {
    const frameMs = smoothedFrameMs.value;
    return `FRAME ${frameMs.toFixed(1)} ms  |  ~${Math.round(1000 / frameMs)} FPS`;
  });

  return (
    <GestureDetector gesture={panGesture}>
      <View style={styles.container}>
        <Canvas style={styles.canvas} opaque onSize={canvasSize}>
          <Fill color="#09101D" />

          <Rect x={0} y={0} width={canvasWidth} height={skyHeight} color="#10213A" />
          <Rect x={0} y={horizonLineY} width={canvasWidth} height={4} color="#2A6F97" />

          <Path path={roadPath} color="#17243A" />
          <Path path={lane0Path} color="#1B2C46" />
          <Path path={lane2Path} color="#1B2C46" />

          <Line
            p1={dividerTop0}
            p2={dividerBottom0}
            color="#5BC0EB"
            opacity={0.32}
            strokeWidth={3}
          />
          <Line
            p1={dividerTop1}
            p2={dividerBottom1}
            color="#5BC0EB"
            opacity={0.32}
            strokeWidth={3}
          />

          <SkText x={16} y={34} text="DashQuest - Phase 1" font={titleFont} color="#E0FBF1" />

          <Oval
            x={shadowX}
            y={shadowY}
            width={shadowWidth}
            height={16}
            color="#050A12"
            opacity={shadowOpacity}
          />

          <RoundedRect
            x={leftLegX}
            y={leftLegY}
            width={10}
            height={legHeight}
            r={4}
            color="#2A9D8F"
          />
          <RoundedRect
            x={rightLegX}
            y={rightLegY}
            width={10}
            height={legHeight}
            r={4}
            color="#2A9D8F"
          />

          <RoundedRect
            x={bodyX}
            y={bodyY}
            width={bodyWidth}
            height={bodyHeight}
            r={14}
            color="#F4A261"
          />
          <Rect x={beltX} y={beltY} width={beltWidth} height={7} color="#E76F51" />

          <RoundedRect
            x={leftArmX}
            y={leftArmY}
            width={9}
            height={24}
            r={4}
            color="#F4A261"
          />
          <RoundedRect
            x={rightArmX}
            y={rightArmY}
            width={9}
            height={24}
            r={4}
            color="#F4A261"
          />

          <Circle cx={playerX} cy={headCenterY} r={headRadius} color="#FFD6A5" />
          <Circle cx={eyeLeftX} cy={eyeY} r={2.4} color="#1B1B1B" />
          <Circle cx={eyeRightX} cy={eyeY} r={2.4} color="#1B1B1B" />

          <RoundedRect
            x={16}
            y={debugBoxY}
            width={290}
            height={82}
            r={12}
            color="#050A12"
            opacity={0.78}
          />
          <SkText x={28} y={debugLine1Y} text={debugText} font={bodyFont} color="#8AC926" />
          <SkText x={28} y={debugLine2Y} text={fpsText} font={bodyFont} color="#8AC926" />
        </Canvas>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#09101D',
  },
  canvas: {
    flex: 1,
  },
});
