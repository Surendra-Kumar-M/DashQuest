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
import { scheduleOnRN } from 'react-native-worklets';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';

import { getRoadGeometry, laneCenterAtY } from '../phase1/geometry';
import { beginSwipe, endSwipe, updateSwipe, usePlayerInput } from '../phase1/input';
import type { LaneIndex, PlayerState } from '../phase1/types';
import { MAX_FRAME_MS, PLAYER_WIDTH } from '../phase1/tuning';
import { ObstacleSlot } from '../phase2/ObstacleSlot';
import { DebugPanel } from '../phase2/DebugPanel';
import { countActiveObstacles } from '../phase2/obstacleSimulation';
import { createRuntimeSeed } from '../phase2/random';
import {
  createObstacleRenderBuffers,
  syncObstacleRenderBuffers,
} from '../phase2/renderBuffers';
import { DEFAULT_DEBUG_SEED, MAX_ACTIVE_OBSTACLES } from '../phase2/tuning';
import { spawnObstacle } from '../phase2/spawnSystem';
import { obstacleTypeFromIndex } from '../phase2/types';
import { spawnCoin } from './coinSystem';

import { CoinSlot } from './CoinSlot';
import { GameOverOverlay } from './GameOverOverlay';
import { createCoinRenderBuffers, syncCoinRenderBuffers } from './coinRenderBuffers';
import {
  createPhase3Runtime,
  getTotalScore,
  resetPhase3Runtime,
  stepPhase3,
} from './phase3Simulation';
import type { Phase3Runtime } from './types';
import { DEFAULT_STATS, loadPersistedStats, savePersistedStats } from './storage';
import { MAX_ACTIVE_COINS } from './tuning';
import type { GamePhase, PersistedStats } from './types';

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
  collisionType: SharedValue<number>;
  score: SharedValue<number>;
  coins: SharedValue<number>;
  distance: SharedValue<number>;
}

