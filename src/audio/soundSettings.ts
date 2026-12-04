import type { GamePhase } from '../game/phase3/types';

/** Persistence keys for the two independent sound preferences. */
export const STORAGE_KEY_MUSIC_ENABLED = '@dashquest/settings/musicEnabled';
export const STORAGE_KEY_SFX_ENABLED = '@dashquest/settings/sfxEnabled';

export type SoundEffectName =
  | 'coin'
  | 'jump'
  | 'slide'
  | 'collision'
  | 'gameOver'
  | 'ui';

export interface SoundPreferences {
  musicEnabled: boolean;
  sfxEnabled: boolean;
}

export interface SoundAssetAvailability {
  music: boolean;
  sfx: boolean;
}

/** Minimal AsyncStorage-compatible surface used by the pure settings helpers. */
export interface SoundSettingsStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export type AudioScreen = 'home' | 'game';

export interface AudioPlaybackContext {
  screen: AudioScreen;
  phase: GamePhase;
  appActive: boolean;
}

/**
 * Music and effects default to ON only when a usable asset is registered.
 * Missing assets therefore produce a silent, safe default.
 */
export function getDefaultSoundPreferences(
  availability: SoundAssetAvailability,
): SoundPreferences {
  return {
    musicEnabled: availability.music,
    sfxEnabled: availability.sfx,
  };
}

export function parseStoredToggle(value: string | null, fallback: boolean): boolean {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return fallback;
}

export function serializeToggle(value: boolean): string {
  return value ? 'true' : 'false';
}

export function toggleMusicPreference(preferences: SoundPreferences): SoundPreferences {
  return { ...preferences, musicEnabled: !preferences.musicEnabled };
}

export function toggleSfxPreference(preferences: SoundPreferences): SoundPreferences {
  return { ...preferences, sfxEnabled: !preferences.sfxEnabled };
}

export async function loadSoundPreferences(
  storage: SoundSettingsStorage,
  availability: SoundAssetAvailability,
): Promise<SoundPreferences> {
  const defaults = getDefaultSoundPreferences(availability);

  try {
    const [storedMusic, storedSfx] = await Promise.all([
      storage.getItem(STORAGE_KEY_MUSIC_ENABLED),
      storage.getItem(STORAGE_KEY_SFX_ENABLED),
    ]);

    return {
      musicEnabled: parseStoredToggle(storedMusic, defaults.musicEnabled),
      sfxEnabled: parseStoredToggle(storedSfx, defaults.sfxEnabled),
    };
  } catch (error) {
    // Local-storage failure must never block the game or reset unrelated data.
    console.warn('Failed to load sound preferences; using asset-based defaults.', error);
    return defaults;
  }
}

export async function saveSoundPreferences(
  storage: SoundSettingsStorage,
  preferences: SoundPreferences,
): Promise<void> {
  try {
    await Promise.all([
      storage.setItem(STORAGE_KEY_MUSIC_ENABLED, serializeToggle(preferences.musicEnabled)),
      storage.setItem(STORAGE_KEY_SFX_ENABLED, serializeToggle(preferences.sfxEnabled)),
    ]);
  } catch (error) {
    // Settings are best-effort; gameplay continues with the in-memory values.
    console.warn('Failed to save sound preferences.', error);
  }
}

export function shouldPlayBackgroundMusic(
  context: AudioPlaybackContext,
  preferences: SoundPreferences,
  availability: SoundAssetAvailability,
): boolean {
  if (!availability.music || !preferences.musicEnabled || !context.appActive) {
    return false;
  }

  // Home follows the music preference. Gameplay only plays while RUNNING;
  // PAUSED, COLLIDED, and GAME_OVER pause the music.
  return context.screen === 'home' || context.phase === 'RUNNING';
}

export function shouldPlaySoundEffect(
  context: Pick<AudioPlaybackContext, 'appActive'>,
  preferences: Pick<SoundPreferences, 'sfxEnabled'>,
  availability: Pick<SoundAssetAvailability, 'sfx'>,
): boolean {
  return Boolean(context.appActive && preferences.sfxEnabled && availability.sfx);
}
