import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { getSoundAssetAvailability } from './audioAssets';
import { audioService } from './audioService';
import { loadStoredSoundPreferences, saveStoredSoundPreferences } from './soundSettingsStorage';
import {
  getDefaultSoundPreferences,
  toggleMusicPreference,
  toggleSfxPreference,
  type SoundAssetAvailability,
  type SoundPreferences,
} from './soundSettings';

interface SoundSettingsContextValue {
  preferences: SoundPreferences;
  availability: SoundAssetAvailability;
  ready: boolean;
  toggleMusic: () => void;
  toggleSfx: () => void;
}

const SoundSettingsContext = createContext<SoundSettingsContextValue | null>(null);

interface SoundSettingsProviderProps {
  children: ReactNode;
}

export function SoundSettingsProvider({ children }: SoundSettingsProviderProps) {
  const availability = useMemo(() => getSoundAssetAvailability(), []);
  const defaults = useMemo(
    () => getDefaultSoundPreferences(availability),
    [availability],
  );

  const [preferences, setPreferences] = useState<SoundPreferences>(defaults);
  const [ready, setReady] = useState(false);
  const preferencesRef = useRef(preferences);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    void (async () => {
      const loaded = await loadStoredSoundPreferences(availability);
      if (!mountedRef.current) {
        return;
      }
      preferencesRef.current = loaded;
      setPreferences(loaded);
      audioService.setPreferences(loaded);
      await audioService.initialize();
      if (!mountedRef.current) {
        return;
      }
      setReady(true);
    })();

    return () => {
      mountedRef.current = false;
      audioService.dispose();
    };
  }, []);

  useEffect(() => {
    audioService.setAppActive(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', (state) => {
      audioService.setAppActive(state === 'active');
    });

    return () => subscription.remove();
  }, []);

  const commit = useCallback((next: SoundPreferences) => {
    preferencesRef.current = next;
    setPreferences(next);
    audioService.setPreferences(next);
    void saveStoredSoundPreferences(next);
  }, []);

  const toggleMusic = useCallback(() => {
    commit(toggleMusicPreference(preferencesRef.current));
  }, [commit]);

  const toggleSfx = useCallback(() => {
    commit(toggleSfxPreference(preferencesRef.current));
  }, [commit]);

  const value = useMemo<SoundSettingsContextValue>(
    () => ({
      preferences,
      availability,
      ready,
      toggleMusic,
      toggleSfx,
    }),
    [availability, preferences, ready, toggleMusic, toggleSfx],
  );

  return (
    <SoundSettingsContext.Provider value={value}>
      {children}
    </SoundSettingsContext.Provider>
  );
}

export function useSoundSettings(): SoundSettingsContextValue {
  const value = useContext(SoundSettingsContext);
  if (value === null) {
    throw new Error('useSoundSettings must be used within SoundSettingsProvider');
  }
  return value;
}
