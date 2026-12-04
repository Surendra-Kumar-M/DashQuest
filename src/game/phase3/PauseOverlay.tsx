import { memo, useEffect } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

interface PauseOverlayProps {
  visible: boolean;
  onResume: () => void;
  onHome: () => void;
}

function PauseOverlayComponent({ visible, onResume, onHome }: PauseOverlayProps) {
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.96);

  useEffect(() => {
    if (visible) {
      opacity.value = 0;
      scale.value = 0.96;
      opacity.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) });
      scale.value = withDelay(
        40,
        withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }),
      );
    } else {
      opacity.value = 0;
      scale.value = 0.96;
    }
  }, [visible, opacity, scale]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!visible) {
    return null;
  }

  return (
    <Animated.View
      pointerEvents="auto"
      style={[styles.backdrop, backdropStyle]}
      testID="pause-overlay"
      accessibilityLabel="pause-overlay"
    >
      <Animated.View style={[styles.card, cardStyle]}>
        <Text style={styles.title} testID="pause-title" accessibilityLabel="phase:PAUSED">
          GAME PAUSED
        </Text>
        <Text style={styles.subtitle}>YOUR RUN IS WAITING</Text>

        <Pressable
          style={styles.primaryButton}
          onPress={onResume}
          testID="pause-resume-button"
          accessibilityRole="button"
          accessibilityLabel="pause-resume-button"
        >
          <Text style={styles.primaryButtonText}>RESUME</Text>
        </Pressable>

        <Pressable
          style={styles.secondaryButton}
          onPress={onHome}
          testID="pause-home-button"
          accessibilityRole="button"
          accessibilityLabel="pause-home-button"
        >
          <Text style={styles.secondaryButtonText}>HOME</Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

export const PauseOverlay = memo(PauseOverlayComponent);

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5, 10, 18, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    zIndex: 40,
    elevation: 40,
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
    color: '#E0FBF1',
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 2,
    textAlign: 'center',
    marginBottom: 4,
  },
  subtitle: {
    color: '#8AA0B8',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 24,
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
