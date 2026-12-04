import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';

import { AUDIO_ASSETS, getSoundAssetAvailability } from './audioAssets';
import {
  AudioPlaybackController,
  type AudioPlaybackAdapter,
} from './audioPlaybackController';
import {
  RealtimeSoundEffectPlayers,
  type AudioEffectPlaybackStatus,
  type GameplaySoundEffectName,
  type ReusableAudioEffectPlayer,
  type OneShotGameSoundEffect,
} from './audioEffectPlayback';
import {
  getDefaultSoundPreferences,
  type AudioPlaybackContext,
  type SoundEffectName,
  type SoundPreferences,
} from './soundSettings';

const INITIAL_CONTEXT: AudioPlaybackContext = {
  screen: 'home',
  phase: 'READY',
  appActive: true,
};

class ExpoAudioAdapter implements AudioPlaybackAdapter {
  private musicPlayer: AudioPlayer | null = null;
  private readonly effectPlayers = new RealtimeSoundEffectPlayers(
    (effect) => this.createEffectPlayer(effect),
    (effect, error) => {
      console.warn(`Failed to play the ${effect} sound effect.`, error);
    },
  );
  private released = false;

  prepareEffects(): void {
    if (!this.released) {
      this.effectPlayers.prepare();
    }
  }

  playMusic(): void {
    if (this.released) {
      return;
    }

    const source = AUDIO_ASSETS.music;
    if (source === null || source === undefined) {
      return;
    }

    if (this.musicPlayer === null) {
      this.musicPlayer = createAudioPlayer(source, {
        updateInterval: 1000,
        keepAudioSessionActive: false,
      });
      this.musicPlayer.loop = true;
      this.musicPlayer.volume = 0.55;
    }

    if (!this.musicPlayer.playing) {
      this.musicPlayer.play();
    }
  }

  pauseMusic(): void {
    if (this.musicPlayer?.playing) {
      this.musicPlayer.pause();
    }
  }

  pauseEffects(): void {
    this.effectPlayers.pauseAll();
  }

  cancelGameEffects(): void {
    this.effectPlayers.cancelGameplayEffects();
  }

  cancelActiveGameplayEffects(): void {
    this.effectPlayers.cancelMovementEffects();
  }

  playEffect(effect: SoundEffectName): void {
    if (this.released) {
      return;
    }

    this.effectPlayers.play(effect);
  }

  releaseAll(): void {
    this.released = true;
    this.effectPlayers.dispose();

    if (this.musicPlayer !== null) {
      this.releasePlayer(this.musicPlayer, 'background music');
    }
    this.musicPlayer = null;
  }

  private createEffectPlayer(effect: SoundEffectName): ReusableAudioEffectPlayer | null {
    const source = AUDIO_ASSETS.effects[effect];
    if (source === null || source === undefined) {
      return null;
    }

    const player = createAudioPlayer(source, {
      updateInterval: 100,
      keepAudioSessionActive: false,
    });

    return {
      get isLoaded() {
        return player.isLoaded;
      },
      get playing() {
        return player.playing;
      },
      seekTo: (seconds) => player.seekTo(seconds),
      play: () => player.play(),
      pause: () => player.pause(),
      addPlaybackStatusListener: (listener) =>
        player.addListener('playbackStatusUpdate', (status) => {
          const playbackStatus: AudioEffectPlaybackStatus = {
            isLoaded: status.isLoaded,
            playing: status.playing,
            didJustFinish: status.didJustFinish,
            isBuffering: status.isBuffering,
            error: status.error,
          };
          listener(playbackStatus);
        }),
      remove: () => player.remove(),
    };
  }

  private releasePlayer(player: AudioPlayer, description: string): void {
    try {
      player.pause();
    } catch (error) {
      console.warn(`Failed to pause ${description} during cleanup.`, error);
    }

    try {
      player.remove();
    } catch (error) {
      console.warn(`Failed to release ${description} during cleanup.`, error);
    }
  }
}

