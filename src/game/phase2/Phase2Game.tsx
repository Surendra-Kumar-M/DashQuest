import {
  Canvas,
  Circle,
  Fill,
  Group,
  Line,
  Oval,
  Path,
  Rect,
  RoundedRect,
  Skia,
  Text as SkText,
  matchFont,
  notifyChange,
  type SkPath,
} from '@shopify/react-native-skia';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import {
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { getRoadGeometry, laneCenterAtY } from '../phase1/geometry';
import { beginSwipe, endSwipe, updateSwipe, usePlayerInput } from '../phase1/input';
import type { LaneIndex, PlayerState } from '../phase1/types';
import { MAX_FRAME_MS, PLAYER_WIDTH } from '../phase1/tuning';

import { DebugPanel } from './DebugPanel';
import {
  createGameRuntime,
  resetGame,
  stepGame,
  type GameRuntime,
} from './gameSimulation';
import { countActiveObstacles } from './obstacleSimulation';
import { ObstacleSlot } from './ObstacleSlot';
import { createRuntimeSeed } from './random';
import {
  createObstacleRenderBuffers,
  syncObstacleRenderBuffers,
} from './renderBuffers';
import {
  DEFAULT_DEBUG_SEED,
  MAX_ACTIVE_OBSTACLES,
} from './tuning';
import { spawnObstacle } from './spawnSystem';
import {
  obstacleTypeFromIndex,
  type GamePhase,
} from './types';

interface GameViewState {
  phase: SharedValue<GamePhase>;
  lane: SharedValue<number>;
  laneVisual: SharedValue<number>;
  playerState: SharedValue<PlayerState>;
  playerHeight: SharedValue<number>;
  jumpOffset: SharedValue<number>;
  animProgress: SharedValue<number>;
  traveled: SharedValue<number>;
  speed: SharedValue<number>;
  obstacleCount: SharedValue<number>;
  collisionObstacleId: SharedValue<number>;
  collisionType: SharedValue<number>;
}

function publishGameState(runtime: GameRuntime, view: GameViewState): void {
  'worklet';

  const player = runtime.player;
  view.lane.value = player.lane;
  view.laneVisual.value = player.laneVisual;
  view.playerState.value = player.state;
  view.playerHeight.value = player.height;
  view.jumpOffset.value = player.jumpOffset;
  view.animProgress.value = player.animProgress;

  view.phase.value = runtime.phase;
  view.traveled.value = runtime.spawn.traveled;
  view.speed.value = runtime.speed;
  view.obstacleCount.value = countActiveObstacles(runtime.spawn.obstacles);
  view.collisionObstacleId.value = runtime.collisionObstacleId;
  view.collisionType.value = runtime.collisionType;
}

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

export function Phase2Game() {
  const initialSeed = useMemo(
    () => (__DEV__ ? DEFAULT_DEBUG_SEED : createRuntimeSeed()),
    [],
  );
  const runtime = useMemo(() => createGameRuntime(initialSeed), [initialSeed]);
  const canvasSize = useSharedValue({ width: 0, height: 0 });

  const input = usePlayerInput();
  const buffers = useSharedValue(createObstacleRenderBuffers());
  const renderVersion = useSharedValue(0);

  const phase = useSharedValue<GamePhase>('RUNNING');
  const lane = useSharedValue(1);
  const laneVisual = useSharedValue(1);
  const playerState = useSharedValue<PlayerState>('RUNNING');
  const playerHeight = useSharedValue(96);
  const jumpOffset = useSharedValue(0);
  const animProgress = useSharedValue(0);
  const traveled = useSharedValue(0);
  const speed = useSharedValue(520);
  const obstacleCount = useSharedValue(0);
  const collisionObstacleId = useSharedValue(-1);
  const collisionType = useSharedValue(-1);
  const smoothedFrameMs = useSharedValue(16.7);

  const view = useMemo<GameViewState>(
    () => ({
      phase,
      lane,
      laneVisual,
      playerState,
      playerHeight,
      jumpOffset,
      animProgress,
      traveled,
      speed,
      obstacleCount,
      collisionObstacleId,
      collisionType,
    }),
    [
      phase,
      lane,
      laneVisual,
      playerState,
      playerHeight,
      jumpOffset,
      animProgress,
      traveled,
      speed,
      obstacleCount,
      collisionObstacleId,
      collisionType,
    ],
  );

  // Debug intent buffers. JS writes them; the frame worklet consumes them.
  const debugType = useSharedValue(0);
  const debugLane = useSharedValue(1);
  const debugDistance = useSharedValue(900);
  const autoSpawn = useSharedValue(1);
  const fixedSeedMode = useSharedValue(1);
  const debugSeed = useSharedValue(initialSeed);
  const nextSeed = useSharedValue(initialSeed);
  const spawnRequested = useSharedValue(false);
  const resetRequested = useSharedValue(false);

  const systemFontFamily = Platform.OS === 'android' ? 'sans-serif' : 'Helvetica';
  const bodyFont = useMemo(
    () => matchFont({ fontFamily: systemFontFamily, fontSize: 14, fontWeight: 'bold' }),
    [systemFontFamily],
  );
  const titleFont = useMemo(
    () => matchFont({ fontFamily: systemFontFamily, fontSize: 20, fontWeight: 'bold' }),
    [systemFontFamily],
  );
  const alertFont = useMemo(
    () => matchFont({ fontFamily: systemFontFamily, fontSize: 24, fontWeight: 'bold' }),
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

    if (resetRequested.value) {
      resetGame(runtime, nextSeed.value);
      input.active.value = false;
      input.startX.value = 0;
      input.startY.value = 0;
      input.triggered.value = false;
      input.left.value = 0;
      input.right.value = 0;
      input.jump.value = 0;
      input.slide.value = 0;
      spawnRequested.value = false;
      resetRequested.value = false;
      publishGameState(runtime, view);
      syncObstacleRenderBuffers(runtime.spawn, buffers.value);
      notifyChange(buffers);
      renderVersion.value += 1;
      return;
    }

    if (spawnRequested.value) {
      if (runtime.phase !== 'COLLIDED') {
        const selectedLane = Math.max(
          0,
          Math.min(2, Math.round(debugLane.value)),
        ) as LaneIndex;
        spawnObstacle(
          runtime.spawn,
          obstacleTypeFromIndex(debugType.value),
          selectedLane,
          debugDistance.value,
        );
      }
      spawnRequested.value = false;
    }

    stepGame(runtime, input, frameMs, autoSpawn.value > 0);
    publishGameState(runtime, view);
    syncObstacleRenderBuffers(runtime.spawn, buffers.value);
    notifyChange(buffers);
    renderVersion.value += 1;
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
  const canvasHeight = useDerivedValue(() => canvasSize.value.height);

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

  const playerBaseY = useDerivedValue(
    () => geometry.value.playerBaseY - jumpOffset.value * geometry.value.playerScale,
  );

  const playerTopY = useDerivedValue(() => playerBaseY.value - playerHeight.value);

  const headRadius = useDerivedValue(() => (playerState.value === 'SLIDING' ? 13 : 16));
  const headCenterY = useDerivedValue(() => playerTopY.value + headRadius.value);
  const eyeY = useDerivedValue(() => playerTopY.value + headRadius.value * 0.9);
  const eyeLeftX = useDerivedValue(() => playerX.value - 6);
  const eyeRightX = useDerivedValue(() => playerX.value + 6);

  const bodyWidth = useDerivedValue(() =>
    playerState.value === 'SLIDING' ? PLAYER_WIDTH + 14 : PLAYER_WIDTH,
  );
  const bodyX = useDerivedValue(() => playerX.value - bodyWidth.value / 2);
  const bodyY = useDerivedValue(() => playerTopY.value + headRadius.value * 1.05);
  const bodyHeight = useDerivedValue(() => {
    const legSpace = playerState.value === 'SLIDING' ? 0 : 15;
    return Math.max(10, playerBaseY.value - bodyY.value - legSpace);
  });

  const beltX = useDerivedValue(() => bodyX.value + 8);
  const beltY = useDerivedValue(() => bodyY.value + bodyHeight.value * 0.42);
  const beltWidth = useDerivedValue(() => bodyWidth.value - 16);

  const runSwing = useDerivedValue(() => {
    if (playerState.value !== 'RUNNING') {
      return 0;
    }
    return Math.sin(animProgress.value * Math.PI * 2);
  });

  const leftLegX = useDerivedValue(() => playerX.value - 14);
  const rightLegX = useDerivedValue(() => playerX.value + 4);
  const leftLegY = useDerivedValue(() => {
    const swing = playerState.value === 'RUNNING' ? runSwing.value * 7 : 0;
    return playerBaseY.value - 16 + swing;
  });
  const rightLegY = useDerivedValue(() => {
    const swing = playerState.value === 'RUNNING' ? runSwing.value * 7 : 0;
    return playerBaseY.value - 16 - swing;
  });
  const legHeight = useDerivedValue(() => (playerState.value === 'SLIDING' ? 8 : 16));

  const leftArmX = useDerivedValue(() => bodyX.value - 7);
  const rightArmX = useDerivedValue(() => bodyX.value + bodyWidth.value - 2);
  const leftArmY = useDerivedValue(() => bodyY.value + 12 + runSwing.value * 6);
  const rightArmY = useDerivedValue(() => bodyY.value + 12 - runSwing.value * 6);

  const shadowWidth = useDerivedValue(() => {
    if (playerState.value !== 'JUMPING') {
      return 62;
    }
    return Math.max(38, 62 - jumpOffset.value * 0.18);
  });
  const shadowX = useDerivedValue(() => playerX.value - shadowWidth.value / 2);
  const shadowY = useDerivedValue(() => geometry.value.playerBaseY - 8);
  const shadowOpacity = useDerivedValue(() => {
    if (playerState.value !== 'JUMPING') {
      return 0.34;
    }
    return Math.max(0.12, 0.34 - jumpOffset.value / 420);
  });

  const debugBoxY = useDerivedValue(() => Math.max(16, canvasSize.value.height - 130));
  const debugLine1Y = useDerivedValue(() => debugBoxY.value + 25);
  const debugLine2Y = useDerivedValue(() => debugBoxY.value + 50);
  const debugLine3Y = useDerivedValue(() => debugBoxY.value + 75);
  const debugText = useDerivedValue(() => {
    const progress = Math.round(animProgress.value * 100);
    return `PH ${phase.value}  |  ${playerState.value}  |  LANE ${Math.round(lane.value) + 1}/3  |  ANIM ${progress}%`;
  });
  const debugText2 = useDerivedValue(
    () =>
      `OBS ${Math.round(obstacleCount.value)}  |  SPD ${Math.round(speed.value)}  |  DIST ${Math.round(traveled.value)}`,
  );
  const fpsText = useDerivedValue(() => {
    const frameMs = smoothedFrameMs.value;
    return `FRAME ${frameMs.toFixed(1)} ms  |  ~${Math.round(1000 / frameMs)} FPS`;
  });

  const collisionOpacity = useDerivedValue(() =>
    phase.value === 'COLLIDED' ? 1 : 0,
  );
  const collisionText = useDerivedValue(() => {
    if (collisionType.value === 0) {
      return 'COLLISION - ROAD BLOCK';
    }
    if (collisionType.value === 1) {
      return 'COLLISION - LOW BARRIER';
    }
    if (collisionType.value === 2) {
      return 'COLLISION - OVERHEAD BARRIER';
    }
    return 'COLLISION';
  });
  const collisionBannerY = useDerivedValue(() => geometry.value.playerBaseY - 230);
  const collisionBannerX = useDerivedValue(() => canvasWidth.value / 2 - 160);
  const collisionTextX = useDerivedValue(() => canvasWidth.value / 2 - 142);
  const collisionTextY = useDerivedValue(() => collisionBannerY.value + 38);

  const obstacleSlots = useMemo(
    () =>
      Array.from({ length: MAX_ACTIVE_OBSTACLES }, (_, index) => (
        <ObstacleSlot
          key={index}
          index={index}
          buffers={buffers}
          version={renderVersion}
          geometry={geometry}
        />
      )),
    [buffers, renderVersion, geometry],
  );

  return (
    <View style={styles.container}>
      <GestureDetector gesture={panGesture}>
        <View style={styles.canvasHost}>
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

            <SkText x={16} y={34} text="DashQuest - Phase 2" font={titleFont} color="#E0FBF1" />

            {obstacleSlots}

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

            <Group opacity={collisionOpacity}>
              <Rect
                x={0}
                y={0}
                width={canvasWidth}
                height={canvasHeight}
                color="#7F1D1D"
                opacity={0.28}
              />
              <RoundedRect
                x={collisionBannerX}
                y={collisionBannerY}
                width={320}
                height={58}
                r={14}
                color="#B91C1C"
              />
              <SkText
                x={collisionTextX}
                y={collisionTextY}
                text={collisionText}
                font={alertFont}
                color="#FFF1F1"
              />
            </Group>

            <RoundedRect
              x={16}
              y={debugBoxY}
              width={330}
              height={100}
              r={12}
              color="#050A12"
              opacity={0.78}
            />
            <SkText x={28} y={debugLine1Y} text={debugText} font={bodyFont} color="#8AC926" />
            <SkText x={28} y={debugLine2Y} text={debugText2} font={bodyFont} color="#8AC926" />
            <SkText x={28} y={debugLine3Y} text={fpsText} font={bodyFont} color="#8AC926" />
          </Canvas>
        </View>
      </GestureDetector>

      {__DEV__ && (
        <DebugPanel
          initialSeed={initialSeed}
          obstacleType={debugType}
          lane={debugLane}
          distance={debugDistance}
          autoSpawn={autoSpawn}
          fixedSeedMode={fixedSeedMode}
          seed={debugSeed}
          nextSeed={nextSeed}
          spawnRequested={spawnRequested}
          resetRequested={resetRequested}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#09101D',
  },
  canvasHost: {
    flex: 1,
  },
  canvas: {
    flex: 1,
  },
});
