import {
  AudioPlaybackController,
  type AudioPlaybackAdapter,
} from '../src/audio/audioPlaybackController';
import {
  RealtimeSoundEffectPlayers,
  SOUND_EFFECT_VOICE_LIMITS,
  type AudioEffectPlaybackStatus,
  type ReusableAudioEffectPlayer,
} from '../src/audio/audioEffectPlayback';
import {
  getDefaultSoundPreferences,
  loadSoundPreferences,
  saveSoundPreferences,
  serializeToggle,
  shouldPlayBackgroundMusic,
  shouldPlaySoundEffect,
  STORAGE_KEY_MUSIC_ENABLED,
  STORAGE_KEY_SFX_ENABLED,
  toggleMusicPreference,
  toggleSfxPreference,
  type AudioPlaybackContext,
  type SoundAssetAvailability,
  type SoundPreferences,
  type SoundSettingsStorage,
  type SoundEffectName,
} from '../src/audio/soundSettings';

const NO_ASSETS: SoundAssetAvailability = { music: false, sfx: false };
const WITH_ASSETS: SoundAssetAvailability = { music: true, sfx: true };
const ALL_ON: SoundPreferences = { musicEnabled: true, sfxEnabled: true };
const ALL_OFF: SoundPreferences = { musicEnabled: false, sfxEnabled: false };

const HOME: AudioPlaybackContext = { screen: 'home', phase: 'READY', appActive: true };
const RUNNING: AudioPlaybackContext = { screen: 'game', phase: 'RUNNING', appActive: true };

function createMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  const storage: SoundSettingsStorage = {
    getItem: async (key) => (data.has(key) ? (data.get(key) as string) : null),
    setItem: async (key, value) => {
      data.set(key, value);
    },
  };
  return { storage, data };
}

function createFailingStorage(): SoundSettingsStorage {
  return {
    getItem: async () => {
      throw new Error('read failed');
    },
    setItem: async () => {
      throw new Error('write failed');
    },
  };
}

function createMockAdapter() {
  const calls: string[] = [];
  const adapter: AudioPlaybackAdapter = {
    prepareEffects: () => calls.push('prepareEffects'),
    playMusic: () => calls.push('playMusic'),
    pauseMusic: () => calls.push('pauseMusic'),
    playEffect: (effect) => calls.push(`effect:${effect}`),
    cancelGameEffects: () => calls.push('cancelGameEffects'),
    cancelActiveGameplayEffects: () => calls.push('cancelActiveGameplayEffects'),
    pauseEffects: () => calls.push('pauseEffects'),
    releaseAll: () => calls.push('releaseAll'),
  };
  return { adapter, calls };
}

function createThrowingAdapter(): AudioPlaybackAdapter {
  return {
    prepareEffects: () => {
      throw new Error('native prepare failed');
    },
    playMusic: () => {
      throw new Error('native playback failed');
    },
    pauseMusic: () => {
      throw new Error('native pause failed');
    },
    playEffect: () => {
      throw new Error('native effect failed');
    },
    cancelGameEffects: () => {
      throw new Error('native gameplay effect cancel failed');
    },
    cancelActiveGameplayEffects: () => {
      throw new Error('native active gameplay effect cancel failed');
    },
    pauseEffects: () => {
      throw new Error('native effect pause failed');
    },
    releaseAll: () => {
      throw new Error('native release failed');
    },
  };
}

class MockEffectPlayer implements ReusableAudioEffectPlayer {
  isLoaded = false;
  playing = false;
  playCount = 0;
  pauseCount = 0;
  seekCount = 0;
  removeCount = 0;
  failSeek = false;
  private readonly listeners = new Set<(status: AudioEffectPlaybackStatus) => void>();

  seekTo(): Promise<void> {
    this.seekCount += 1;
    if (this.failSeek) {
      return Promise.reject(new Error('seek failed'));
    }
    return Promise.resolve();
  }

  play(): void {
    this.playCount += 1;
    this.playing = true;
    this.emit({
      isLoaded: true,
      playing: true,
      didJustFinish: false,
      isBuffering: false,
      error: null,
    });
  }

  pause(): void {
    this.pauseCount += 1;
    this.playing = false;
    this.emit({
      isLoaded: this.isLoaded,
      playing: false,
      didJustFinish: false,
      isBuffering: false,
      error: null,
    });
  }

