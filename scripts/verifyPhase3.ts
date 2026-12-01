import type { PlayerInputState } from '../src/game/phase1/types';
import type { LaneIndex } from '../src/game/phase1/types';
import { spawnObstacle } from '../src/game/phase2/spawnSystem';
import { spawnCoin } from '../src/game/phase3/coinSystem';
import { createPhase3Runtime, getTotalScore, resetPhase3Runtime, stepPhase3 } from '../src/game/phase3/phase3Simulation';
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

const cases = [
  ['coin collection works once', verifyCoinCollection()],
  ['lane collection correctness', verifyLaneCollection()],
  ['distance score increases', verifyDistanceScore()],
  ['collision transitions to GAME_OVER', verifyCollisionGameOver()],
  ['no movement after GAME_OVER', verifyNoMovementAfterGameOver()],
  ['reset clears session data', verifyReset()],
] as const;

let failed = 0;
for (const [name, ok] of cases) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) failed += 1;
}
if (failed > 0) {
  throw new Error(`${failed} Phase 3 verification(s) failed`);
}
