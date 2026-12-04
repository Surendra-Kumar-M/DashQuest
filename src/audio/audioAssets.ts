import type { AudioSource } from 'expo-audio';

import type { SoundAssetAvailability, SoundEffectName } from './soundSettings';

export interface AudioAssetRegistry {
  /** Looping background music source, or null while no licensed track is installed. */
  music: AudioSource | null;
  /** Reusable short effect sources. Missing entries are simply silent. */
  effects: Partial<Record<SoundEffectName, AudioSource>>;
}

export const AUDIO_ASSETS: AudioAssetRegistry = {
  music: null,
  effects: {
    coin: require('../../assets/audio/sfx/coin-pickup.wav'),
    jump: require('../../assets/audio/sfx/jump.wav'),
    slide: require('../../assets/audio/sfx/slide.wav'),
    collision: require('../../assets/audio/sfx/collision.wav'),
    gameOver: require('../../assets/audio/sfx/game-over.wav'),
    ui: require('../../assets/audio/sfx/menu-click.wav'),
  },
};

export function getSoundAssetAvailability(
  assets: AudioAssetRegistry = AUDIO_ASSETS,
): SoundAssetAvailability {
  const hasMusic = assets.music !== null && assets.music !== undefined;
  const hasSfx = Object.keys(assets.effects).some((key) => {
    const source = assets.effects[key as SoundEffectName];
    return source !== null && source !== undefined;
  });

  return { music: hasMusic, sfx: hasSfx };
}