function publishGameState(runtime: Phase3Runtime, view: GameViewState): void {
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
  view.collisionType.value = runtime.collisionType;

  view.score.value = getTotalScore(runtime);
  view.coins.value = runtime.score.coinsCollected;
  view.distance.value = runtime.score.distanceTraveled;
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

export function Phase3Game() {
  const initialSeed = useMemo(
    () => (__DEV__ ? DEFAULT_DEBUG_SEED : createRuntimeSeed()),
    [],
  );
  const initialSessionId = useMemo(() => Date.now(), []);
  const runtime = useMemo(
    () => createPhase3Runtime(initialSeed, initialSessionId),
    [initialSeed, initialSessionId],
  );

  const canvasSize = useSharedValue({ width: 0, height: 0 });
  const input = usePlayerInput();

  const obstacleBuffers = useSharedValue(createObstacleRenderBuffers());
  const coinBuffers = useSharedValue(createCoinRenderBuffers());
  const obstacleRenderVersion = useSharedValue(0);
  const coinRenderVersion = useSharedValue(0);

  const phase = useSharedValue<GamePhase>('READY');
  const lane = useSharedValue(1);
  const laneVisual = useSharedValue(1);
  const playerState = useSharedValue<PlayerState>('RUNNING');
  const playerHeight = useSharedValue(96);
  const jumpOffset = useSharedValue(0);
  const animProgress = useSharedValue(0);
  const traveled = useSharedValue(0);
  const speed = useSharedValue(520);
  const obstacleCount = useSharedValue(0);
  const collisionType = useSharedValue(-1);
  const score = useSharedValue(0);
  const coins = useSharedValue(0);
  const distance = useSharedValue(0);
  const smoothedFrameMs = useSharedValue(16.7);
  const lastHudReportMs = useSharedValue(0);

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
      collisionType,
      score,
      coins,
      distance,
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
      collisionType,
      score,
      coins,
      distance,
    ],
  );

  // Debug intent buffers.
  const debugType = useSharedValue(0);
  const debugLane = useSharedValue(1);
  const debugDistance = useSharedValue(900);
  const autoSpawn = useSharedValue(1);
  const fixedSeedMode = useSharedValue(1);
  const debugSeed = useSharedValue(initialSeed);
  const nextSeed = useSharedValue(initialSeed);
  const spawnRequested = useSharedValue(false);
  const resetRequested = useSharedValue(false);
  const forceGameOverRequested = useSharedValue(false);
  const spawnCoinRequested = useSharedValue(false);
  const spawnRoadBlockRequested = useSharedValue(false);
  const nextSessionId = useSharedValue(initialSessionId);

  const [hudScore, setHudScore] = useState(0);
  const [hudCoins, setHudCoins] = useState(0);
  const [hudDistance, setHudDistance] = useState(0);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [overlayScore, setOverlayScore] = useState(0);
  const [overlayBest, setOverlayBest] = useState(0);
  const [overlayDistance, setOverlayDistance] = useState(0);
  const [overlayCoins, setOverlayCoins] = useState(0);
  const [overlayNewBest, setOverlayNewBest] = useState(false);
  const [stats, setStats] = useState<PersistedStats>(DEFAULT_STATS);
  const [homeScreen, setHomeScreen] = useState(false);
  const [debugPhase, setDebugPhase] = useState<GamePhase>('READY');

  const statsRef = useRef<PersistedStats>(DEFAULT_STATS);
  const hudLastUpdateRef = useRef(0);
  const hudLastValuesRef = useRef({ score: -1, coins: -1, distance: -1 });
  const sessionIdRef = useRef(initialSessionId);
  const lastPersistedSessionRef = useRef(-1);
  const gameOverHandledRef = useRef(-1);

  useEffect(() => {
    let mounted = true;
    loadPersistedStats().then((loaded) => {
      if (!mounted) return;
      statsRef.current = loaded;
      setStats(loaded);
      setOverlayBest(loaded.bestScore);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        // Prevent a giant dt spike when returning from background.
        smoothedFrameMs.value = 16.7;
      }
    });
    return () => sub.remove();
  }, [smoothedFrameMs]);

  const persistRun = useCallback((finalScore: number, runCoins: number, sessionId: number) => {
    if (lastPersistedSessionRef.current === sessionId) {
      return;
    }
    lastPersistedSessionRef.current = sessionId;

    const prev = statsRef.current;
    const next: PersistedStats = {
      bestScore: Math.max(prev.bestScore, finalScore),
      totalLifetimeCoins: prev.totalLifetimeCoins + runCoins,
      totalGamesPlayed: prev.totalGamesPlayed + 1,
    };
    statsRef.current = next;
    setStats(next);
    setOverlayScore(finalScore);
    setOverlayBest(next.bestScore);
    setOverlayCoins(runCoins);
    setOverlayNewBest(finalScore > prev.bestScore && finalScore > 0);
    setOverlayVisible(true);
    void savePersistedStats(next);
  }, []);

  const onGameOver = useCallback(
    (finalScore: number, runCoins: number, runDistance: number, sessionId: number) => {
      if (gameOverHandledRef.current === sessionId) {
        return;
      }
      gameOverHandledRef.current = sessionId;
      setDebugPhase('GAME_OVER');
      setOverlayDistance(Math.floor(runDistance));
      persistRun(finalScore, runCoins, sessionId);
    },
    [persistRun],
  );

  const updateHud = useCallback(
    (nextScore: number, nextCoins: number, nextDistance: number, phaseValue: GamePhase) => {
      const dist = Math.floor(nextDistance);
      const prev = hudLastValuesRef.current;
      const now = Date.now();

      if (now - hudLastUpdateRef.current < 100) {
        return;
      }

      if (prev.score === nextScore && prev.coins === nextCoins && prev.distance === dist) {
        hudLastUpdateRef.current = now;
        setDebugPhase((p) => (p === phaseValue ? p : phaseValue));
        return;
      }

      hudLastUpdateRef.current = now;
      hudLastValuesRef.current = { score: nextScore, coins: nextCoins, distance: dist };
      setHudScore(nextScore);
      setHudCoins(nextCoins);
      setHudDistance(dist);
      setDebugPhase((p) => (p === phaseValue ? p : phaseValue));
    },
    [],
  );

  const clearInput = useCallback(() => {
    input.active.value = false;
    input.startX.value = 0;
    input.startY.value = 0;
    input.triggered.value = false;
    input.left.value = 0;
    input.right.value = 0;
    input.jump.value = 0;
    input.slide.value = 0;
  }, [input]);

  const applyRunUiReset = useCallback((newSessionId: number) => {
    sessionIdRef.current = newSessionId;
    gameOverHandledRef.current = -1;
    setOverlayVisible(false);
    setOverlayNewBest(false);
    setHudScore(0);
    setHudCoins(0);
    setHudDistance(0);
    setDebugPhase('RUNNING');
    hudLastUpdateRef.current = 0;
    hudLastValuesRef.current = { score: -1, coins: -1, distance: -1 };
    setHomeScreen(false);
  }, []);

  const requestStartNewRun = useCallback(() => {
    const useFixed = fixedSeedMode.value > 0;
    const seed = useFixed ? nextSeed.value : createRuntimeSeed();
    if (!useFixed) {
      nextSeed.value = seed;
      debugSeed.value = seed;
    }
    const newSessionId = Date.now() + Math.floor(Math.random() * 1000);
    nextSeed.value = seed;
    nextSessionId.value = newSessionId;
    sessionIdRef.current = newSessionId;
    clearInput();
    smoothedFrameMs.value = 16.7;
    resetRequested.value = true;
    // Apply UI immediately for responsiveness; worklet will reset runtime.
    applyRunUiReset(newSessionId);
  }, [applyRunUiReset, clearInput, debugSeed, fixedSeedMode, nextSeed, nextSessionId, resetRequested, smoothedFrameMs]);

  const goHome = useCallback(() => {
    setOverlayVisible(false);
    setHomeScreen(true);
    setDebugPhase('READY');
  }, []);

  const startFromHome = useCallback(() => {
    setHomeScreen(false);
    requestStartNewRun();
  }, [requestStartNewRun]);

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
      const sid = nextSessionId.value || runtime.sessionId + 1;
      resetPhase3Runtime(runtime, nextSeed.value, sid);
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
      syncObstacleRenderBuffers(runtime.spawn, obstacleBuffers.value);
      syncCoinRenderBuffers(runtime.coins, coinBuffers.value);
      notifyChange(obstacleBuffers);
      notifyChange(coinBuffers);
      obstacleRenderVersion.value += 1;
      coinRenderVersion.value += 1;
      return;
    }

    if (spawnRequested.value) {
      if (runtime.phase === 'RUNNING') {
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

    if (spawnCoinRequested.value) {
      if (runtime.phase === 'RUNNING') {
        const laneIndex = Math.max(0, Math.min(2, Math.round(runtime.player.laneVisual))) as LaneIndex;
        let hasPending = false;
        for (let i = 0; i < runtime.coins.coins.length; i += 1) {
          const coin = runtime.coins.coins[i];
          if (!coin.active || coin.collected) {
            continue;
          }
          if (coin.lane === laneIndex && coin.distance > -20 && coin.distance < 220) {
            hasPending = true;
            break;
          }
        }
        if (!hasPending) {
          spawnCoin(runtime.coins, laneIndex, 140);
        }
      }
      spawnCoinRequested.value = false;
    }

    if (spawnRoadBlockRequested.value) {
      if (runtime.phase === 'RUNNING') {
        const laneIndex = Math.max(0, Math.min(2, Math.round(runtime.player.laneVisual))) as LaneIndex;
        let hasPending = false;
        for (let i = 0; i < runtime.spawn.obstacles.length; i += 1) {
          const obs = runtime.spawn.obstacles[i];
          if (!obs.active || obs.resolved || obs.type !== 'ROAD_BLOCK') {
            continue;
          }
          if (obs.lane === laneIndex && obs.distance > -20 && obs.distance < 220) {
            hasPending = true;
            break;
          }
        }
        if (!hasPending) {
          spawnObstacle(runtime.spawn, 'ROAD_BLOCK', laneIndex, 110);
        }
      }
      spawnRoadBlockRequested.value = false;
    }

    if (forceGameOverRequested.value) {
      if (runtime.phase === 'RUNNING' || runtime.phase === 'COLLIDED') {
        runtime.phase = 'GAME_OVER';
        runtime.collidedElapsedMs = 0;
        // Ensure overlay path executes through the same transition handler.
        const currentScore = getTotalScore(runtime);
        publishGameState(runtime, view);
        syncObstacleRenderBuffers(runtime.spawn, obstacleBuffers.value);
        syncCoinRenderBuffers(runtime.coins, coinBuffers.value);
        notifyChange(obstacleBuffers);
        notifyChange(coinBuffers);
        obstacleRenderVersion.value += 1;
        coinRenderVersion.value += 1;
        scheduleOnRN(
          updateHud,
          currentScore,
          runtime.score.coinsCollected,
          runtime.score.distanceTraveled,
          runtime.phase,
        );
        scheduleOnRN(
          onGameOver,
          currentScore,
          runtime.score.coinsCollected,
          runtime.score.distanceTraveled,
          runtime.sessionId,
        );
      }
      forceGameOverRequested.value = false;
      return;
    }

    if (runtime.phase === 'READY') {
      // Auto-start from READY once frame loop is alive (first playable session).
      runtime.phase = 'RUNNING';
    }

    const transitionedToGameOver = stepPhase3(runtime, input, frameMs, autoSpawn.value > 0);

    publishGameState(runtime, view);
    syncObstacleRenderBuffers(runtime.spawn, obstacleBuffers.value);
    syncCoinRenderBuffers(runtime.coins, coinBuffers.value);
    notifyChange(obstacleBuffers);
    notifyChange(coinBuffers);
    obstacleRenderVersion.value += 1;
    coinRenderVersion.value += 1;

    const currentScore = getTotalScore(runtime);
    const now = frameInfo.timestamp;
    if (now - lastHudReportMs.value >= 100 || transitionedToGameOver) {
      lastHudReportMs.value = now;
      scheduleOnRN(
        updateHud,
        currentScore,
        runtime.score.coinsCollected,
        runtime.score.distanceTraveled,
        runtime.phase,
      );
    }

    if (transitionedToGameOver) {
      scheduleOnRN(
        onGameOver,
        currentScore,
        runtime.score.coinsCollected,
        runtime.score.distanceTraveled,
        runtime.sessionId,
      );
    }
  });

  const panGesture = usePanGesture({
    minDistance: 8,
    shouldCancelWhenOutside: false,
    onBegin: (event) => {
      'worklet';
      if (phase.value === 'GAME_OVER' || phase.value === 'READY') {
        return;
      }
      beginSwipe(input, event.x, event.y);
    },
    onUpdate: (event) => {
      'worklet';
      if (phase.value === 'GAME_OVER' || phase.value === 'READY') {
        return;
      }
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
    return { x: laneCenterAtY(value, 0.5, value.horizonY), y: value.horizonY };
  });
  const dividerBottom0 = useDerivedValue(() => {
    const value = geometry.value;
    return { x: laneCenterAtY(value, 0.5, value.bottomY), y: value.bottomY };
  });
  const dividerTop1 = useDerivedValue(() => {
    const value = geometry.value;
    return { x: laneCenterAtY(value, 1.5, value.horizonY), y: value.horizonY };
  });
  const dividerBottom1 = useDerivedValue(() => {
    const value = geometry.value;
    return { x: laneCenterAtY(value, 1.5, value.bottomY), y: value.bottomY };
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

  const collisionOpacity = useDerivedValue(() =>
    phase.value === 'COLLIDED' ? 1 : 0,
  );
  const collisionText = useDerivedValue(() => {
    if (collisionType.value === 0) return 'COLLISION - ROAD BLOCK';
    if (collisionType.value === 1) return 'COLLISION - LOW BARRIER';
    if (collisionType.value === 2) return 'COLLISION - OVERHEAD BARRIER';
    return 'COLLISION';
  });
  const collisionBannerY = useDerivedValue(() => geometry.value.playerBaseY - 230);
  const collisionBannerX = useDerivedValue(() => canvasWidth.value / 2 - 160);
  const collisionTextX = useDerivedValue(() => canvasWidth.value / 2 - 142);
  const collisionTextY = useDerivedValue(() => collisionBannerY.value + 38);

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
      `OBS ${Math.round(obstacleCount.value)}  |  COINS ${Math.round(coins.value)}  |  SC ${Math.round(score.value)}`,
  );
  const fpsText = useDerivedValue(() => {
    const frameMs = smoothedFrameMs.value;
    return `FRAME ${frameMs.toFixed(1)} ms  |  ~${Math.round(1000 / frameMs)} FPS`;
  });

  const obstacleSlots = useMemo(
    () =>
      Array.from({ length: MAX_ACTIVE_OBSTACLES }, (_, index) => (
        <ObstacleSlot
          key={`obs-${index}`}
          index={index}
          buffers={obstacleBuffers}
          version={obstacleRenderVersion}
          geometry={geometry}
        />
      )),
    [obstacleBuffers, obstacleRenderVersion, geometry],
  );

  const coinSlots = useMemo(
    () =>
      Array.from({ length: MAX_ACTIVE_COINS }, (_, index) => (
        <CoinSlot
          key={`coin-${index}`}
          index={index}
          buffers={coinBuffers}
          version={coinRenderVersion}
          geometry={geometry}
        />
      )),
    [coinBuffers, coinRenderVersion, geometry],
  );

  if (homeScreen) {
    return (
      <View style={styles.homeContainer}>
        <Text style={styles.homeTitle}>DASHQUEST</Text>
        <Text style={styles.homeSubtitle}>ENDLESS RUNNER</Text>

        <View style={styles.homeStatsCard}>
          <View style={styles.homeStat} testID="home-best" accessibilityLabel={`best-score:${stats.bestScore}`}>
            <Text style={styles.homeStatLabel}>BEST SCORE</Text>
            <Text style={styles.homeStatValue}>{stats.bestScore.toLocaleString()}</Text>
          </View>
          <View
            style={styles.homeStat}
            testID="home-lifetime-coins"
            accessibilityLabel={`lifetime-coins:${stats.totalLifetimeCoins}`}
          >
            <Text style={styles.homeStatLabel}>LIFETIME COINS</Text>
            <Text style={styles.homeStatValueGold}>● {stats.totalLifetimeCoins}</Text>
          </View>
          <View
            style={styles.homeStat}
            testID="home-games-played"
            accessibilityLabel={`games-played:${stats.totalGamesPlayed}`}
          >
            <Text style={styles.homeStatLabel}>GAMES PLAYED</Text>
            <Text style={styles.homeStatValue}>{stats.totalGamesPlayed}</Text>
          </View>
        </View>

        <View style={styles.homePlayButton}>
          <Text
            style={styles.homePlayText}
            onPress={startFromHome}
            testID="home-play"
            accessibilityLabel="home-play"
          >
            PLAY
          </Text>
        </View>
      </View>
    );
  }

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

            <Line p1={dividerTop0} p2={dividerBottom0} color="#5BC0EB" opacity={0.32} strokeWidth={3} />
            <Line p1={dividerTop1} p2={dividerBottom1} color="#5BC0EB" opacity={0.32} strokeWidth={3} />

            <SkText x={16} y={34} text="DashQuest" font={titleFont} color="#E0FBF1" />

            {obstacleSlots}
            {coinSlots}

            <Oval
              x={shadowX}
              y={shadowY}
              width={shadowWidth}
              height={16}
              color="#050A12"
              opacity={shadowOpacity}
            />

            <RoundedRect x={leftLegX} y={leftLegY} width={10} height={legHeight} r={4} color="#2A9D8F" />
            <RoundedRect x={rightLegX} y={rightLegY} width={10} height={legHeight} r={4} color="#2A9D8F" />
            <RoundedRect x={bodyX} y={bodyY} width={bodyWidth} height={bodyHeight} r={14} color="#F4A261" />
            <Rect x={beltX} y={beltY} width={beltWidth} height={7} color="#E76F51" />
            <RoundedRect x={leftArmX} y={leftArmY} width={9} height={24} r={4} color="#F4A261" />
            <RoundedRect x={rightArmX} y={rightArmY} width={9} height={24} r={4} color="#F4A261" />
            <Circle cx={playerX} cy={headCenterY} r={headRadius} color="#FFD6A5" />
            <Circle cx={eyeLeftX} cy={eyeY} r={2.4} color="#1B1B1B" />
            <Circle cx={eyeRightX} cy={eyeY} r={2.4} color="#1B1B1B" />

            <Group opacity={collisionOpacity}>
              <Rect x={0} y={0} width={canvasWidth} height={canvasHeight} color="#7F1D1D" opacity={0.28} />
              <RoundedRect x={collisionBannerX} y={collisionBannerY} width={320} height={58} r={14} color="#B91C1C" />
              <SkText x={collisionTextX} y={collisionTextY} text={collisionText} font={alertFont} color="#FFF1F1" />
            </Group>

            {__DEV__ && (
              <>
                <RoundedRect x={16} y={debugBoxY} width={340} height={100} r={12} color="#050A12" opacity={0.78} />
                <SkText x={28} y={debugLine1Y} text={debugText} font={bodyFont} color="#8AC926" />
                <SkText x={28} y={debugLine2Y} text={debugText2} font={bodyFont} color="#8AC926" />
                <SkText x={28} y={debugLine3Y} text={fpsText} font={bodyFont} color="#8AC926" />
              </>
            )}
          </Canvas>
        </View>
      </GestureDetector>

      <View style={styles.hud} pointerEvents="none">
        <View
          style={styles.hudScorePill}
          testID="hud-score"
          accessibilityLabel={`score:${hudScore}`}
        >
          <Text style={styles.hudScoreLabel}>SCORE</Text>
          <Text style={styles.hudScoreValue}>{hudScore.toLocaleString()}</Text>
        </View>
        <View style={styles.hudRight}>
          <View
            style={styles.hudPill}
            testID="hud-coins"
            accessibilityLabel={`coins:${hudCoins}`}
          >
            <Text style={styles.hudCoinText}>● {hudCoins}</Text>
          </View>
          <View
            style={styles.hudPill}
            testID="hud-distance"
            accessibilityLabel={`distance:${hudDistance}`}
          >
            <Text style={styles.hudDistText}>{hudDistance}m</Text>
          </View>
        </View>
      </View>

      {__DEV__ && (
        <View style={styles.hudPhaseProbe} pointerEvents="box-none">
          <Text
            style={styles.hudPhaseProbeText}
            testID="hud-phase"
            accessible={true}
            accessibilityLabel={`phase:${debugPhase}`}
          >
            {debugPhase}
          </Text>
        </View>
      )}

      <GameOverOverlay
        visible={overlayVisible}
        score={overlayScore}
        bestScore={overlayBest}
        distance={overlayDistance}
        coins={overlayCoins}
        isNewBest={overlayNewBest}
        onPlayAgain={requestStartNewRun}
        onHome={goHome}
      />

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
          forceGameOverRequested={forceGameOverRequested}
          spawnCoinRequested={spawnCoinRequested}
          spawnRoadBlockRequested={spawnRoadBlockRequested}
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
  hud: {
    position: 'absolute',
    top: 44,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  hudScorePill: {
    backgroundColor: 'rgba(5, 10, 18, 0.6)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(138, 201, 38, 0.35)',
  },
  hudScoreLabel: {
    color: '#8AC926',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  hudScoreValue: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
  },
  hudRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  hudPill: {
    backgroundColor: 'rgba(5, 10, 18, 0.6)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  hudCoinText: {
    color: '#FFD700',
    fontSize: 14,
    fontWeight: '800',
  },
  hudDistText: {
    color: '#A8DADC',
    fontSize: 13,
    fontWeight: '700',
  },
  hudPhaseProbe: {
    position: 'absolute',
    top: 116,
    left: 16,
    backgroundColor: 'rgba(5,10,18,0.55)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  hudPhaseProbeText: {
    color: '#8AC926',
    fontSize: 9,
    fontWeight: '700',
  },
  homeContainer: {
    flex: 1,
    backgroundColor: '#09101D',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  homeTitle: {
    color: '#FFD700',
    fontSize: 44,
    fontWeight: '900',
    letterSpacing: 3,
  },
  homeSubtitle: {
    color: '#8AA0B8',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 4,
    marginTop: 4,
    marginBottom: 36,
  },
  homeStatsCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#0F1A2E',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.2)',
    gap: 16,
    marginBottom: 36,
  },
  homeStat: {
    alignItems: 'center',
  },
  homeStatLabel: {
    color: '#8AA0B8',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.8,
  },
  homeStatValue: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
    marginTop: 2,
  },
  homeStatValueGold: {
    color: '#FFD700',
    fontSize: 24,
    fontWeight: '900',
    marginTop: 2,
  },
  homePlayButton: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFD700',
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  homePlayText: {
    color: '#0B1628',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 3,
  },
});