  addPlaybackStatusListener(
    listener: (status: AudioEffectPlaybackStatus) => void,
  ): { remove(): void } {
    this.listeners.add(listener);
    return { remove: () => this.listeners.delete(listener) };
  }

  remove(): void {
    this.removeCount += 1;
  }

  load(): void {
    this.isLoaded = true;
    this.emit({
      isLoaded: true,
      playing: false,
      didJustFinish: false,
      isBuffering: false,
      error: null,
    });
  }

  finish(): void {
    this.playing = false;
    this.emit({
      isLoaded: true,
      playing: false,
      didJustFinish: true,
      isBuffering: false,
      error: null,
    });
  }

  private emit(status: AudioEffectPlaybackStatus): void {
    for (const listener of this.listeners) {
      listener(status);
    }
  }
}

function createEffectPlayers() {
  const players = new Map<SoundEffectName, MockEffectPlayer[]>();
  const creations = new Map<SoundEffectName, number>();
  const playback = new RealtimeSoundEffectPlayers(
    (effect) => {
      const player = new MockEffectPlayer();
      const effectPlayers = players.get(effect) ?? [];
      effectPlayers.push(player);
      players.set(effect, effectPlayers);
      creations.set(effect, (creations.get(effect) ?? 0) + 1);
      return player;
    },
    () => undefined,
  );
  playback.prepare();
  return { playback, players, creations };
}

async function settleAudioCommands() {
  await Promise.resolve();
  await Promise.resolve();
}

function loadEffectPlayers(
  players: Map<SoundEffectName, MockEffectPlayer[]>,
  effect: SoundEffectName,
): MockEffectPlayer[] {
  const effectPlayers = players.get(effect) ?? [];
  effectPlayers.forEach((player) => player.load());
  return effectPlayers;
}

function createEffectTestController(
  playback: RealtimeSoundEffectPlayers,
  initialContext: AudioPlaybackContext = RUNNING,
  preferences: SoundPreferences = ALL_ON,
) {
  const adapter: AudioPlaybackAdapter = {
    prepareEffects: () => playback.prepare(),
    playMusic: () => undefined,
    pauseMusic: () => undefined,
    playEffect: (effect) => playback.play(effect),
    cancelGameEffects: () => playback.cancelGameplayEffects(),
    cancelActiveGameplayEffects: () => playback.cancelMovementEffects(),
    pauseEffects: () => playback.pauseAll(),
    releaseAll: () => playback.dispose(),
  };
  return new AudioPlaybackController(adapter, WITH_ASSETS, preferences, initialContext);
}

function verifyMusicDefault() {
  return (
    getDefaultSoundPreferences(NO_ASSETS).musicEnabled === false &&
    getDefaultSoundPreferences(WITH_ASSETS).musicEnabled === true
  );
}

function verifySfxDefault() {
  return (
    getDefaultSoundPreferences(NO_ASSETS).sfxEnabled === false &&
    getDefaultSoundPreferences(WITH_ASSETS).sfxEnabled === true
  );
}

async function verifyMusicPersistence() {
  const { storage, data } = createMemoryStorage();
  await saveSoundPreferences(storage, { musicEnabled: true, sfxEnabled: false });
  const loaded = await loadSoundPreferences(storage, NO_ASSETS);
  return (
    loaded.musicEnabled === true &&
    loaded.sfxEnabled === false &&
    data.get(STORAGE_KEY_MUSIC_ENABLED) === 'true' &&
    data.get(STORAGE_KEY_SFX_ENABLED) === 'false'
  );
}

async function verifySfxPersistence() {
  const { storage, data } = createMemoryStorage();
  await saveSoundPreferences(storage, { musicEnabled: false, sfxEnabled: true });
  const loaded = await loadSoundPreferences(storage, NO_ASSETS);
  return (
    loaded.musicEnabled === false &&
    loaded.sfxEnabled === true &&
    data.get(STORAGE_KEY_MUSIC_ENABLED) === 'false' &&
    data.get(STORAGE_KEY_SFX_ENABLED) === 'true'
  );
}

