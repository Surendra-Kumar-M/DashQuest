import type { PlayerInputState } from '../src/game/phase1/types';
import type { LaneIndex } from '../src/game/phase1/types';
import { spawnObstacle } from '../src/game/phase2/spawnSystem';
import { spawnCoin } from '../src/game/phase3/coinSystem';
import {
  createPhase3Runtime,
  getTotalScore,
  pausePhase3Run,
  resetPhase3Runtime,
  resumePhase3Run,
  stepPhase3,
} from '../src/game/phase3/phase3Simulation';
import { COIN_SCORE_VALUE } from '../src/game/phase3/tuning';

const FRAME_MS = 1000 / 60;
const SEED = 123456;

function makeInput(): PlayerInputState {
  return {
    active: { value: false },
    startX: { value: 0 },
    startY: { value: 0 },
    triggered: { value: false },
    left: { value: 0 },
    right: { value: 0 },
    jump: { value: 0 },
    slide: { value: 0 },
  } as unknown as PlayerInputState;
}

function runFrames(runtime: ReturnType<typeof createPhase3Runtime>, input: PlayerInputState, frames: number) {
  let transitioned = false;
  for (let i = 0; i < frames; i += 1) {
    transitioned = stepPhase3(runtime, input, FRAME_MS, false) || transitioned;
  }
  return transitioned;
}

function verifyCoinCollection() {
  const runtime = createPhase3Runtime(SEED, 1);
  runtime.phase = 'RUNNING';
  const input = makeInput();
  spawnCoin(runtime.coins, 1 as LaneIndex, 10);
  runFrames(runtime, input, 10);
  const collectedOnce = runtime.score.coinsCollected === 1 && runtime.score.coinScore === COIN_SCORE_VALUE;
  // try to collect same coin again by stepping more (coin should be in collect anim, not collectible)
  runFrames(runtime, input, 10);
  const notDouble = runtime.score.coinsCollected === 1;
  return collectedOnce && notDouble;
}

function verifyLaneCollection() {
  const runtime = createPhase3Runtime(SEED, 2);
  runtime.phase = 'RUNNING';
  const input = makeInput();
  spawnCoin(runtime.coins, 0 as LaneIndex, 10); // left lane
  runFrames(runtime, input, 10);
  const wrongLaneNoCollect = runtime.score.coinsCollected === 0;
  input.left.value += 1;
  spawnCoin(runtime.coins, 0 as LaneIndex, 10);
  runFrames(runtime, input, 20);
  const correctLaneCollect = runtime.score.coinsCollected === 1;
  return wrongLaneNoCollect && correctLaneCollect;
}

function verifyDistanceScore() {
  const runtime = createPhase3Runtime(SEED, 3);
  runtime.phase = 'RUNNING';
  const input = makeInput();
  runFrames(runtime, input, 60);
  const score = getTotalScore(runtime);
  return score > 0 && runtime.score.distanceTraveled > 0;
}

function verifyCollisionGameOver() {
  const runtime = createPhase3Runtime(SEED, 4);
  runtime.phase = 'RUNNING';
  const input = makeInput();
  spawnObstacle(runtime.spawn, 'ROAD_BLOCK', 1 as LaneIndex, 0);
  stepPhase3(runtime, input, FRAME_MS, false);
  if ((runtime.phase as string) !== 'COLLIDED') return false;
  let transitioned = false;
  for (let i = 0; i < 200; i += 1) {
    transitioned = stepPhase3(runtime, input, FRAME_MS, false) || transitioned;
  }
  return transitioned && (runtime.phase as string) === 'GAME_OVER';
}

