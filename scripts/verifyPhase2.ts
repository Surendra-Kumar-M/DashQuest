import type { PlayerInputState } from '../src/game/phase1/types';
import type { LaneIndex } from '../src/game/phase1/types';
import {
  createGameRuntime,
  resetGame,
  stepGame,
  type GameRuntime,
} from '../src/game/phase2/gameSimulation';
import { spawnObstacle } from '../src/game/phase2/spawnSystem';
import type { GamePhase, ObstacleType } from '../src/game/phase2/types';

type Action = 'LEFT' | 'JUMP' | 'SLIDE';

interface Scenario {
  label: string;
  type: ObstacleType;
  lane: LaneIndex;
  action?: Action;
  triggerDistance?: number;
  expectedCollision: boolean;
}

const TEST_SEED = 424242;
const FRAME_MS = 1000 / 60;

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

function pressAction(input: PlayerInputState, action: Action): void {
  if (action === 'LEFT') {
    input.left.value += 1;
  } else if (action === 'JUMP') {
    input.jump.value += 1;
  } else {
    input.slide.value += 1;
  }
}

function currentPhase(runtime: GameRuntime): GamePhase {
  return runtime.phase;
}

function firstActiveObstacle(runtime: GameRuntime) {
  for (let i = 0; i < runtime.spawn.obstacles.length; i += 1) {
    if (runtime.spawn.obstacles[i].active) {
      return runtime.spawn.obstacles[i];
    }
  }
  return null;
}

function runScenario(scenario: Scenario): boolean {
  const runtime = createGameRuntime(TEST_SEED);
  const input = makeInput();
  const obstacle = spawnObstacle(
    runtime.spawn,
    scenario.type,
    scenario.lane,
    600,
  );

  if (obstacle === null) {
    throw new Error('Failed to allocate a manual test obstacle');
  }

  let actionTriggered = false;
  const triggerAt = scenario.triggerDistance ?? 300;

  for (let frame = 0; frame < 600; frame += 1) {
    if (
      !actionTriggered &&
      scenario.action !== undefined &&
      obstacle.distance <= triggerAt
    ) {
      pressAction(input, scenario.action);
      actionTriggered = true;
    }

    stepGame(runtime, input, FRAME_MS, false);

    if (runtime.phase === 'COLLIDED') {
      return true;
    }
    if (!obstacle.active) {
      return false;
    }
  }

  return false;
}

function verifyStopAndReset(): boolean {
  const runtime = createGameRuntime(TEST_SEED);
  const input = makeInput();

  spawnObstacle(runtime.spawn, 'ROAD_BLOCK', 1, 0);
  stepGame(runtime, input, FRAME_MS, false);

  if (currentPhase(runtime) !== 'COLLIDED') {
    return false;
  }

  const obstacle = runtime.spawn.obstacles[0];
  const frozenDistance = obstacle.distance;
  const frozenTraveled = runtime.spawn.traveled;

  for (let frame = 0; frame < 20; frame += 1) {
    stepGame(runtime, input, FRAME_MS, false);
  }

  if (
    obstacle.distance !== frozenDistance ||
    runtime.spawn.traveled !== frozenTraveled
  ) {
    return false;
  }

  resetGame(runtime, TEST_SEED);

  if (
    currentPhase(runtime) !== 'RUNNING' ||
    runtime.spawn.traveled !== 0 ||
    runtime.collisionObstacleId !== -1 ||
    firstActiveObstacle(runtime) !== null
  ) {
    return false;
  }

  stepGame(runtime, input, FRAME_MS, false);
  return currentPhase(runtime) === 'RUNNING' && runtime.spawn.traveled > 0;
}

const scenarios: Scenario[] = [
  {
    label: 'Road block / center / change lane avoids',
    type: 'ROAD_BLOCK',
    lane: 1,
    action: 'LEFT',
    triggerDistance: 420,
    expectedCollision: false,
  },
  {
    label: 'Road block / center / stay in lane collides',
    type: 'ROAD_BLOCK',
    lane: 1,
    expectedCollision: true,
  },
  {
    label: 'Low barrier / jump avoids',
    type: 'LOW_BARRIER',
    lane: 1,
    action: 'JUMP',
    triggerDistance: 270,
    expectedCollision: false,
  },
  {
    label: 'Low barrier / stay grounded collides',
    type: 'LOW_BARRIER',
    lane: 1,
    expectedCollision: true,
  },
  {
    label: 'Overhead barrier / slide avoids',
    type: 'OVERHEAD_BARRIER',
    lane: 1,
    action: 'SLIDE',
    triggerDistance: 300,
    expectedCollision: false,
  },
  {
    label: 'Overhead barrier / stay upright collides',
    type: 'OVERHEAD_BARRIER',
    lane: 1,
    expectedCollision: true,
  },
  {
    label: 'Different lane / correct lane detection',
    type: 'ROAD_BLOCK',
    lane: 0,
    expectedCollision: false,
  },
];

let failures = 0;
const rows: Array<{ scenario: string; expected: string; actual: string; result: string }> = [];

for (const scenario of scenarios) {
  const collided = runScenario(scenario);
  const passed = collided === scenario.expectedCollision;
  if (!passed) {
    failures += 1;
  }
  rows.push({
    scenario: scenario.label,
    expected: scenario.expectedCollision ? 'COLLIDE' : 'AVOID',
    actual: collided ? 'COLLIDE' : 'AVOID',
    result: passed ? 'PASS' : 'FAIL',
  });
}

const stopResetPassed = verifyStopAndReset();
if (!stopResetPassed) {
  failures += 1;
}
rows.push({
  scenario: 'Collision stops simulation / reset restarts it',
  expected: 'PASS',
  actual: stopResetPassed ? 'PASS' : 'FAIL',
  result: stopResetPassed ? 'PASS' : 'FAIL',
});

console.table(rows);

if (failures > 0) {
  throw new Error(`${failures} Phase 2 verification scenario(s) failed`);
}

console.log('All Phase 2 simulation scenarios passed.');
