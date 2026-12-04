import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSoundSettings } from './SoundSettingsProvider';

interface ToggleRowProps {
  icon: string;
  label: string;
  hint: string;
  enabled: boolean;
  disabled: boolean;
  testID: string;
  onToggle: () => void;
}

function ToggleRow({
  icon,
  label,
  hint,
  enabled,
  disabled,
  testID,
  onToggle,
}: ToggleRowProps) {
  const stateLabel = disabled ? '—' : enabled ? 'ON' : 'OFF';

  return (
    <View style={styles.row}>
      <View style={styles.iconBadge} accessible={false}>
        <Text style={styles.icon}>{icon}</Text>
      </View>

      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowHint}>{hint}</Text>
      </View>

      <Pressable
        onPress={onToggle}
        disabled={disabled}
        testID={testID}
        accessibilityRole="switch"
        accessibilityLabel={`${label} toggle`}
        accessibilityState={{ checked: enabled, disabled }}
        accessibilityValue={{ text: stateLabel }}
        style={styles.toggle}
        hitSlop={8}
      >
        <View
          style={[
            styles.track,
            enabled && styles.trackOn,
            disabled && styles.trackDisabled,
          ]}
        >
          <View
            style={[
              styles.knob,
              enabled && styles.knobOn,
              disabled && styles.knobDisabled,
            ]}
          />
        </View>
        <Text
          style={[
            styles.toggleState,
            enabled && styles.toggleStateOn,
            disabled && styles.toggleStateDisabled,
          ]}
        >
          {stateLabel}
        </Text>
      </Pressable>
    </View>
  );
}

export function SoundSettingsCard() {
  const { preferences, availability, ready, toggleMusic, toggleSfx } = useSoundSettings();
  if (!ready) {
    return (
      <View
        style={styles.card}
        testID="sound-settings"
        accessibilityLabel="sound-settings"
      >
        <Text style={styles.title} accessibilityRole="header">
          SOUND SETTINGS
        </Text>
        <Text style={styles.assetsNote}>LOADING SOUND PREFERENCES</Text>
      </View>
    );
  }

  const disabled = !ready;
  const allAssetsMissing = !availability.music && !availability.sfx;

  return (
    <View
      style={styles.card}
      testID="sound-settings"
      accessibilityLabel="sound-settings"
    >
      <Text style={styles.title} accessibilityRole="header">
        SOUND SETTINGS
      </Text>

      <ToggleRow
        icon="♫"
        label="BACKGROUND MUSIC"
        hint={availability.music ? 'LOOPING TRACK' : 'ASSET PENDING'}
        enabled={preferences.musicEnabled}
        disabled={disabled}
        testID="music-toggle"
        onToggle={toggleMusic}
      />

      <View style={styles.divider} />

      <ToggleRow
        icon="🔊"
        label="SOUND EFFECTS"
        hint={availability.sfx ? 'GAMEPLAY & UI' : 'ASSET PENDING'}
        enabled={preferences.sfxEnabled}
        disabled={disabled}
        testID="sfx-toggle"
        onToggle={toggleSfx}
      />

      {allAssetsMissing && (
        <Text style={styles.assetsNote}>
          AUDIO ASSETS PENDING — CONTROLS SAVE SILENTLY
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#121212',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.32)',
    marginBottom: 20,
  },
  title: {
    color: '#1DB954',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 10,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(29, 185, 84, 0.14)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  icon: {
    color: '#1DB954',
    fontSize: 19,
    fontWeight: '700',
  },
  rowText: {
    flex: 1,
  },
  rowLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  rowHint: {
    color: '#7E8C99',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: 2,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  track: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#2A2A2A',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 2,
    justifyContent: 'center',
  },
  trackOn: {
    backgroundColor: 'rgba(29, 185, 84, 0.3)',
    borderColor: 'rgba(29, 185, 84, 0.8)',
  },
  trackDisabled: {
    opacity: 0.6,
  },
  knob: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignSelf: 'flex-start',
  },
  knobOn: {
    backgroundColor: '#1DB954',
    alignSelf: 'flex-end',
  },
  knobDisabled: {
    backgroundColor: '#B8B8B8',
  },
  toggleState: {
    width: 28,
    color: '#8A9BA8',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textAlign: 'right',
  },
  toggleStateOn: {
    color: '#1DB954',
  },
  toggleStateDisabled: {
    color: '#5E6B76',
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  assetsNote: {
    color: '#7E8C99',
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 8,
    textAlign: 'center',
  },
});