async function verifyIndependentToggles() {
  const musicOnly = toggleMusicPreference(ALL_ON);
  const sfxOnly = toggleSfxPreference(ALL_ON);

  const { storage } = createMemoryStorage();
  await saveSoundPreferences(storage, musicOnly);
  const musicLoaded = await loadSoundPreferences(storage, NO_ASSETS);

  await saveSoundPreferences(storage, sfxOnly);
  const sfxLoaded = await loadSoundPreferences(storage, NO_ASSETS);

  return (
    musicOnly.musicEnabled === false &&
    musicOnly.sfxEnabled === true &&
    sfxOnly.musicEnabled === true &&
    sfxOnly.sfxEnabled === false &&
    musicLoaded.musicEnabled === false &&
    musicLoaded.sfxEnabled === true &&
    sfxLoaded.musicEnabled === true &&
    sfxLoaded.sfxEnabled === false
  );
}

function verifyMusicDisabledNoPlayback() {
  const { adapter, calls } = createMockAdapter();
  const controller = new AudioPlaybackController(
    adapter,
    WITH_ASSETS,
    { musicEnabled: false, sfxEnabled: true },
    RUNNING,
  );
  controller.setContext(RUNNING);
  return calls.length === 0 && !controller.isMusicActive();
}

function verifySfxDisabledNoEffects() {
  const { adapter, calls } = createMockAdapter();
  const controller = new AudioPlaybackController(
    adapter,
    WITH_ASSETS,
    { musicEnabled: true, sfxEnabled: false },
    RUNNING,
  );
  controller.setContext(RUNNING);
  controller.playEffect('coin');
  controller.playEffect('collision');
  return !calls.some((call) => call.startsWith('effect:')) && calls.includes('playMusic');
}

function verifyPauseStopsMusic() {
  const { adapter, calls } = createMockAdapter();
  const controller = new AudioPlaybackController(adapter, WITH_ASSETS, ALL_ON, RUNNING);

  controller.setContext(RUNNING);
  const started = calls.filter((call) => call === 'playMusic').length === 1;

  controller.setContext({ ...RUNNING, phase: 'PAUSED' });
  const paused =
    calls.filter((call) => call === 'pauseMusic').length === 1 &&
    controller.isMusicActive() === false;

  controller.setContext({ ...RUNNING, phase: 'COLLIDED' });
  controller.setContext({ ...RUNNING, phase: 'GAME_OVER' });

  return started && paused && controller.isMusicActive() === false;
}

function verifyResumeMusicOnlyWhenEnabled() {
  const { adapter, calls } = createMockAdapter();
  const controller = new AudioPlaybackController(adapter, WITH_ASSETS, ALL_ON, RUNNING);

  controller.setContext(RUNNING);
  controller.setContext({ ...RUNNING, phase: 'PAUSED' });
  controller.setContext(RUNNING);
  const resumed = calls.filter((call) => call === 'playMusic').length === 2;

  controller.setPreferences({ musicEnabled: false, sfxEnabled: true });
  controller.setContext({ ...RUNNING, phase: 'PAUSED' });
  controller.setContext(RUNNING);
  const stayedSilent =
    calls.filter((call) => call === 'playMusic').length === 2 &&
    controller.isMusicActive() === false;

  controller.setPreferences(ALL_ON);
  const restored = calls.filter((call) => call === 'playMusic').length === 3;

  return resumed && stayedSilent && restored;
}

function verifyBackgroundStopsMusicAndEffects() {
  const { adapter, calls } = createMockAdapter();
  const controller = new AudioPlaybackController(adapter, WITH_ASSETS, ALL_ON, RUNNING);

  controller.setContext(RUNNING);
  controller.setContext({ ...RUNNING, appActive: false });
  controller.playEffect('coin');

  const pausedOnBackground =
    calls.filter((call) => call === 'pauseMusic').length === 1 &&
    calls.filter((call) => call === 'pauseEffects').length === 1 &&
    !calls.some((call) => call.startsWith('effect:'));

  controller.setContext(RUNNING);
  const resumed = calls.filter((call) => call === 'playMusic').length === 2;

  return pausedOnBackground && resumed;
}