function verifyNoMovementAfterGameOver() {
  const runtime = createPhase3Runtime(SEED, 5);
  runtime.phase = 'RUNNING';
  const input = makeInput();
  spawnObstacle(runtime.spawn, 'ROAD_BLOCK', 1 as LaneIndex, 0);
  spawnCoin(runtime.coins, 1 as LaneIndex, 200);
  stepPhase3(runtime, input, FRAME_MS, false);
  for (let i = 0; i < 200; i += 1) stepPhase3(runtime, input, FRAME_MS, false);
  if ((runtime.phase as string) !== 'GAME_OVER') return false;
  const traveled = runtime.spawn.traveled;
  const score = getTotalScore(runtime);
  const coinsCollected = runtime.score.coinsCollected;
  const coinDist = runtime.coins.coins.find((c) => c.active)?.distance;
  for (let i = 0; i < 60; i += 1) stepPhase3(runtime, input, FRAME_MS, true);
  const coinDistAfter = runtime.coins.coins.find((c) => c.active)?.distance;
  return (
    runtime.spawn.traveled === traveled &&
    coinDist === coinDistAfter &&
    getTotalScore(runtime) === score &&
    runtime.score.coinsCollected === coinsCollected
  );
}

function verifyReset() {
  const runtime = createPhase3Runtime(SEED, 6);
  runtime.phase = 'RUNNING';
  const input = makeInput();
  spawnCoin(runtime.coins, 1 as LaneIndex, 10);
  spawnObstacle(runtime.spawn, 'ROAD_BLOCK', 1 as LaneIndex, 200);
  runFrames(runtime, input, 30);
  resetPhase3Runtime(runtime, SEED, 7);
  return (
    runtime.phase === 'RUNNING' &&
    runtime.score.coinsCollected === 0 &&
    getTotalScore(runtime) === 0 &&
    runtime.spawn.traveled === 0 &&
    runtime.coins.coins.every((c) => !c.active) &&
    runtime.spawn.obstacles.every((o) => !o.active)
  );
}

function snapshotRun(runtime: ReturnType<typeof createPhase3Runtime>): string {
  return JSON.stringify({
    player: runtime.player,
    spawn: {
      traveled: runtime.spawn.traveled,
      nextSpawnAtTraveled: runtime.spawn.nextSpawnAtTraveled,
      lastSpawnTraveled: runtime.spawn.lastSpawnTraveled,
      lastLane: runtime.spawn.lastLane,
      lastType: runtime.spawn.lastType,
      nextId: runtime.spawn.nextId,
      rngState: runtime.spawn.rngState,
      obstacles: runtime.spawn.obstacles.filter((o) => o.active).map((o) => ({ ...o })),
    },
    coins: {
      nextId: runtime.coins.nextId,
      rngState: runtime.coins.rngState,
      nextCoinSpawnAtTraveled: runtime.coins.nextCoinSpawnAtTraveled,
      lastCoinSpawnTraveled: runtime.coins.lastCoinSpawnTraveled,
      coins: runtime.coins.coins.filter((c) => c.active).map((c) => ({ ...c })),
    },
    collision: runtime.collision,
    collisionObstacleId: runtime.collisionObstacleId,
    collisionType: runtime.collisionType,
    coinCollection: runtime.coinCollection,
    score: runtime.score,
    traveled: runtime.traveled,
    speed: runtime.speed,
  });
}

function createRunningRuntimeWithEntities() {
  const runtime = createPhase3Runtime(SEED, 100);
  runtime.phase = 'RUNNING';
  const input = makeInput();
  spawnCoin(runtime.coins, 1 as LaneIndex, 10);
  spawnObstacle(runtime.spawn, 'ROAD_BLOCK', 0 as LaneIndex, 600);
  runFrames(runtime, input, 30);
  return { runtime, input };
}

function verifyPauseStopsSimulation() {
  const { runtime, input } = createRunningRuntimeWithEntities();
  const before = snapshotRun(runtime);
  pausePhase3Run(runtime);
  const traveledAtPause = runtime.spawn.traveled;
  runFrames(runtime, input, 120);
  return (
    runtime.phase === 'PAUSED' &&
    snapshotRun(runtime) === before &&
    runtime.spawn.traveled === traveledAtPause
  );
}

