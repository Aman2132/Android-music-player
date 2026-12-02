import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { Colors } from '@/theme/tokens';

interface VisualizerProps {
  isPlaying: boolean;
  barCount?: number;
  height?: number;
  barWidth?: number;
  gap?: number;
  color?: string;
}

function VisualizerBar({
  index,
  isPlaying,
  height,
  barWidth,
  color,
}: {
  index: number;
  isPlaying: boolean;
  height: number;
  barWidth: number;
  color: string;
}) {
  const [scale] = useState(
    () => new Animated.Value(0.25 + (index % 3) * 0.15),
  );

  useEffect(() => {
    if (!isPlaying) {
      const reset = Animated.timing(scale, {
        toValue: 0.22 + (index % 3) * 0.08,
        duration: 240,
        useNativeDriver: true,
      });
      reset.start();
      return () => reset.stop();
    }

    const minScale = 0.22 + (index % 2) * 0.08;
    const maxScale = Math.min(1, 0.85 + ((index * 17) % 15) / 100);
    const duration = 260 + ((index * 97) % 240);

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: maxScale,
          duration,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: minScale,
          duration: duration + 60,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [scale, index, isPlaying]);

  return (
    <Animated.View
      style={[
        styles.bar,
        {
          width: barWidth,
          height,
          borderRadius: barWidth / 2,
          backgroundColor: color,
          transform: [{ scaleY: scale }],
        },
      ]}
    />
  );
}

export function Visualizer({
  isPlaying,
  barCount = 4,
  height = 18,
  barWidth = 3,
  gap = 3,
  color = Colors.accent,
}: VisualizerProps) {
  return (
    <View style={[styles.row, { height, gap }]}>
      {Array.from({ length: barCount }, (_, idx) => (
        <VisualizerBar
          key={idx}
          index={idx}
          isPlaying={isPlaying}
          height={height}
          barWidth={barWidth}
          color={color}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  bar: {
    transformOrigin: 'bottom',
  },
});