function verifyMusicToggleStopsAndRestoresImmediately() {
  const { adapter, calls } = createMockAdapter();
  const controller = new AudioPlaybackController(adapter, WITH_ASSETS, ALL_ON, RUNNING);

  controller.setContext(RUNNING);
  controller.setPreferences({ musicEnabled: false, sfxEnabled: true });
  const stoppedImmediately =
    calls.filter((call) => call === 'pauseMusic').length === 1 &&
    controller.isMusicActive() === false;

  controller.setPreferences(ALL_ON);
  const restoredWithoutDuplicate =
    calls.filter((call) => call === 'playMusic').length === 2 &&
    controller.isMusicActive();

  return stoppedImmediately && restoredWithoutDuplicate;
}

async function verifyMissingAssetsAreSafe() {
  const { adapter, calls } = createMockAdapter();
  const controller = new AudioPlaybackController(adapter, NO_ASSETS, ALL_ON, RUNNING);

  controller.setContext(RUNNING);
  controller.playEffect('coin');
  controller.playEffect('gameOver');

  const noPlayback = calls.length === 0 && !controller.isMusicActive();
  const loaded = await loadSoundPreferences(createFailingStorage(), NO_ASSETS);
  const saved = await saveSoundPreferences(createFailingStorage(), ALL_ON);
  const safeDefaults =
    loaded.musicEnabled === false && loaded.sfxEnabled === false && saved === undefined;

  const throwingController = new AudioPlaybackController(
    createThrowingAdapter(),
    WITH_ASSETS,
    ALL_ON,
    RUNNING,
  );
  let threw = false;
  try {
    throwingController.setContext(RUNNING);
    throwingController.playEffect('coin');
    throwingController.dispose();
  } catch {
    threw = true;
  }

  return noPlayback && safeDefaults && threw === false;
}

function verifyDisposeCleansUp() {
  const { adapter, calls } = createMockAdapter();
  const controller = new AudioPlaybackController(adapter, WITH_ASSETS, ALL_ON, RUNNING);

  controller.setContext(RUNNING);
  const played = calls.includes('playMusic');

  controller.dispose();
  controller.dispose();
  controller.playEffect('coin');
  controller.setContext(RUNNING);

  const releasedOnce = calls.filter((call) => call === 'releaseAll').length === 1;
  const silentAfterDispose = !calls.some((call) => call.startsWith('effect:'));

  return played && releasedOnce && silentAfterDispose && controller.isMusicActive() === false;
}

async function verifyRapidCoinPlaybackIsBoundedAndImmediate() {
  const { playback, players, creations } = createEffectPlayers();
  const coinVoices = loadEffectPlayers(players, 'coin');

  for (let index = 0; index < 10; index += 1) {
    playback.play('coin');
    await settleAudioCommands();
  }

  const totalPlays = coinVoices.reduce((total, player) => total + player.playCount, 0);
  const voiceLimit = SOUND_EFFECT_VOICE_LIMITS.coin;
  const bounded = creations.get('coin') === voiceLimit && coinVoices.length === voiceLimit;
  const immediate = totalPlays === 10 && coinVoices.every((player) => player.playCount > 0);
  const overlapping = coinVoices.every((player) => player.playing);
  playback.dispose();
  return bounded && immediate && overlapping;
}

async function verifyBusyPoolReclaimsOldestWithoutQueueing() {
  const { playback, players, creations } = createEffectPlayers();
  const coinVoices = loadEffectPlayers(players, 'coin');
  for (let index = 0; index < coinVoices.length; index += 1) {
    playback.play('coin');
    await settleAudioCommands();
  }

  const oldest = coinVoices[0];
  if (oldest === undefined) {
    return false;
  }
  playback.play('coin');
  await settleAudioCommands();
  const reclaimedOldest = oldest.playCount === 2 && oldest.pauseCount === 1;

  coinVoices.forEach((player) => player.finish());
  await settleAudioCommands();
  const noDeferredReplay = coinVoices.reduce((total, player) => total + player.playCount, 0) === 4;
  const bounded = creations.get('coin') === SOUND_EFFECT_VOICE_LIMITS.coin;
  playback.dispose();
  return reclaimedOldest && noDeferredReplay && bounded;
}

