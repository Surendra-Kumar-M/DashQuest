import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { createRuntimeSeed } from './random';
import { DEFAULT_DEBUG_SEED } from './tuning';

interface DebugPanelProps {
  initialSeed: number;
  obstacleType: SharedValue<number>;
  lane: SharedValue<number>;
  distance: SharedValue<number>;
  autoSpawn: SharedValue<number>;
  fixedSeedMode: SharedValue<number>;
  seed: SharedValue<number>;
  nextSeed: SharedValue<number>;
  spawnRequested: SharedValue<boolean>;
  resetRequested: SharedValue<boolean>;
  forceGameOverRequested?: SharedValue<boolean>;
  spawnCoinRequested?: SharedValue<boolean>;
  spawnRoadBlockRequested?: SharedValue<boolean>;
}

interface ChipProps {
  label: string;
  active: boolean;
  onPress: () => void;
}

function Chip({ label, active, onPress }: ChipProps) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function DebugPanel({
  initialSeed,
  obstacleType,
  lane,
  distance,
  autoSpawn,
  fixedSeedMode,
  seed,
  nextSeed,
  spawnRequested,
  resetRequested,
  forceGameOverRequested,
  spawnCoinRequested,
  spawnRoadBlockRequested,
}: DebugPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [typeIndex, setTypeIndex] = useState(0);
  const [laneIndex, setLaneIndex] = useState(1);
  const [spawnDistance, setSpawnDistance] = useState(900);
  const [auto, setAuto] = useState(true);
  const [fixedSeed, setFixedSeed] = useState(true);
  const [seedText, setSeedText] = useState(String(initialSeed));

  function selectType(index: number) {
    setTypeIndex(index);
    obstacleType.value = index;
  }

  function selectLane(index: number) {
    setLaneIndex(index);
    lane.value = index;
  }

  function adjustDistance(delta: number) {
    const next = Math.max(200, Math.min(1800, spawnDistance + delta));
    setSpawnDistance(next);
    distance.value = next;
  }

  function toggleAutoSpawn() {
    const next = !auto;
    setAuto(next);
    autoSpawn.value = next ? 1 : 0;
  }

  function toggleSeedMode() {
    const next = !fixedSeed;
    setFixedSeed(next);
    fixedSeedMode.value = next ? 1 : 0;
  }

  function applySeed() {
    const parsed = Number.parseInt(seedText, 10);
    const normalized =
      Number.isFinite(parsed) && parsed !== 0 ? parsed >>> 0 : DEFAULT_DEBUG_SEED;
    setSeedText(String(normalized));
    seed.value = normalized;
    nextSeed.value = normalized;
  }

  function requestSpawn() {
    obstacleType.value = typeIndex;
    lane.value = laneIndex;
    distance.value = spawnDistance;
    spawnRequested.value = true;
  }

  function requestReset() {
    if (fixedSeed) {
      applySeed();
    } else {
      nextSeed.value = createRuntimeSeed();
    }
    resetRequested.value = true;
  }

  function requestForceGameOver() {
    if (forceGameOverRequested) {
      forceGameOverRequested.value = true;
    }
  }

  function requestSpawnCoin() {
    if (spawnCoinRequested) {
      spawnCoinRequested.value = true;
    }
  }

  function requestSpawnRoadBlock() {
    if (spawnRoadBlockRequested) {
      spawnRoadBlockRequested.value = true;
    }
  }

  return (
    <View style={styles.panel} pointerEvents="box-none">
      <Pressable
        onPress={() => setExpanded((value) => !value)}
        accessible={true}
        accessibilityRole="button"
        style={styles.header}
        testID="debug-toggle"
        accessibilityLabel={expanded ? 'debug-toggle-open' : 'debug-toggle-closed'}
      >
        <Text style={styles.headerText}>DEBUG {expanded ? '▼' : '▶'}</Text>
      </Pressable>

      {expanded && (
        <View style={styles.body}>
          <Text style={styles.label}>OBSTACLE</Text>
          <View style={styles.row}>
            <Chip label="BLOCK" active={typeIndex === 0} onPress={() => selectType(0)} />
            <Chip label="LOW" active={typeIndex === 1} onPress={() => selectType(1)} />
            <Chip label="OVER" active={typeIndex === 2} onPress={() => selectType(2)} />
          </View>

          <Text style={styles.label}>LANE</Text>
          <View style={styles.row}>
            <Chip label="L1" active={laneIndex === 0} onPress={() => selectLane(0)} />
            <Chip label="L2" active={laneIndex === 1} onPress={() => selectLane(1)} />
            <Chip label="L3" active={laneIndex === 2} onPress={() => selectLane(2)} />
          </View>

          <Text style={styles.label}>SPAWN DISTANCE: {spawnDistance}</Text>
          <View style={styles.row}>
            <Chip label="-100" active={false} onPress={() => adjustDistance(-100)} />
            <Chip label="+100" active={false} onPress={() => adjustDistance(100)} />
            <Chip label="SPAWN" active onPress={requestSpawn} />
          </View>

          <View style={styles.row}>
            <Chip
              label={auto ? 'AUTO ON' : 'AUTO OFF'}
              active={auto}
              onPress={toggleAutoSpawn}
            />
            <Chip
              label={fixedSeed ? 'FIXED SEED' : 'RANDOM SEED'}
              active={fixedSeed}
              onPress={toggleSeedMode}
            />
          </View>

          <Text style={styles.label}>SEED</Text>
          <View style={styles.row}>
            <TextInput
              style={styles.input}
              value={seedText}
              onChangeText={setSeedText}
              keyboardType="numeric"
              maxLength={10}
              selectTextOnFocus
            />
            <Chip label="APPLY" active={false} onPress={applySeed} />
            <Chip label="RESET" active onPress={requestReset} />
          </View>

          {(spawnCoinRequested || spawnRoadBlockRequested) && (
            <View style={styles.row}>
              {spawnCoinRequested && (
                <Pressable
                  onPress={requestSpawnCoin}
                  accessible={true}
                  accessibilityRole="button"
                  testID="debug-spawn-coin"
                  accessibilityLabel="debug-spawn-coin"
                  style={[styles.chip, styles.chipActive]}
                >
                  <Text style={[styles.chipText, styles.chipTextActive]}>SPAWN COIN</Text>
                </Pressable>
              )}
              {spawnRoadBlockRequested && (
                <Pressable
                  onPress={requestSpawnRoadBlock}
                  accessible={true}
                  accessibilityRole="button"
                  testID="debug-spawn-road-block"
                  accessibilityLabel="debug-spawn-road-block"
                  style={[styles.chip, styles.chipActive]}
                >
                  <Text style={[styles.chipText, styles.chipTextActive]}>SPAWN BLOCK</Text>
                </Pressable>
              )}
            </View>
          )}

          {forceGameOverRequested && (
            <View style={styles.row}>
              <Pressable
                onPress={requestForceGameOver}
                testID="debug-force-game-over"
                accessibilityLabel="debug-force-game-over"
                style={[styles.chip, styles.chipActive]}
              >
                <Text style={[styles.chipText, styles.chipTextActive]}>FORCE GAME OVER</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    top: 44,
    right: 8,
    width: 250,
    borderRadius: 12,
    backgroundColor: 'rgba(5, 10, 18, 0.88)',
    borderWidth: 1,
    borderColor: '#2A6F97',
    overflow: 'hidden',
    zIndex: 10,
  },
  header: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  headerText: {
    color: '#8AC926',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  body: {
    paddingHorizontal: 10,
    paddingBottom: 10,
  },
  label: {
    color: '#8AC926',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 6,
    marginBottom: 3,
  },
  row: {
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
  },
  chip: {
    flexGrow: 1,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: '#17243A',
    alignItems: 'center',
  },
  chipActive: {
    backgroundColor: '#2A9D8F',
  },
  chipText: {
    color: '#CAD6E8',
    fontSize: 10,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#04121A',
  },
  input: {
    flexGrow: 1,
    minWidth: 90,
    height: 26,
    borderRadius: 6,
    backgroundColor: '#0D1829',
    color: '#E0FBF1',
    paddingHorizontal: 6,
    fontSize: 11,
  },
});