class AudioService {
  private readonly availability = getSoundAssetAvailability();
  private preferences: SoundPreferences = getDefaultSoundPreferences(this.availability);
  private context: AudioPlaybackContext = { ...INITIAL_CONTEXT };
  private controller = this.createController();
  private initialization: Promise<void> | null = null;
  private ready = false;
  private lifecycleId = 0;
  private gameSessionId: number | null = null;

  /** Configure the session once and apply any state received before loading finished. */
  initialize(): Promise<void> {
    if (this.initialization !== null) {
      return this.initialization;
    }

    const lifecycleId = this.lifecycleId;
    this.initialization = (async () => {
      try {
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: false,
          interruptionMode: 'mixWithOthers',
        });
      } catch (error) {
        // Audio is optional; a configuration failure must not block gameplay.
        console.warn('Failed to configure optional audio playback.', error);
      }

      if (lifecycleId !== this.lifecycleId) {
        return;
      }

      this.controller.prepareEffects();
      this.ready = true;
      this.applyState();
    })();

    return this.initialization;
  }

  setPreferences(preferences: SoundPreferences): void {
    this.preferences = preferences;
    if (this.ready) {
      this.controller.setPreferences(preferences);
    }
  }

  setContext(context: Pick<AudioPlaybackContext, 'screen' | 'phase'>): void {
    this.context = { ...this.context, ...context };
    if (this.ready) {
      this.controller.setContext(this.context);
    }
  }

  setGameSession(sessionId: number): void {
    if (this.gameSessionId === sessionId) {
      return;
    }
    this.gameSessionId = sessionId;
    this.controller.setGameSession(sessionId);
  }

  setAppActive(active: boolean): void {
    if (this.context.appActive === active) {
      return;
    }
    this.context = { ...this.context, appActive: active };
    if (this.ready) {
      this.controller.setContext(this.context);
    }
  }

  playEffect(effect: SoundEffectName): void {
    if (!this.ready) {
      return;
    }
    this.controller.playEffect(effect);
  }

  playGameplayEffect(effect: GameplaySoundEffectName, sessionId: number): void {
    if (!this.ready) {
      return;
    }
    this.controller.playGameplayEffect(effect, sessionId);
  }

  playGameEventEffect(effect: OneShotGameSoundEffect, sessionId: number): void {
    if (!this.ready) {
      return;
    }
    this.controller.playGameEventEffect(effect, sessionId);
  }

  updateGameAudioPhase(phase: 'COLLIDED' | 'GAME_OVER', sessionId: number): void {
    if (!this.ready) {
      return;
    }
    this.controller.updateGameAudioPhase(phase, sessionId);
  }

  dispose(): void {
    this.lifecycleId += 1;
    this.controller.dispose();
    // Reset to silent defaults so a remount never resumes stale playback
    // before the persisted preferences finish loading.
    this.preferences = getDefaultSoundPreferences(this.availability);
    this.context = { ...INITIAL_CONTEXT };
    this.gameSessionId = null;
    // Recreate so a Fast Refresh remount can initialize a clean session.
    this.controller = this.createController();
    this.initialization = null;
    this.ready = false;
  }

  private applyState(): void {
    this.controller.setPreferences(this.preferences);
    this.controller.setContext(this.context);
  }

  private createController(): AudioPlaybackController {
    return new AudioPlaybackController(
      new ExpoAudioAdapter(),
      this.availability,
      this.preferences,
      this.context,
    );
  }
}

export const audioService = new AudioService();

/** Stable RN-thread entry point for sound effects scheduled from worklets. */
export function playGameSoundEffect(
  effect: GameplaySoundEffectName,
  sessionId: number,
): void {
  audioService.playGameplayEffect(effect, sessionId);
}

/** Session guard for terminal game events that may cross the RN scheduling boundary. */
export function playGameEventSoundEffect(
  effect: OneShotGameSoundEffect,
  sessionId: number,
): void {
  audioService.playGameEventEffect(effect, sessionId);
}

/** Immediate phase update for collisions before the throttled HUD state lands. */
export function updateGameAudioPhase(
  phase: 'COLLIDED' | 'GAME_OVER',
  sessionId: number,
): void {
  audioService.updateGameAudioPhase(phase, sessionId);
}