async function verifyCloselySpacedCoinAndJumpOverlap() {
  const { playback, players } = createEffectPlayers();
  const coins = loadEffectPlayers(players, 'coin');
  const jumps = loadEffectPlayers(players, 'jump');
  playback.play('coin');
  playback.play('coin');
  playback.play('jump');
  await settleAudioCommands();

  const simultaneous =
    coins[0]?.playing === true &&
    coins[1]?.playing === true &&
    jumps[0]?.playing === true;
  const independent =
    coins[0]?.pauseCount === 0 &&
    coins[1]?.pauseCount === 0 &&
    jumps[0]?.pauseCount === 0;
  playback.dispose();
  return simultaneous && independent;
}

async function verifyUnreadyRequestsAreDiscarded() {
  const { playback, players } = createEffectPlayers();
  const coinVoices = players.get('coin') ?? [];
  playback.play('coin');
  await settleAudioCommands();
  coinVoices.forEach((player) => player.load());
  playback.play('coin');
  await settleAudioCommands();

  const noQueuedRequest = coinVoices.reduce((total, player) => total + player.playCount, 0) === 1;
  playback.dispose();
  return noQueuedRequest;
}

async function verifyPlaybackFailureIsContained() {
  const errors: unknown[] = [];
  const players: MockEffectPlayer[] = [];
  const playback = new RealtimeSoundEffectPlayers(
    () => {
      const player = new MockEffectPlayer();
      player.failSeek = true;
      players.push(player);
      return player;
    },
    (_effect, error) => errors.push(error),
  );

  playback.prepare();
  const coinPlayers = players.slice(0, SOUND_EFFECT_VOICE_LIMITS.coin);
  const player = coinPlayers[0];
  if (player === undefined) {
    return false;
  }
  player.load();
  playback.play('coin');
  await settleAudioCommands();
  const failureContained = errors.length === 1 && player.playCount === 0;
  player.failSeek = false;
  playback.play('coin');
  await settleAudioCommands();
  const retriedOnSamePlayer = player.playCount === 1;
  playback.dispose();
  return failureContained && retriedOnSamePlayer && player.removeCount === 1;
}

async function verifyIndependentEffectPlayback() {
  const { playback, players } = createEffectPlayers();
  loadEffectPlayers(players, 'coin');
  loadEffectPlayers(players, 'jump');
  playback.play('coin');
  playback.play('jump');
  const coin = players.get('coin')?.[0];
  const jump = players.get('jump')?.[0];
  if (coin === undefined || jump === undefined) {
    return false;
  }

  coin.load();
  jump.load();
  await settleAudioCommands();
  const bothStarted = coin.playing && jump.playing;
  coin.finish();

  const independent = bothStarted && !coin.playing && jump.playing;
  playback.dispose();
  return independent;
}

async function verifyPauseResumeEffectPlayback() {
  const { playback, players } = createEffectPlayers();
  const controller = createEffectTestController(playback);
  const coinVoices = loadEffectPlayers(players, 'coin');
  controller.setGameSession(77);
  controller.playGameplayEffect('coin', 77);
  await settleAudioCommands();
  const player = coinVoices[0];
  if (player === undefined) {
    return false;
  }
  controller.setContext({ ...RUNNING, phase: 'PAUSED' });
  controller.playGameplayEffect('jump', 77);
  const pausedAndBlocked = player.pauseCount === 1 && (players.get('jump')?.[0]?.playCount ?? 0) === 0;
  controller.setContext(RUNNING);
  controller.playGameplayEffect('coin', 77);
  await settleAudioCommands();

  const resumedForNewEvent = player.playCount === 2;
  controller.dispose();
  return pausedAndBlocked && resumedForNewEvent;
}

async function verifyBackgroundForegroundEffectPlayback() {
  const { playback, players } = createEffectPlayers();
  const controller = createEffectTestController(playback);
  const coinVoices = loadEffectPlayers(players, 'coin');
  controller.setGameSession(77);
  controller.playGameplayEffect('coin', 77);
  await settleAudioCommands();
  const player = coinVoices[0];
  if (player === undefined) {
    return false;
  }
  controller.setContext({ ...RUNNING, appActive: false });
  controller.playGameplayEffect('coin', 77);
  const stoppedInBackground = player.pauseCount === 1 && player.playCount === 1;
  controller.setContext(RUNNING);
  controller.playGameplayEffect('coin', 77);
  await settleAudioCommands();

  const playedAfterForeground = player.playCount === 2;
  controller.dispose();
  return stoppedInBackground && playedAfterForeground;
}

