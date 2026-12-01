import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

interface GameOverOverlayProps {
  visible: boolean;
  score: number;
  bestScore: number;
  distance: number;
  coins: number;
  isNewBest: boolean;
  onPlayAgain: () => void;
  onHome: () => void;
}

export function GameOverOverlay({
  visible,
  score,
  bestScore,
  distance,
  coins,
  isNewBest,
  onPlayAgain,
  onHome,
}: GameOverOverlayProps) {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(30);
  const scale = useSharedValue(0.96);

  useEffect(() => {
    if (visible) {
      opacity.value = 0;
      translateY.value = 30;
      scale.value = 0.96;
      opacity.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
      translateY.value = withDelay(
        60,
        withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) }),
      );
      scale.value = withDelay(
        60,
        withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }),
      );
    } else {
      opacity.value = 0;
      translateY.value = 30;
      scale.value = 0.96;
    }
  }, [visible, opacity, translateY, scale]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  if (!visible) {
    return null;
  }

  return (
    <Animated.View
      style={[styles.backdrop, backdropStyle]}
      testID="game-over-overlay"
      accessibilityLabel="game-over-overlay"
    >
      <Animated.View style={[styles.card, cardStyle]}>
        <Text style={styles.title} testID="game-over-title" accessibilityLabel="phase:GAME_OVER">
          GAME OVER
        </Text>
        {isNewBest && <Text style={styles.newBest}>NEW BEST SCORE</Text>}

        <View style={styles.scoreBlock}>
          <Text style={styles.scoreLabel}>SCORE</Text>
          <Text
            style={styles.scoreValue}
            testID="game-over-score"
            accessibilityLabel={`final-score:${score}`}
          >
            {score.toLocaleString()}
          </Text>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>BEST</Text>
            <Text
              style={styles.statValue}
              testID="game-over-best"
              accessibilityLabel={`best-score:${bestScore}`}
            >
              {bestScore.toLocaleString()}
            </Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>DISTANCE</Text>
            <Text
              style={styles.statValue}
              testID="game-over-distance"
              accessibilityLabel={`final-distance:${Math.floor(distance)}`}
            >
              {Math.floor(distance)}m
            </Text>
          </View>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>COINS</Text>
            <Text
              style={styles.statValueCoins}
              testID="game-over-coins"
              accessibilityLabel={`final-coins:${coins}`}
            >
              ● {coins}
            </Text>
          </View>
        </View>

        <Pressable
          style={styles.primaryButton}
          onPress={onPlayAgain}
          testID="game-over-play-again"
          accessibilityLabel="play-again"
        >
          <Text style={styles.primaryButtonText}>PLAY AGAIN</Text>
        </Pressable>

        <Pressable
          style={styles.secondaryButton}
          onPress={onHome}
          testID="game-over-home"
          accessibilityLabel="go-home"
        >
          <Text style={styles.secondaryButtonText}>HOME</Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5, 10, 18, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#0F1A2E',
    borderRadius: 20,
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.25)',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  title: {
    color: '#FF6B6B',
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 2,
    marginBottom: 4,
  },
  newBest: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 8,
  },
  scoreBlock: {
    alignItems: 'center',
    marginVertical: 16,
  },
  scoreLabel: {
    color: '#8AA0B8',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
  },
  scoreValue: {
    color: '#FFFFFF',
    fontSize: 48,
    fontWeight: '900',
    marginTop: 2,
  },
  statsRow: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-between',
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  statItem: {
    alignItems: 'center',
    flex: 1,
  },
  statLabel: {
    color: '#8AA0B8',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  statValue: {
    color: '#E0FBF1',
    fontSize: 18,
    fontWeight: '800',
  },
  statValueCoins: {
    color: '#FFD700',
    fontSize: 18,
    fontWeight: '800',
  },
  primaryButton: {
    width: '100%',
    backgroundColor: '#FFD700',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  primaryButtonText: {
    color: '#0B1628',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  secondaryButton: {
    width: '100%',
    backgroundColor: 'transparent',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2A6F97',
  },
  secondaryButtonText: {
    color: '#8AC926',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
});