function verifyResumePreservesAndContinues() {
  const { runtime, input } = createRunningRuntimeWithEntities();
  const scoreAtRun = getTotalScore(runtime);
  const coinsAtRun = runtime.score.coinsCollected;
  const before = snapshotRun(runtime);
  pausePhase3Run(runtime);
  const scoreAtPause = getTotalScore(runtime);
  const coinsAtPause = runtime.score.coinsCollected;
  resumePhase3Run(runtime);
  const preserved =
    snapshotRun(runtime) === before &&
    runtime.phase === 'RUNNING' &&
    scoreAtPause === scoreAtRun &&
    coinsAtPause === coinsAtRun &&
    coinsAtPause === 1 &&
    getTotalScore(runtime) === scoreAtPause &&
    runtime.score.coinsCollected === coinsAtPause;
  const traveledAtResume = runtime.spawn.traveled;
  runFrames(runtime, input, 10);
  return (
    preserved &&
    runtime.spawn.traveled > traveledAtResume &&
    getTotalScore(runtime) > scoreAtPause
  );
}

function verifyPauseIsIdempotentWhilePaused() {
  const { runtime } = createRunningRuntimeWithEntities();
  pausePhase3Run(runtime);
  const pausedSnapshot = snapshotRun(runtime);
  pausePhase3Run(runtime);
  return runtime.phase === 'PAUSED' && snapshotRun(runtime) === pausedSnapshot;
}

function verifyPauseRejectedOutsideRunning() {
  const runtime = createPhase3Runtime(SEED, 101);
  runtime.phase = 'COLLIDED';
  pausePhase3Run(runtime);
  const collidedRejected = runtime.phase === 'COLLIDED';
  runtime.phase = 'GAME_OVER';
  pausePhase3Run(runtime);
  return collidedRejected && runtime.phase === 'GAME_OVER';
}

function verifyResetFromPausedStartsCleanRun() {
  const { runtime } = createRunningRuntimeWithEntities();
  pausePhase3Run(runtime);
  resetPhase3Runtime(runtime, SEED, 102);
  return (
    runtime.phase === 'RUNNING' &&
    getTotalScore(runtime) === 0 &&
    runtime.score.coinsCollected === 0 &&
    runtime.spawn.traveled === 0 &&
    runtime.coins.coins.every((c) => !c.active) &&
    runtime.spawn.obstacles.every((o) => !o.active)
  );
}

function verifyGameOverAfterResume() {
  const { runtime, input } = createRunningRuntimeWithEntities();
  const coinsBeforePause = runtime.score.coinsCollected;
  const scoreBeforePause = getTotalScore(runtime);
  pausePhase3Run(runtime);
  resumePhase3Run(runtime);
  spawnObstacle(runtime.spawn, 'ROAD_BLOCK', 1 as LaneIndex, 0);
  stepPhase3(runtime, input, FRAME_MS, false);
  if ((runtime.phase as string) !== 'COLLIDED') {
    return false;
  }
  let transitioned = false;
  for (let i = 0; i < 200; i += 1) {
    transitioned = stepPhase3(runtime, input, FRAME_MS, false) || transitioned;
  }
  return (
    transitioned &&
    (runtime.phase as string) === 'GAME_OVER' &&
    runtime.score.coinsCollected === coinsBeforePause &&
    getTotalScore(runtime) >= scoreBeforePause
  );
}

const cases = [
  ['coin collection works once', verifyCoinCollection()],
  ['lane collection correctness', verifyLaneCollection()],
  ['distance score increases', verifyDistanceScore()],
  ['collision transitions to GAME_OVER', verifyCollisionGameOver()],
  ['no movement after GAME_OVER', verifyNoMovementAfterGameOver()],
  ['reset clears session data', verifyReset()],
  ['RUNNING -> PAUSED freezes simulation state', verifyPauseStopsSimulation()],
  ['PAUSED -> RUNNING preserves score, coins, and continues', verifyResumePreservesAndContinues()],
  ['PAUSED remains paused on repeated pause', verifyPauseIsIdempotentWhilePaused()],
  ['pause is rejected in COLLIDED and GAME_OVER', verifyPauseRejectedOutsideRunning()],
  ['reset from PAUSED (Home -> Play path) starts a clean run', verifyResetFromPausedStartsCleanRun()],
  ['GAME_OVER after resume works and preserves collected coins', verifyGameOverAfterResume()],
] as const;

let failed = 0;
for (const [name, ok] of cases) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) failed += 1;
}
if (failed > 0) {
  throw new Error(`${failed} Phase 3 verification(s) failed`);
}
