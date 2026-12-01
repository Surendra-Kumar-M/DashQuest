import { Canvas, Fill, matchFont, Rect, Text as SkText } from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

const RECT_WIDTH = 72;
const RECT_HEIGHT = 48;
const RECT_SPEED_PX_PER_SECOND = 140;
const MAX_FRAME_MS = 50;

export function Phase0Demo() {
  const canvasSize = useSharedValue({ width: 0, height: 0 });
  const rectX = useSharedValue(24);
  const smoothedFrameMs = useSharedValue(16.7);
  const smoothedFps = useSharedValue(60);

  const bodyFont = useMemo(() => matchFont({ fontSize: 14, fontWeight: 'bold' }), []);
  const titleFont = useMemo(() => matchFont({ fontSize: 20, fontWeight: 'bold' }), []);

  useFrameCallback((frameInfo) => {
    'worklet';

    const rawFrameMs = frameInfo.timeSincePreviousFrame;
    if (rawFrameMs === null) {
      return;
    }

    // Clamp long frames so a background/resume spike cannot teleport the rect.
    const frameMs = Math.min(rawFrameMs, MAX_FRAME_MS);

    // Exponential moving average keeps the debug text readable without per-frame React state.
    smoothedFrameMs.value = smoothedFrameMs.value * 0.9 + frameMs * 0.1;
    smoothedFps.value = 1000 / smoothedFrameMs.value;

    const width = canvasSize.value.width;
    if (width <= 0) {
      return;
    }

    rectX.value += (RECT_SPEED_PX_PER_SECOND * frameMs) / 1000;
    if (rectX.value > width - RECT_WIDTH - 24) {
      rectX.value = 24;
    }
  });

  const debugText = useDerivedValue(() => {
    return `FPS ${Math.round(smoothedFps.value)}  |  ${smoothedFrameMs.value.toFixed(1)} ms`;
  });

  const rectY = useDerivedValue(() => {
    return Math.max((canvasSize.value.height - RECT_HEIGHT) / 2, 24);
  });

  return (
    <View style={styles.container}>
      <Canvas style={styles.canvas} opaque onSize={canvasSize}>
        <Fill color="#0B1020" />

        <SkText x={16} y={34} text="DashQuest - Phase 0" font={titleFont} color="#E0FBF1" />
        <SkText x={16} y={60} text={debugText} font={bodyFont} color="#8AC926" />

        <Rect
          x={rectX}
          y={rectY}
          width={RECT_WIDTH}
          height={RECT_HEIGHT}
          color="#4CC9F0"
        />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B1020',
  },
  canvas: {
    flex: 1,
  },
});
