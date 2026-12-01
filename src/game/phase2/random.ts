export interface RandomState {
  rngState: number;
}

/**
 * JS-only entropy source for normal gameplay. Debug scenarios never call this;
 * they use an explicit seed so runs can be reproduced exactly.
 */
export function createRuntimeSeed(): number {
  const time = Date.now() >>> 0;
  const entropy = Math.floor(Math.random() * 0xffffffff) >>> 0;
  const seed = (time ^ entropy) >>> 0;
  return seed === 0 ? 1 : seed;
}

/** Mulberry32: small, fast, deterministic, and worklet-safe. */
export function nextRandom(state: RandomState): number {
  'worklet';

  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
