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
  type SkPath,
} from '@shopify/react-native-skia';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import {
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  type FrameCallback,
  type FrameInfo,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppState,
  Dimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import {
  audioService,
  playGameEventSoundEffect,
  playGameSoundEffect,
  updateGameAudioPhase,
} from '../../audio/audioService';
import { SoundSettingsCard } from '../../audio/SoundSettingsCard';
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
import { PauseOverlay } from './PauseOverlay';
import { createCoinRenderBuffers, syncCoinRenderBuffers } from './coinRenderBuffers';
import {
  createPhase3Runtime,
  getTotalScore,
  pausePhase3Run,
  resetPhase3Runtime,
  resumePhase3Run,
  stepPhase3,
} from './phase3Simulation';
import type { Phase3Runtime } from './types';
import {
  DEFAULT_STATS,
  loadPersistedStatsDetailed,
  retryReadFailedFields,
  savePersistedStatsDetailed,
  type LoadStatsResult,
  type StatField,
} from './storage';
import { MAX_ACTIVE_COINS } from './tuning';
import type { GamePhase, PersistedStats } from './types';

const MemoPauseOverlay = memo(PauseOverlay);
const MemoGameOverOverlay = memo(GameOverOverlay);
const MemoDebugPanel = memo(DebugPanel);

interface GameViewState {
  phase: SharedValue<GamePhase>;
  lane: SharedValue<number>;
  laneVisual: SharedValue<number>;
  playerState: SharedValue<PlayerState>;
  playerHeight: SharedValue<number>;
  jumpOffset: SharedValue<number>;
  animProgress: SharedValue<number>;
  obstacleCount: SharedValue<number>;
  collisionType: SharedValue<number>;
  score: SharedValue<number>;
  coins: SharedValue<number>;
}

interface HudSnapshot {
  score: number;
  coins: number;
  distance: number;
  phase: GamePhase;
  runGeneration: number;
}

interface HudOverlayHandle {
  applySnapshot: (snapshot: HudSnapshot) => void;
}

interface HudOverlayProps {
  readInitialSnapshot: () => HudSnapshot;
}

const HudOverlay = memo(
  forwardRef<HudOverlayHandle, HudOverlayProps>(function HudOverlay(
    { readInitialSnapshot },
    ref,
  ) {
    const [hud, setHud] = useState<HudSnapshot>(() => readInitialSnapshot());

    useImperativeHandle(
      ref,
      () => ({
        applySnapshot: setHud,
      }),
      [],
    );

    useEffect(() => {
      setHud(readInitialSnapshot());
    }, [readInitialSnapshot]);

    return (
      <>
        <View style={styles.hud} pointerEvents="none">
          <View
            style={styles.hudScorePill}
            testID="hud-score"
            accessibilityLabel={`score:${hud.score}`}
          >
            <Text style={styles.hudScoreLabel}>SCORE</Text>
            <Text style={styles.hudScoreValue}>{hud.score.toLocaleString()}</Text>
          </View>
          <View style={[styles.hudRight, !__DEV__ && styles.hudRightWithPause]}>
            <View
              style={styles.hudPill}
              testID="hud-coins"
              accessibilityLabel={`coins:${hud.coins}`}
            >
              <Text style={styles.hudCoinText}>● {hud.coins}</Text>
            </View>
            <View
              style={styles.hudPill}
              testID="hud-distance"
              accessibilityLabel={`distance:${hud.distance}`}
            >
              <Text style={styles.hudDistText}>{hud.distance}m</Text>
            </View>
          </View>
        </View>

        {__DEV__ && (
          <View style={styles.hudPhaseProbe} pointerEvents="box-none">
            <Text
              style={styles.hudPhaseProbeText}
              testID="hud-phase"
              accessible={true}
              accessibilityLabel={`phase:${hud.phase}`}
            >
              {hud.phase}
            </Text>
            <Text
              style={styles.hudPhaseProbeText}
              testID="hud-run"
              accessible={true}
              accessibilityLabel={`run:${hud.runGeneration}`}
            >
              R{hud.runGeneration}
            </Text>
          </View>
        )}
      </>
    );
  }),
);

interface DevCanvasOverlayProps {
  canvasSize: SharedValue<{ width: number; height: number }>;
  phase: SharedValue<GamePhase>;
  playerState: SharedValue<PlayerState>;
  lane: SharedValue<number>;
  animProgress: SharedValue<number>;
  obstacleCount: SharedValue<number>;
  coins: SharedValue<number>;
  score: SharedValue<number>;
  smoothedFrameMs: SharedValue<number>;
}

const DevCanvasOverlay = memo(function DevCanvasOverlay({
  canvasSize,
  phase,
  playerState,
  lane,
  animProgress,
  obstacleCount,
  coins,
  score,
  smoothedFrameMs,
}: DevCanvasOverlayProps) {
  const systemFontFamily = Platform.OS === 'android' ? 'sans-serif' : 'Helvetica';
  const bodyFont = useMemo(
    () => matchFont({ fontFamily: systemFontFamily, fontSize: 14, fontWeight: 'bold' }),
    [systemFontFamily],
  );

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

  return (
    <>
      <RoundedRect x={16} y={debugBoxY} width={340} height={100} r={12} color="#050A12" opacity={0.78} />
      <SkText x={28} y={debugLine1Y} text={debugText} font={bodyFont} color="#8AC926" />
      <SkText x={28} y={debugLine2Y} text={debugText2} font={bodyFont} color="#8AC926" />
      <SkText x={28} y={debugLine3Y} text={fpsText} font={bodyFont} color="#8AC926" />
    </>
  );
});

function publishGameState(runtime: Phase3Runtime, view: GameViewState): void {
  'worklet';

  const player = runtime.player;
  view.laneVisual.value = player.laneVisual;
  view.playerState.value = player.state;
  view.playerHeight.value = player.height;
  view.jumpOffset.value = player.jumpOffset;
  view.animProgress.value = player.animProgress;

  view.phase.value = runtime.phase;
  view.collisionType.value = runtime.collisionType;

  if (__DEV__) {
    view.lane.value = player.lane;
    view.obstacleCount.value = countActiveObstacles(runtime.spawn.obstacles);
    view.score.value = getTotalScore(runtime);
    view.coins.value = runtime.score.coinsCollected;
  }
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

  const initialWindow = useMemo(() => Dimensions.get('window'), []);
  const canvasSize = useSharedValue({
    width: initialWindow.width,
    height: initialWindow.height,
  });
  const lastCanvasSizeRef = useRef({
    width: initialWindow.width,
    height: initialWindow.height,
  });
  const handleCanvasLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      if (width <= 0 || height <= 0) {
        return;
      }
      const prev = lastCanvasSizeRef.current;
      if (prev.width === width && prev.height === height) {
        return;
      }
      lastCanvasSizeRef.current = { width, height };
      canvasSize.value = { width, height };
    },
    [canvasSize],
  );
  const input = usePlayerInput();

  const obstacleBuffers = useSharedValue(createObstacleRenderBuffers());
  const coinBuffers = useSharedValue(createCoinRenderBuffers());
  const obstacleRenderVersion = useSharedValue(0);
  const coinRenderVersion = useSharedValue(0);
  const hadActiveObstacles = useSharedValue(false);
  const hadActiveCoins = useSharedValue(false);

  const phase = useSharedValue<GamePhase>('READY');
  const lane = useSharedValue(1);
  const laneVisual = useSharedValue(1);
  const playerState = useSharedValue<PlayerState>('RUNNING');
  const playerHeight = useSharedValue(96);
  const jumpOffset = useSharedValue(0);
  const animProgress = useSharedValue(0);
  const obstacleCount = useSharedValue(0);
  const collisionType = useSharedValue(-1);
  const score = useSharedValue(0);
  const coins = useSharedValue(0);
  const smoothedFrameMs = useSharedValue(16.7);
  const lastHudReportMs = useSharedValue(0);
  const isHome = useSharedValue(false);

  const view = useMemo<GameViewState>(
    () => ({
      phase,
      lane,
      laneVisual,
      playerState,
      playerHeight,
      jumpOffset,
      animProgress,
      obstacleCount,
      collisionType,
      score,
      coins,
    }),
    [
      phase,
      lane,
      laneVisual,
      playerState,
      playerHeight,
      jumpOffset,
      animProgress,
      obstacleCount,
      collisionType,
      score,
      coins,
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
  const pauseRequested = useSharedValue(false);
  const resumeRequested = useSharedValue(false);
  const nextSessionId = useSharedValue(initialSessionId);

  const [pauseVisible, setPauseVisible] = useState(false);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [overlayScore, setOverlayScore] = useState(0);
  const [overlayBest, setOverlayBest] = useState(0);
  const [overlayDistance, setOverlayDistance] = useState(0);
  const [overlayCoins, setOverlayCoins] = useState(0);
  const [overlayNewBest, setOverlayNewBest] = useState(false);
  const [stats, setStats] = useState<PersistedStats>(DEFAULT_STATS);
  const [homeScreen, setHomeScreen] = useState(false);

  const frameCallbackRef = useRef<FrameCallback | null>(null);
  const isHomeRef = useRef(false);

  const hudRef = useRef<HudOverlayHandle | null>(null);
  const latestHudSnapshotRef = useRef<HudSnapshot>({
    score: 0,
    coins: 0,
    distance: 0,
    phase: 'READY',
    runGeneration: 1,
  });
  const readLatestHudSnapshot = useCallback(() => latestHudSnapshotRef.current, []);
  const pushHudSnapshot = useCallback((snapshot: HudSnapshot) => {
    latestHudSnapshotRef.current = snapshot;
    hudRef.current?.applySnapshot(snapshot);
  }, []);

  const statsRef = useRef<PersistedStats>(DEFAULT_STATS);
  const mountedRef = useRef(true);
  const loadPromiseRef = useRef<Promise<LoadStatsResult> | null>(null);
  const statsQueueRef = useRef<Promise<void>>(Promise.resolve());
  const hasHydratedRef = useRef(false);
  const failedReadFieldsRef = useRef<Set<StatField>>(new Set());
  const sessionDeltaRef = useRef({ maxScore: 0, coins: 0, games: 0 });
  const savedSnapshotRef = useRef<PersistedStats | null>(null);
  const pendingFlushRef = useRef(false);
  const hudLastUpdateRef = useRef(0);
  const hudLastValuesRef = useRef({ score: -1, coins: -1, distance: -1 });
  const sessionIdRef = useRef(initialSessionId);
  const acknowledgedRunSessionRef = useRef(initialSessionId);
  const highestClaimedSessionIdRef = useRef(-1);
  const gameOverHandledRef = useRef(-1);

  const flushStatsSnapshot = useCallback(async () => {
    let current = statsRef.current;

    if (failedReadFieldsRef.current.size > 0) {
      const retry = await retryReadFailedFields([...failedReadFieldsRef.current]);
      failedReadFieldsRef.current = new Set(retry.failedFields);

      let merged = current;
      if (retry.values.bestScore !== undefined) {
        merged = {
          ...merged,
          bestScore: Math.max(retry.values.bestScore, sessionDeltaRef.current.maxScore),
        };
      }
      if (retry.values.totalLifetimeCoins !== undefined) {
        merged = {
          ...merged,
          totalLifetimeCoins:
            retry.values.totalLifetimeCoins + sessionDeltaRef.current.coins,
        };
      }
      if (retry.values.totalGamesPlayed !== undefined) {
        merged = {
          ...merged,
          totalGamesPlayed: retry.values.totalGamesPlayed + sessionDeltaRef.current.games,
        };
      }

      if (merged !== current) {
        current = merged;
        statsRef.current = merged;
        if (mountedRef.current) {
          setStats(merged);
        }
      }
    }

    const saveResult = await savePersistedStatsDetailed(current, {
      skipFields: failedReadFieldsRef.current,
    });
    if (saveResult.ok && failedReadFieldsRef.current.size === 0) {
      savedSnapshotRef.current = current;
      pendingFlushRef.current = false;
    } else {
      pendingFlushRef.current = true;
    }
  }, []);

  const retryPendingPersistence = useCallback(() => {
    if (!pendingFlushRef.current) {
      return;
    }
    statsQueueRef.current = statsQueueRef.current
      .then(async () => {
        if (!pendingFlushRef.current || !hasHydratedRef.current) {
          return;
        }
        await flushStatsSnapshot();
      })
      .catch((error) => {
        console.warn('[DashQuest][persistence] Pending flush retry failed:', error);
      });
  }, [flushStatsSnapshot]);

  useEffect(() => {
    mountedRef.current = true;
    const loadPromise = loadPersistedStatsDetailed();
    loadPromiseRef.current = loadPromise;

    statsQueueRef.current = statsQueueRef.current
      .then(async () => {
        const result = await loadPromise;
        if (!hasHydratedRef.current) {
          hasHydratedRef.current = true;
          failedReadFieldsRef.current = new Set(result.failedFields);
          statsRef.current = result.stats;
          if (result.failedFields.length === 0) {
            savedSnapshotRef.current = result.stats;
          }
          if (mountedRef.current) {
            setStats(result.stats);
            setOverlayBest(result.stats.bestScore);
          }
        }
      })
      .catch((error) => {
        console.warn('[DashQuest][persistence] Initial hydration failed:', error);
        hasHydratedRef.current = true;
      });

    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        // Prevent a giant dt spike when returning from background.
        smoothedFrameMs.value = 16.7;
        // Auto-pause only active gameplay and never duplicate pending pause requests.
        if (!isHomeRef.current && phase.value === 'RUNNING' && !pauseRequested.value) {
          pauseRequested.value = true;
          frameCallbackRef.current?.setActive(true);
        }
      } else {
        retryPendingPersistence();
      }
    });
    return () => sub.remove();
  }, [pauseRequested, phase, retryPendingPersistence, smoothedFrameMs]);

  useEffect(() => {
    audioService.setGameSession(sessionIdRef.current);
    audioService.setContext({
      screen: isHomeRef.current ? 'home' : 'game',
      phase: isHomeRef.current ? 'READY' : 'RUNNING',
    });
  }, []);

  const persistRun = useCallback(
    (finalScore: number, runCoins: number, sessionId: number) => {
      if (
        sessionId !== sessionIdRef.current ||
        sessionId <= highestClaimedSessionIdRef.current
      ) {
        return;
      }
      highestClaimedSessionIdRef.current = sessionId;

      const claimedSession = {
        sessionId,
        finalScore: Number.isFinite(finalScore) ? Math.max(0, Math.floor(finalScore)) : 0,
        runCoins: Number.isFinite(runCoins) ? Math.max(0, Math.floor(runCoins)) : 0,
      };

      const optimisticPrev = statsRef.current;
      setOverlayScore(claimedSession.finalScore);
      setOverlayBest(Math.max(optimisticPrev.bestScore, claimedSession.finalScore));
      setOverlayCoins(claimedSession.runCoins);
      setOverlayNewBest(
        claimedSession.finalScore > optimisticPrev.bestScore &&
          claimedSession.finalScore > 0,
      );
      setOverlayVisible(true);

      statsQueueRef.current = statsQueueRef.current
        .then(async () => {
          if (!hasHydratedRef.current) {
            const loadPromise = loadPromiseRef.current ?? loadPersistedStatsDetailed();
            loadPromiseRef.current = loadPromise;
            const result = await loadPromise;
            hasHydratedRef.current = true;
            failedReadFieldsRef.current = new Set(result.failedFields);
            statsRef.current = result.stats;
          }

          const prev = statsRef.current;
          sessionDeltaRef.current = {
            maxScore: Math.max(sessionDeltaRef.current.maxScore, claimedSession.finalScore),
            coins: sessionDeltaRef.current.coins + claimedSession.runCoins,
            games: sessionDeltaRef.current.games + 1,
          };

          const next: PersistedStats = {
            bestScore: Math.max(prev.bestScore, claimedSession.finalScore),
            totalLifetimeCoins: prev.totalLifetimeCoins + claimedSession.runCoins,
            totalGamesPlayed: prev.totalGamesPlayed + 1,
          };

          statsRef.current = next;
          pendingFlushRef.current = true;

          if (mountedRef.current) {
            setStats(next);
            if (sessionIdRef.current === claimedSession.sessionId) {
              setOverlayBest(next.bestScore);
              setOverlayNewBest(
                claimedSession.finalScore > prev.bestScore &&
                  claimedSession.finalScore > 0,
              );
            }
          }

          await flushStatsSnapshot();
        })
        .catch((error) => {
          console.warn('[DashQuest][persistence] Failed to persist run:', error);
          pendingFlushRef.current = true;
        });
    },
    [flushStatsSnapshot],
  );

  const onGameOver = useCallback(
    (finalScore: number, runCoins: number, runDistance: number, sessionId: number) => {
      if (sessionId !== sessionIdRef.current || sessionId <= gameOverHandledRef.current) {
        return;
      }
      gameOverHandledRef.current = sessionId;
      pauseRequested.value = false;
      resumeRequested.value = false;
      setPauseVisible(false);
      if (__DEV__) {
        pushHudSnapshot({
          ...latestHudSnapshotRef.current,
          phase: 'GAME_OVER',
        });
      }
      setOverlayDistance(Math.floor(runDistance));
      persistRun(finalScore, runCoins, sessionId);
    },
    [pauseRequested, persistRun, pushHudSnapshot, resumeRequested],
  );

  const updateHud = useCallback(
    (
      nextScore: number,
      nextCoins: number,
      nextDistance: number,
      phaseValue: GamePhase,
      sessionId: number,
    ) => {
      if (sessionId !== sessionIdRef.current) {
        return;
      }

      const dist = Math.floor(nextDistance);
      const prev = hudLastValuesRef.current;
      const now = Date.now();
      const isImmediatePhase = phaseValue === 'GAME_OVER' || phaseValue === 'PAUSED';

      if (!isImmediatePhase && now - hudLastUpdateRef.current < 100) {
        return;
      }

      if (prev.score === nextScore && prev.coins === nextCoins && prev.distance === dist) {
        hudLastUpdateRef.current = now;
        if (__DEV__ && latestHudSnapshotRef.current.phase !== phaseValue) {
          pushHudSnapshot({
            ...latestHudSnapshotRef.current,
            phase: phaseValue,
          });
        }
        return;
      }

      hudLastUpdateRef.current = now;
      hudLastValuesRef.current = { score: nextScore, coins: nextCoins, distance: dist };
      pushHudSnapshot({
        score: nextScore,
        coins: nextCoins,
        distance: dist,
        phase: phaseValue,
        runGeneration: latestHudSnapshotRef.current.runGeneration,
      });
    },
    [pushHudSnapshot],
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

  const applyRunUiReset = useCallback(
    (newSessionId: number) => {
      if (acknowledgedRunSessionRef.current === newSessionId) {
        return;
      }
      acknowledgedRunSessionRef.current = newSessionId;
      sessionIdRef.current = newSessionId;
      isHomeRef.current = false;
      audioService.setGameSession(newSessionId);
      audioService.setContext({ screen: 'game', phase: 'RUNNING' });
      hudLastUpdateRef.current = 0;
      hudLastValuesRef.current = { score: -1, coins: -1, distance: -1 };
      pushHudSnapshot({
        score: 0,
        coins: 0,
        distance: 0,
        phase: 'RUNNING',
        runGeneration: latestHudSnapshotRef.current.runGeneration + 1,
      });
      setPauseVisible(false);
      setOverlayVisible(false);
      setOverlayNewBest(false);
      setHomeScreen(false);
    },
    [pushHudSnapshot],
  );

  const requestStartNewRun = useCallback(() => {
    audioService.playEffect('ui');
    const useFixed = fixedSeedMode.value > 0;
    const seed = useFixed ? nextSeed.value : createRuntimeSeed();
    if (!useFixed) {
      nextSeed.value = seed;
      debugSeed.value = seed;
    }
    const newSessionId = Math.max(sessionIdRef.current, nextSessionId.value) + 1;
    nextSeed.value = seed;
    nextSessionId.value = newSessionId;
    sessionIdRef.current = newSessionId;
    isHomeRef.current = false;
    isHome.value = false;
    pauseRequested.value = false;
    resumeRequested.value = false;
    clearInput();
    if (__DEV__) {
      smoothedFrameMs.value = 16.7;
    }
    frameCallbackRef.current?.setActive(true);
    resetRequested.value = true;
    // Apply UI immediately for responsiveness; worklet will reset runtime.
    applyRunUiReset(newSessionId);
  }, [
    applyRunUiReset,
    clearInput,
    debugSeed,
    fixedSeedMode,
    isHome,
    nextSeed,
    nextSessionId,
    pauseRequested,
    resetRequested,
    resumeRequested,
    smoothedFrameMs,
  ]);

  const goHome = useCallback(() => {
    isHomeRef.current = true;
    isHome.value = true;
    pauseRequested.value = false;
    resumeRequested.value = false;
    clearInput();
    latestHudSnapshotRef.current = {
      ...latestHudSnapshotRef.current,
      phase: 'READY',
    };
    setPauseVisible(false);
    setOverlayVisible(false);
    setHomeScreen(true);
    frameCallbackRef.current?.setActive(false);
    audioService.setContext({ screen: 'home', phase: 'READY' });
    audioService.playEffect('ui');
  }, [clearInput, isHome, pauseRequested, resumeRequested]);

  const onPauseConfirmed = useCallback(
    (sessionId: number) => {
      if (sessionId !== sessionIdRef.current || isHomeRef.current) {
        return;
      }
      audioService.setContext({ screen: 'game', phase: 'PAUSED' });
      setPauseVisible(true);
      if (__DEV__) {
        pushHudSnapshot({
          ...latestHudSnapshotRef.current,
          phase: 'PAUSED',
        });
      }
      // Pause the frame loop after pause state has been published, unless a wake-up transition arrived.
      if (!resetRequested.value && !resumeRequested.value) {
        frameCallbackRef.current?.setActive(false);
      }
    },
    [pushHudSnapshot, resetRequested, resumeRequested],
  );

  const onResumeConfirmed = useCallback(
    (sessionId: number) => {
      if (sessionId !== sessionIdRef.current || isHomeRef.current) {
        return;
      }
      audioService.setGameSession(sessionId);
      audioService.setContext({ screen: 'game', phase: 'RUNNING' });
      setPauseVisible(false);
      if (__DEV__) {
        pushHudSnapshot({
          ...latestHudSnapshotRef.current,
          phase: 'RUNNING',
        });
      }
    },
    [pushHudSnapshot],
  );

  const requestPause = useCallback(() => {
    if (isHomeRef.current || pauseVisible || overlayVisible) {
      return;
    }
    if (phase.value !== 'RUNNING') {
      return;
    }
    audioService.playEffect('ui');
    pauseRequested.value = true;
    frameCallbackRef.current?.setActive(true);
  }, [overlayVisible, pauseRequested, pauseVisible, phase]);

  const requestResume = useCallback(() => {
    if (isHomeRef.current || !pauseVisible) {
      return;
    }
    audioService.playEffect('ui');
    clearInput();
    smoothedFrameMs.value = 16.7;
    lastHudReportMs.value = 0;
    frameCallbackRef.current?.setActive(true);
    resumeRequested.value = true;
  }, [clearInput, lastHudReportMs, pauseVisible, resumeRequested, smoothedFrameMs]);

  const startFromHome = useCallback(() => {
    isHomeRef.current = false;
    isHome.value = false;
    setHomeScreen(false);
    requestStartNewRun();
  }, [isHome, requestStartNewRun]);

  const systemFontFamily = Platform.OS === 'android' ? 'sans-serif' : 'Helvetica';
  const titleFont = useMemo(
    () => matchFont({ fontFamily: systemFontFamily, fontSize: 20, fontWeight: 'bold' }),
    [systemFontFamily],
  );
  const alertFont = useMemo(
    () => matchFont({ fontFamily: systemFontFamily, fontSize: 24, fontWeight: 'bold' }),
    [systemFontFamily],
  );

  const frameLoopCallback = useCallback(
    (frameInfo: FrameInfo) => {
      'worklet';

      const rawFrameMs = frameInfo.timeSincePreviousFrame;
      if (rawFrameMs === null) {
        return;
      }

      const frameMs = Math.min(rawFrameMs, MAX_FRAME_MS);

      if (resetRequested.value) {
        const sid =
          nextSessionId.value > runtime.sessionId
            ? nextSessionId.value
            : runtime.sessionId + 1;
        nextSessionId.value = sid;
        isHome.value = false;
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
        spawnCoinRequested.value = false;
        spawnRoadBlockRequested.value = false;
        forceGameOverRequested.value = false;
        pauseRequested.value = false;
        resumeRequested.value = false;
        lastHudReportMs.value = 0;
        resetRequested.value = false;
        publishGameState(runtime, view);
        syncObstacleRenderBuffers(runtime.spawn, obstacleBuffers.value);
        syncCoinRenderBuffers(runtime.coins, coinBuffers.value);
        hadActiveObstacles.value = obstacleBuffers.value.active[0] > 0.5;
        hadActiveCoins.value = coinBuffers.value.active[0] > 0.5;
        obstacleRenderVersion.value += 1;
        coinRenderVersion.value += 1;
        scheduleOnRN(applyRunUiReset, sid);
        return;
      }

      if (pauseRequested.value) {
        pauseRequested.value = false;
        if (!isHome.value && runtime.phase === 'RUNNING') {
          pausePhase3Run(runtime);
          input.active.value = false;
          input.startX.value = 0;
          input.startY.value = 0;
          input.triggered.value = false;
          input.left.value = 0;
          input.right.value = 0;
          input.jump.value = 0;
          input.slide.value = 0;
          publishGameState(runtime, view);
          scheduleOnRN(
            updateHud,
            getTotalScore(runtime),
            runtime.score.coinsCollected,
            runtime.score.distanceTraveled,
            runtime.phase,
            runtime.sessionId,
          );
          scheduleOnRN(onPauseConfirmed, runtime.sessionId);
          return;
        }
      }

      // The first frame after resume establishes a clean timing baseline without advancing simulation.
      if (resumeRequested.value) {
        resumeRequested.value = false;
        if (!isHome.value && runtime.phase === 'PAUSED') {
          resumePhase3Run(runtime);
          smoothedFrameMs.value = 16.7;
          lastHudReportMs.value = 0;
          publishGameState(runtime, view);
          scheduleOnRN(
            updateHud,
            getTotalScore(runtime),
            runtime.score.coinsCollected,
            runtime.score.distanceTraveled,
            runtime.phase,
            runtime.sessionId,
          );
          scheduleOnRN(onResumeConfirmed, runtime.sessionId);
          return;
        }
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
          const laneIndex = Math.max(
            0,
            Math.min(2, Math.round(runtime.player.laneVisual)),
          ) as LaneIndex;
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
          const laneIndex = Math.max(
            0,
            Math.min(2, Math.round(runtime.player.laneVisual)),
          ) as LaneIndex;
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
          hadActiveObstacles.value = obstacleBuffers.value.active[0] > 0.5;
          hadActiveCoins.value = coinBuffers.value.active[0] > 0.5;
          obstacleRenderVersion.value += 1;
          coinRenderVersion.value += 1;
          scheduleOnRN(
            updateHud,
            currentScore,
            runtime.score.coinsCollected,
            runtime.score.distanceTraveled,
            runtime.phase,
            runtime.sessionId,
          );
          scheduleOnRN(
            onGameOver,
            currentScore,
            runtime.score.coinsCollected,
            runtime.score.distanceTraveled,
            runtime.sessionId,
          );
          scheduleOnRN(playGameEventSoundEffect, 'gameOver', runtime.sessionId);
          scheduleOnRN(updateGameAudioPhase, 'GAME_OVER', runtime.sessionId);
        }
        forceGameOverRequested.value = false;
        return;
      }

      if (!isHome.value && runtime.phase === 'READY') {
        // Auto-start from READY once frame loop is alive (first playable session).
        runtime.phase = 'RUNNING';
      }

      if (isHome.value || runtime.phase === 'GAME_OVER' || runtime.phase === 'PAUSED') {
        if (!isHome.value && view.phase.value !== runtime.phase) {
          view.phase.value = runtime.phase;
          scheduleOnRN(
            updateHud,
            getTotalScore(runtime),
            runtime.score.coinsCollected,
            runtime.score.distanceTraveled,
            runtime.phase,
            runtime.sessionId,
          );
        }
        return;
      }

      if (__DEV__) {
        smoothedFrameMs.value = smoothedFrameMs.value * 0.9 + frameMs * 0.1;
      }

      const phaseBeforeStep = runtime.phase;
      const playerStateBeforeStep = runtime.player.state;
      const transitionedToGameOver = stepPhase3(
        runtime,
        input,
        frameMs,
        autoSpawn.value > 0,
      );

      if (phaseBeforeStep === 'RUNNING') {
        // Coin effects fire only on the collection frame; the result is not
        // reset while COLLIDED, so guard against replaying during the transition.
        if (runtime.coinCollection.collected) {
          scheduleOnRN(playGameSoundEffect, 'coin', runtime.sessionId);
        }

        if (
          runtime.phase === 'RUNNING' &&
          runtime.player.state !== playerStateBeforeStep
        ) {
          if (runtime.player.state === 'JUMPING') {
            scheduleOnRN(playGameSoundEffect, 'jump', runtime.sessionId);
          } else if (runtime.player.state === 'SLIDING') {
            scheduleOnRN(playGameSoundEffect, 'slide', runtime.sessionId);
          }
        }

        if (runtime.phase === 'COLLIDED') {
          scheduleOnRN(playGameEventSoundEffect, 'collision', runtime.sessionId);
          scheduleOnRN(updateGameAudioPhase, 'COLLIDED', runtime.sessionId);
        }
      }

      if (transitionedToGameOver) {
        scheduleOnRN(playGameEventSoundEffect, 'gameOver', runtime.sessionId);
        scheduleOnRN(updateGameAudioPhase, 'GAME_OVER', runtime.sessionId);
      }

      publishGameState(runtime, view);
      syncObstacleRenderBuffers(runtime.spawn, obstacleBuffers.value);
      syncCoinRenderBuffers(runtime.coins, coinBuffers.value);
      const hasActiveObstacles = obstacleBuffers.value.active[0] > 0.5;
      if (hasActiveObstacles || hadActiveObstacles.value) {
        obstacleRenderVersion.value += 1;
      }
      hadActiveObstacles.value = hasActiveObstacles;

      const hasActiveCoins = coinBuffers.value.active[0] > 0.5;
      if (hasActiveCoins || hadActiveCoins.value) {
        coinRenderVersion.value += 1;
      }
      hadActiveCoins.value = hasActiveCoins;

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
          runtime.sessionId,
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
    },
    [
      applyRunUiReset,
      autoSpawn,
      coinBuffers,
      coinRenderVersion,
      debugDistance,
      debugLane,
      debugType,
      forceGameOverRequested,
      hadActiveCoins,
      hadActiveObstacles,
      input,
      isHome,
      lastHudReportMs,
      nextSeed,
      nextSessionId,
      obstacleBuffers,
      obstacleRenderVersion,
      onGameOver,
      onPauseConfirmed,
      onResumeConfirmed,
      pauseRequested,
      resetRequested,
      resumeRequested,
      runtime,
      smoothedFrameMs,
      spawnCoinRequested,
      spawnRequested,
      spawnRoadBlockRequested,
      updateHud,
      view,
    ],
  );

  const frameCallback = useFrameCallback(frameLoopCallback, true);
  frameCallbackRef.current = frameCallback;

  const panGestureConfig = useMemo<Parameters<typeof usePanGesture>[0]>(
    () => ({
      minDistance: 8,
      shouldCancelWhenOutside: false,
      onBegin: (event) => {
        'worklet';
        if (
          phase.value === 'GAME_OVER' ||
          phase.value === 'READY' ||
          phase.value === 'PAUSED'
        ) {
          return;
        }
        beginSwipe(input, event.x, event.y);
      },
      onUpdate: (event) => {
        'worklet';
        if (
          phase.value === 'GAME_OVER' ||
          phase.value === 'READY' ||
          phase.value === 'PAUSED'
        ) {
          return;
        }
        updateSwipe(input, event.translationX, event.translationY);
      },
      onFinalize: () => {
        'worklet';
        endSwipe(input);
      },
    }),
    [input, phase],
  );

  const panGesture = usePanGesture(panGestureConfig);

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

  const canPause = !homeScreen && !pauseVisible && !overlayVisible;

  if (homeScreen) {
    return (
      <ScrollView
        style={styles.homeScroll}
        contentContainerStyle={styles.homeContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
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

        <SoundSettingsCard />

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
      </ScrollView>
    );
  }

  return (
    <View style={styles.container}>
      <GestureDetector gesture={panGesture}>
        <View style={styles.canvasHost} onLayout={handleCanvasLayout}>
          <Canvas style={styles.canvas} opaque>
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
              <DevCanvasOverlay
                canvasSize={canvasSize}
                phase={phase}
                playerState={playerState}
                lane={lane}
                animProgress={animProgress}
                obstacleCount={obstacleCount}
                coins={coins}
                score={score}
                smoothedFrameMs={smoothedFrameMs}
              />
            )}
          </Canvas>
        </View>
      </GestureDetector>

      <HudOverlay ref={hudRef} readInitialSnapshot={readLatestHudSnapshot} />

      {canPause && (
        <Pressable
          onPress={requestPause}
          style={[
            styles.pauseButton,
            __DEV__ ? styles.pauseButtonDev : styles.pauseButtonProd,
          ]}
          testID="game-pause-button"
          accessibilityRole="button"
          accessibilityLabel="pause-game"
          hitSlop={10}
        >
          <View style={styles.pauseIconRow}>
            <View style={styles.pauseIconBar} />
            <View style={styles.pauseIconBar} />
          </View>
        </Pressable>
      )}

      <MemoPauseOverlay
        visible={pauseVisible}
        onResume={requestResume}
        onHome={goHome}
      />

      <MemoGameOverOverlay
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
        <MemoDebugPanel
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
  hudRightWithPause: {
    marginTop: 54,
  },
  pauseButton: {
    position: 'absolute',
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: 'rgba(15, 26, 46, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 20,
    elevation: 20,
  },
  pauseButtonDev: {
    top: 144,
    left: 16,
  },
  pauseButtonProd: {
    top: 44,
    right: 16,
  },
  pauseIconRow: {
    flexDirection: 'row',
    gap: 6,
  },
  pauseIconBar: {
    width: 5,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#FFD700',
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
    flexDirection: 'row',
    gap: 6,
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
  homeScroll: {
    flex: 1,
    backgroundColor: '#09101D',
  },
  homeContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 24,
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
    marginBottom: 24,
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
    marginBottom: 20,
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