async function verifySfxToggleStopsActiveEffects() {
  const { playback, players } = createEffectPlayers();
  const controller = createEffectTestController(playback);
  const coinVoices = loadEffectPlayers(players, 'coin');
  controller.setGameSession(77);
  controller.playGameplayEffect('coin', 77);
  await settleAudioCommands();
  const player = coinVoices[0];
  if (player === undefined) {
    return false;
  }
  controller.setPreferences({ musicEnabled: true, sfxEnabled: false });
  controller.playGameplayEffect('coin', 77);
  const stoppedAndBlocked = player.pauseCount === 1 && player.playCount === 1;
  controller.setPreferences(ALL_ON);
  controller.playGameplayEffect('coin', 77);
  await settleAudioCommands();

  const restoredForNewEvent = player.playCount === 2;
  controller.dispose();
  return stoppedAndBlocked && restoredForNewEvent;
}

async function verifyGameEventsPlayOnlyOncePerSession() {
  const { playback, players } = createEffectPlayers();
  const controller = createEffectTestController(playback);
  loadEffectPlayers(players, 'collision');
  loadEffectPlayers(players, 'gameOver');
  controller.setGameSession(101);
  controller.playGameEventEffect('collision', 101);
  controller.playGameEventEffect('collision', 101);
  await settleAudioCommands();
  controller.playGameEventEffect('gameOver', 101);
  controller.playGameEventEffect('gameOver', 101);
  await settleAudioCommands();
  const collisionPlays = (players.get('collision') ?? []).reduce(
    (total, player) => total + player.playCount,
    0,
  );
  const gameOverPlays = (players.get('gameOver') ?? []).reduce(
    (total, player) => total + player.playCount,
    0,
  );
  controller.dispose();
  return collisionPlays === 1 && gameOverPlays === 1;
}

async function verifyGameOverCancelsGameplayAndRestartDropsStaleEvents() {
  const { playback, players } = createEffectPlayers();
  const controller = createEffectTestController(playback);
  const coinVoices = loadEffectPlayers(players, 'coin');
  const jumpVoices = loadEffectPlayers(players, 'jump');
  const slideVoices = loadEffectPlayers(players, 'slide');
  loadEffectPlayers(players, 'collision');
  loadEffectPlayers(players, 'gameOver');
  controller.setGameSession(101);
  controller.playGameplayEffect('coin', 101);
  controller.playGameplayEffect('jump', 101);
  controller.playGameplayEffect('slide', 101);
  await settleAudioCommands();

  controller.playGameEventEffect('collision', 101);
  controller.updateGameAudioPhase('GAME_OVER', 101);
  controller.playGameEventEffect('gameOver', 101);
  await settleAudioCommands();
  const movementStopped = [...coinVoices, ...jumpVoices, ...slideVoices].every(
    (player) => player.playCount === 0 || player.pauseCount > 0,
  );
  const terminalSoundsStarted =
    (players.get('collision')?.[0]?.playCount ?? 0) === 1 &&
    (players.get('gameOver')?.[0]?.playCount ?? 0) === 1;

  const previousTotalPlays = [...coinVoices, ...jumpVoices, ...slideVoices].reduce(
    (total, player) => total + player.playCount,
    0,
  );
  controller.setGameSession(102);
  controller.setContext(RUNNING);
  controller.playGameplayEffect('coin', 101);
  controller.updateGameAudioPhase('GAME_OVER', 101);
  await settleAudioCommands();
  const staleSessionDropped =
    [...coinVoices, ...jumpVoices, ...slideVoices].reduce(
      (total, player) => total + player.playCount,
      0,
    ) === previousTotalPlays;

  controller.dispose();
  return movementStopped && terminalSoundsStarted && staleSessionDropped;
}

function verifyMissingEffectAssetIsSafe() {
  const createAttempts = new Map<SoundEffectName, number>();
  const playback = new RealtimeSoundEffectPlayers(
    (effect) => {
      createAttempts.set(effect, (createAttempts.get(effect) ?? 0) + 1);
      return null;
    },
    () => undefined,
  );
  playback.prepare();
  playback.play('coin');
  playback.play('coin');
  playback.dispose();
  return createAttempts.get('coin') === 1;
}

