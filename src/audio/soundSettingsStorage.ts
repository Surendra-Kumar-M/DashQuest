import AsyncStorage from '@react-native-async-storage/async-storage';

import { getSoundAssetAvailability } from './audioAssets';
import {
  loadSoundPreferences,
  saveSoundPreferences,
  type SoundAssetAvailability,
  type SoundPreferences,
} from './soundSettings';

export function loadStoredSoundPreferences(
  availability: SoundAssetAvailability = getSoundAssetAvailability(),
): Promise<SoundPreferences> {
  return loadSoundPreferences(AsyncStorage, availability);
}

export function saveStoredSoundPreferences(preferences: SoundPreferences): Promise<void> {
  return saveSoundPreferences(AsyncStorage, preferences);
}
