import type { SoundEffectName } from './soundSettings';

export type GameplaySoundEffectName = 'coin' | 'jump' | 'slide';
export type OneShotGameSoundEffect = 'collision' | 'gameOver';

export interface AudioEffectPlaybackStatus {
  isLoaded: boolean;
  playing: boolean;
  didJustFinish: boolean;
  isBuffering: boolean;
  error: string | null;
}

export interface ReusableAudioEffectPlayer {
  readonly isLoaded: boolean;
  readonly playing: boolean;
  seekTo(seconds: number): Promise<void>;
  play(): void;
  pause(): void;
  addPlaybackStatusListener(
    listener: (status: AudioEffectPlaybackStatus) => void,
  ): { remove(): void };
  remove(): void;
}

type AudioEffectPlayerFactory = (
  effect: SoundEffectName,
) => ReusableAudioEffectPlayer | null;

interface EffectVoice {
  player: ReusableAudioEffectPlayer;
  subscription: { remove(): void };
  loaded: boolean;
  starting: boolean;
  active: boolean;
  playbackConfirmed: boolean;
  generation: number;
  lastUsed: number;
  failed: boolean;
}

export const SOUND_EFFECT_VOICE_LIMITS: Readonly<Record<SoundEffectName, number>> = {
  coin: 3,
  jump: 2,
  slide: 2,
  collision: 1,
  gameOver: 1,
  ui: 1,
};

const SOUND_EFFECTS: readonly SoundEffectName[] = [
  'coin',
  'jump',
  'slide',
  'collision',
  'gameOver',
  'ui',
];

const GAMEPLAY_EFFECTS: readonly SoundEffectName[] = [
  'coin',
  'jump',
  'slide',
  'collision',
  'gameOver',
];
const MOVEMENT_EFFECTS: readonly SoundEffectName[] = ['coin', 'jump', 'slide'];

const MAX_REMEMBERED_SESSIONS = 8;

export class RealtimeSoundEffectPlayers {
  private readonly voices = new Map<SoundEffectName, EffectVoice[]>();
  private readonly unavailableEffects = new Set<SoundEffectName>();
  private readonly reportedErrors = new Set<SoundEffectName>();
  private readonly createPlayer: AudioEffectPlayerFactory;
  private readonly reportError: (effect: SoundEffectName, error: unknown) => void;
  private sequence = 0;
  private disposed = false;

  constructor(
    createPlayer: AudioEffectPlayerFactory,
    reportError: (effect: SoundEffectName, error: unknown) => void,
  ) {
    this.createPlayer = createPlayer;
    this.reportError = reportError;
    for (const effect of SOUND_EFFECTS) {
      this.voices.set(effect, []);
    }
  }

  prepare(): void {
    if (this.disposed) {
      return;
    }

    for (const effect of SOUND_EFFECTS) {
      const effectVoices = this.voices.get(effect);
      if (effectVoices === undefined || this.unavailableEffects.has(effect)) {
        continue;
      }

      while (effectVoices.length < SOUND_EFFECT_VOICE_LIMITS[effect]) {
        const voice = this.createVoice(effect);
        if (voice === null) {
          break;
        }
        effectVoices.push(voice);
      }
    }
  }

  play(effect: SoundEffectName): void {
    if (this.disposed) {
      return;
    }

    const effectVoices = this.voices.get(effect);
    if (effectVoices === undefined) {
      return;
    }

    const freeVoice = effectVoices.find((voice) => this.isReadyAndFree(voice));
    if (freeVoice !== undefined) {
      this.startVoice(effect, freeVoice);
      return;
    }

    const oldestBusyVoice = this.findOldestBusyVoice(effectVoices);
    if (oldestBusyVoice === null || !this.stopVoice(effect, oldestBusyVoice)) {
      return;
    }

    this.startVoice(effect, oldestBusyVoice);
  }

  cancelGameplayEffects(): void {
    for (const effect of GAMEPLAY_EFFECTS) {
      this.cancelEffect(effect);
    }
  }

  cancelMovementEffects(): void {
    for (const effect of MOVEMENT_EFFECTS) {
      this.cancelEffect(effect);
    }
  }