function verifyPurePlaybackRules() {
  return (
    shouldPlayBackgroundMusic(HOME, ALL_ON, WITH_ASSETS) === true &&
    shouldPlayBackgroundMusic(RUNNING, ALL_ON, WITH_ASSETS) === true &&
    shouldPlayBackgroundMusic({ ...RUNNING, phase: 'PAUSED' }, ALL_ON, WITH_ASSETS) === false &&
    shouldPlayBackgroundMusic({ ...RUNNING, phase: 'GAME_OVER' }, ALL_ON, WITH_ASSETS) === false &&
    shouldPlayBackgroundMusic(HOME, ALL_OFF, WITH_ASSETS) === false &&
    shouldPlayBackgroundMusic(RUNNING, ALL_ON, NO_ASSETS) === false &&
    shouldPlayBackgroundMusic({ ...RUNNING, appActive: false }, ALL_ON, WITH_ASSETS) === false &&
    shouldPlaySoundEffect(RUNNING, { sfxEnabled: true }, { sfx: true }) === true &&
    shouldPlaySoundEffect(RUNNING, { sfxEnabled: false }, { sfx: true }) === false &&
    shouldPlaySoundEffect(RUNNING, { sfxEnabled: true }, { sfx: false }) === false &&
    shouldPlaySoundEffect({ appActive: false }, { sfxEnabled: true }, { sfx: true }) === false
  );
}

function verifySerialization() {
  return serializeToggle(true) === 'true' && serializeToggle(false) === 'false';
}

const cases: Array<[string, boolean | Promise<boolean>]> = [
  ['music defaults off without an asset and on with one', verifyMusicDefault()],
  ['SFX defaults off without assets and on with them', verifySfxDefault()],
  ['music preference persists', verifyMusicPersistence()],
  ['SFX preference persists', verifySfxPersistence()],
  ['music and SFX toggles are independent', verifyIndependentToggles()],
  ['music disabled means no music playback', verifyMusicDisabledNoPlayback()],
  ['SFX disabled means no effects', verifySfxDisabledNoEffects()],
  ['pause/collision/game over stop background music', verifyPauseStopsMusic()],
  ['resume restores music only when enabled', verifyResumeMusicOnlyWhenEnabled()],
  ['music toggle stops and restores playback immediately', verifyMusicToggleStopsAndRestoresImmediately()],
  ['backgrounding stops music and blocks effects', verifyBackgroundStopsMusicAndEffects()],
  ['missing assets and storage/audio failures are safe', verifyMissingAssetsAreSafe()],
  ['dispose releases audio and blocks later playback', verifyDisposeCleansUp()],
  ['ten rapid coin requests play immediately through a bounded voice pool', verifyRapidCoinPlaybackIsBoundedAndImmediate()],
  ['busy coin voices reclaim the oldest voice without queueing', verifyBusyPoolReclaimsOldestWithoutQueueing()],
  ['closely spaced coins and jumps overlap independently', verifyCloselySpacedCoinAndJumpOverlap()],
  ['requests received before player readiness are discarded', verifyUnreadyRequestsAreDiscarded()],
  ['native seek failures are contained and retried on the same player', verifyPlaybackFailureIsContained()],
  ['independent effects do not interrupt one another', verifyIndependentEffectPlayback()],
  ['pause cancels active effects and resume accepts only new events', verifyPauseResumeEffectPlayback()],
  ['backgrounding blocks effects and foreground accepts new effects', verifyBackgroundForegroundEffectPlayback()],
  ['disabling SFX stops playback and re-enabling accepts new effects', verifySfxToggleStopsActiveEffects()],
  ['collision and game-over sounds are guarded once per session', verifyGameEventsPlayOnlyOncePerSession()],
  ['game over cancels movement effects and restart drops stale sessions', verifyGameOverCancelsGameplayAndRestartDropsStaleEvents()],
  ['missing individual effects do not create repeated players', verifyMissingEffectAssetIsSafe()],
  ['pure playback rules match the lifecycle table', verifyPurePlaybackRules()],
  ['stored toggles serialize as true/false', verifySerialization()],
];

async function main() {
  let failed = 0;

  for (const [name, result] of cases) {
    const ok = await result;
    console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
    if (!ok) {
      failed += 1;
    }
  }

  if (failed > 0) {
    throw new Error(`${failed} audio verification(s) failed`);
  }
}

void main();
