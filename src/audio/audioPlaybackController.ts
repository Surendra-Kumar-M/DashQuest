import {
  shouldPlayBackgroundMusic,
  shouldPlaySoundEffect,
  type AudioPlaybackContext,
  type SoundAssetAvailability,
  type SoundEffectName,
  type SoundPreferences,
} from './soundSettings';
import {
  SessionSoundEffectGate,
  type GameplaySoundEffectName,
  type OneShotGameSoundEffect,
} from './audioEffectPlayback';

/** Thin playback surface so the controller can be verified without native modules. */
export interface AudioPlaybackAdapter {
  prepareEffects(): void;
  playMusic(): void;
  pauseMusic(): void;
  playEffect(effect: SoundEffectName): void;
  cancelGameEffects(): void;
  cancelActiveGameplayEffects(): void;
  pauseEffects(): void;
  releaseAll(): void;
}

/**
 * Owns playback intent only. It never touches gameplay state and never creates
 * a player itself, so the native adapter can reuse one player per source.
 */
export class AudioPlaybackController {
  private preferences: SoundPreferences;
  private context: AudioPlaybackContext;
  private readonly availability: SoundAssetAvailability;
  private readonly adapter: AudioPlaybackAdapter;
  private readonly gameEventGate = new SessionSoundEffectGate();
  private musicActive = false;
  private disposed = false;
  private gameSessionId: number | null = null;

  constructor(
    adapter: AudioPlaybackAdapter,
    availability: SoundAssetAvailability,
    preferences: SoundPreferences,
    context: AudioPlaybackContext,
  ) {
    this.adapter = adapter;
    this.availability = availability;
    this.preferences = preferences;
    this.context = context;
  }

  setPreferences(preferences: SoundPreferences): void {
    if (this.disposed) {
      return;
    }
    const soundEffectsWereEnabled = this.preferences.sfxEnabled;
    this.preferences = preferences;
    if (soundEffectsWereEnabled && !preferences.sfxEnabled) {
      this.safeInvoke(() => this.adapter.pauseEffects());
    }
    this.syncMusic();
  }

  prepareEffects(): void {
    if (!this.disposed) {
      this.safeInvoke(() => this.adapter.prepareEffects());
    }
  }

  setGameSession(sessionId: number): void {
    if (this.disposed || this.gameSessionId === sessionId) {
      return;
    }
    this.gameSessionId = sessionId;
    this.cancelGameEffects();
  }

  playGameplayEffect(effect: GameplaySoundEffectName, sessionId: number): void {
    if (sessionId === this.gameSessionId) {
      this.playEffect(effect);
    }
  }

  playGameEventEffect(effect: OneShotGameSoundEffect, sessionId: number): void {
    if (this.disposed || sessionId !== this.gameSessionId) {
      return;
    }
    if (!this.gameEventGate.shouldPlay(effect, sessionId)) {
      return;
    }

    this.setContext({
      ...this.context,
      screen: 'game',
      phase: effect === 'collision' ? 'COLLIDED' : 'GAME_OVER',
    });
    this.playEffect(effect);
  }

  updateGameAudioPhase(phase: 'COLLIDED' | 'GAME_OVER', sessionId: number): void {
    if (sessionId !== this.gameSessionId) {
      return;
    }
    this.setContext({ ...this.context, screen: 'game', phase });
  }

  setContext(context: AudioPlaybackContext): void {
    if (this.disposed) {
      return;
    }
    const appWasActive = this.context.appActive;
    const isPaused = context.screen === 'game' && context.phase === 'PAUSED';
    const enteringPaused =
      isPaused && !(this.context.screen === 'game' && this.context.phase === 'PAUSED');
    const isLeavingGameplay = this.context.screen === 'game' && context.screen === 'home';
    const enteringTerminalPhase =
      context.screen === 'game' &&
      (context.phase === 'COLLIDED' || context.phase === 'GAME_OVER') &&
      !(this.context.screen === 'game' && this.context.phase === context.phase);
    this.context = context;
    if (
      (appWasActive && !context.appActive) ||
      enteringPaused ||
      isLeavingGameplay
    ) {
      this.safeInvoke(() => this.adapter.pauseEffects());
    } else if (enteringTerminalPhase) {
      this.safeInvoke(() => this.adapter.cancelActiveGameplayEffects());
    }
    this.syncMusic();
  }

  playEffect(effect: SoundEffectName): void {
    if (this.disposed) {
      return;
    }
    if (!shouldPlaySoundEffect(this.context, this.preferences, this.availability)) {
      return;
    }
    if (!this.isEffectAllowedInContext(effect)) {
      return;
    }
    this.safeInvoke(() => this.adapter.playEffect(effect));
  }

  cancelGameEffects(): void {
    if (!this.disposed) {
      this.safeInvoke(() => this.adapter.cancelGameEffects());
    }
  }

  isMusicActive(): boolean {
    return this.musicActive;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.musicActive = false;
    this.safeInvoke(() => this.adapter.releaseAll());
  }

  private syncMusic(): boolean {
    if (this.disposed) {
      return false;
    }

    const shouldPlay = shouldPlayBackgroundMusic(
      this.context,
      this.preferences,
      this.availability,
    );

    if (shouldPlay && !this.musicActive) {
      const started = this.safeInvoke(() => this.adapter.playMusic());
      this.musicActive = started;
      return started;
    }

    if (!shouldPlay && this.musicActive) {
      this.musicActive = false;
      this.safeInvoke(() => this.adapter.pauseMusic());
    }

    return this.musicActive;
  }

  private isEffectAllowedInContext(effect: SoundEffectName): boolean {
    if (effect === 'ui') {
      return true;
    }

    if (this.context.screen !== 'game') {
      return false;
    }

    if (effect === 'collision') {
      return this.context.phase === 'COLLIDED';
    }

    if (effect === 'gameOver') {
      return this.context.phase === 'GAME_OVER';
    }

    return this.context.phase === 'READY' || this.context.phase === 'RUNNING';
  }

  /** Audio failures are contained; gameplay must keep running. */
  private safeInvoke(action: () => void): boolean {
    try {
      action();
      return true;
    } catch (error) {
      console.warn('Audio playback operation failed.', error);
      return false;
    }
  }
}