  pauseAll(): void {
    for (const effect of SOUND_EFFECTS) {
      this.cancelEffect(effect);
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    for (const [effect, effectVoices] of this.voices) {
      for (const voice of effectVoices) {
        this.stopVoice(effect, voice);
        try {
          voice.subscription.remove();
        } catch (error) {
          this.reportErrorOnce(effect, error);
        }
        try {
          voice.player.remove();
        } catch (error) {
          this.reportErrorOnce(effect, error);
        }
      }
      effectVoices.length = 0;
    }
    this.unavailableEffects.clear();
  }

  private createVoice(effect: SoundEffectName): EffectVoice | null {
    let player: ReusableAudioEffectPlayer | null = null;
    try {
      player = this.createPlayer(effect);
      if (player === null) {
        this.unavailableEffects.add(effect);
        return null;
      }

      const voice: EffectVoice = {
        player,
        subscription: { remove: () => undefined },
        loaded: player.isLoaded,
        starting: false,
        active: false,
        playbackConfirmed: false,
        generation: 0,
        lastUsed: 0,
        failed: false,
      };
      voice.subscription = player.addPlaybackStatusListener((status) => {
        this.handleStatus(effect, voice, status);
      });
      return voice;
    } catch (error) {
      this.unavailableEffects.add(effect);
      if (player !== null) {
        try {
          player.remove();
        } catch (cleanupError) {
          this.reportErrorOnce(effect, cleanupError);
        }
      }
      this.reportErrorOnce(effect, error);
      return null;
    }
  }

  private handleStatus(
    effect: SoundEffectName,
    voice: EffectVoice,
    status: AudioEffectPlaybackStatus,
  ): void {
    if (this.disposed || voice.failed) {
      return;
    }

    if (status.error !== null) {
      this.failVoice(effect, voice, new Error(status.error));
      return;
    }

    if (status.isLoaded) {
      voice.loaded = true;
    }
    if (status.playing) {
      voice.active = true;
      voice.playbackConfirmed = true;
      return;
    }

    if (status.didJustFinish || (voice.playbackConfirmed && !status.isBuffering)) {
      voice.active = false;
      voice.playbackConfirmed = false;
    }
  }

  private isReadyAndFree(voice: EffectVoice): boolean {
    if (voice.failed || voice.starting || voice.active) {
      return false;
    }

    try {
      if (!voice.loaded && voice.player.isLoaded) {
        voice.loaded = true;
      }
      return voice.loaded && !voice.player.playing;
    } catch {
      return false;
    }
  }

  private findOldestBusyVoice(effectVoices: EffectVoice[]): EffectVoice | null {
    let oldest: EffectVoice | null = null;
    for (const voice of effectVoices) {
      if (voice.failed || voice.starting) {
        continue;
      }
      try {
        if (
          (voice.active || voice.player.playing) &&
          (oldest === null || voice.lastUsed < oldest.lastUsed)
        ) {
          oldest = voice;
        }
      } catch {
        continue;
      }
    }
    return oldest;
  }

  private startVoice(effect: SoundEffectName, voice: EffectVoice): void {
    if (!this.isLoaded(effect, voice)) {
      return;
    }

    const generation = ++voice.generation;
    voice.starting = true;
    voice.active = false;
    voice.playbackConfirmed = false;
    voice.lastUsed = ++this.sequence;

    void (async () => {
      try {
        await voice.player.seekTo(0);
        if (this.disposed || voice.failed || generation !== voice.generation) {
          return;
        }
        if (!this.isLoaded(effect, voice)) {
          return;
        }

        voice.active = true;
        voice.player.play();
      } catch (error) {
        this.handleCommandFailure(effect, voice, error);
      } finally {
        voice.starting = false;
        if (generation !== voice.generation) {
          voice.active = false;
          voice.playbackConfirmed = false;
        }
      }
    })();
  }

  private isLoaded(effect: SoundEffectName, voice: EffectVoice): boolean {
    try {
      voice.loaded = voice.player.isLoaded;
      return voice.loaded;
    } catch (error) {
      this.failVoice(effect, voice, error);
      return false;
    }
  }

  private stopVoice(effect: SoundEffectName, voice: EffectVoice): boolean {
    let isPlaying = voice.active || voice.starting;
    try {
      isPlaying = isPlaying || voice.player.playing;
    } catch (error) {
      this.reportErrorOnce(effect, error);
    }

    voice.generation += 1;
    voice.active = false;
    voice.playbackConfirmed = false;

    if (!isPlaying) {
      return true;
    }

    try {
      voice.player.pause();
      return true;
    } catch (error) {
      this.failVoice(effect, voice, error);
      return false;
    }
  }

  private cancelEffect(effect: SoundEffectName): void {
    const effectVoices = this.voices.get(effect);
    if (effectVoices === undefined) {
      return;
    }
    for (const voice of effectVoices) {
      this.stopVoice(effect, voice);
    }
  }

  private failVoice(effect: SoundEffectName, voice: EffectVoice, error: unknown): void {
    voice.failed = true;
    voice.generation += 1;
    voice.active = false;
    voice.playbackConfirmed = false;
    this.reportErrorOnce(effect, error);

    try {
      if (voice.player.playing) {
        voice.player.pause();
      }
    } catch (pauseError) {
      this.reportErrorOnce(effect, pauseError);
    }
  }

  private handleCommandFailure(
    effect: SoundEffectName,
    voice: EffectVoice,
    error: unknown,
  ): void {
    voice.active = false;
    voice.playbackConfirmed = false;
    this.reportErrorOnce(effect, error);
    try {
      if (voice.player.playing) {
        voice.player.pause();
      }
    } catch (pauseError) {
      this.reportErrorOnce(effect, pauseError);
    }
  }

  private reportErrorOnce(effect: SoundEffectName, error: unknown): void {
    if (this.reportedErrors.has(effect)) {
      return;
    }
    this.reportedErrors.add(effect);
    this.reportError(effect, error);
  }
}

export class SessionSoundEffectGate {
  private readonly playedBySession = new Map<number, Set<OneShotGameSoundEffect>>();

  shouldPlay(effect: OneShotGameSoundEffect, sessionId: number): boolean {
    let played = this.playedBySession.get(sessionId);
    if (played === undefined) {
      if (this.playedBySession.size >= MAX_REMEMBERED_SESSIONS) {
        const oldestSessionId = this.playedBySession.keys().next().value;
        if (oldestSessionId !== undefined) {
          this.playedBySession.delete(oldestSessionId);
        }
      }
      played = new Set<OneShotGameSoundEffect>();
      this.playedBySession.set(sessionId, played);
    }

    if (played.has(effect)) {
      return false;
    }
    played.add(effect);
    return true;
  }
}
