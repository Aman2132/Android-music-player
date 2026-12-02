import React, { useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Colors, formatDuration } from '@/theme/tokens';

interface ProgressBarProps {
  position: number;
  duration: number;
  onSeek: (seconds: number) => void;
  accentColor?: string;
}

export function ProgressBar({
  position,
  duration,
  onSeek,
  accentColor = Colors.textPrimary,
}: ProgressBarProps) {
  const [barWidth, setBarWidth] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState(0);

  const safeDuration = duration > 0 ? duration : 0;
  const liveRatio =
    safeDuration > 0 ? Math.max(0, Math.min(1, position / safeDuration)) : 0;
  const displayRatio = isDragging ? dragRatio : liveRatio;
  const displayTime = displayRatio * safeDuration;

  const ratioFromEvent = (evt: GestureResponderEvent) => {
    const x = evt.nativeEvent.locationX;
    return Math.max(0, Math.min(1, x / Math.max(1, barWidth)));
  };

  const handleGrant = (evt: GestureResponderEvent) => {
    setDragRatio(ratioFromEvent(evt));
    setIsDragging(true);
  };

  const handleMove = (evt: GestureResponderEvent) => {
    setDragRatio(ratioFromEvent(evt));
  };

  const handleRelease = (evt: GestureResponderEvent) => {
    const finalRatio = ratioFromEvent(evt);
    setDragRatio(finalRatio);
    setIsDragging(false);
    if (safeDuration > 0) {
      onSeek(finalRatio * safeDuration);
    }
  };

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      setBarWidth(w);
    }
  };

  const fillWidth = Math.max(0, Math.min(barWidth, displayRatio * barWidth));
  const thumbSize = isDragging ? 16 : 12;

  return (
    <View style={styles.container}>
      <View
        style={styles.touchArea}
        onLayout={handleLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleGrant}
        onResponderMove={handleMove}
        onResponderRelease={handleRelease}
        onResponderTerminate={() => setIsDragging(false)}
      >
        <View style={styles.track}>
          <View
            style={[
              styles.fill,
              {
                width: fillWidth,
                backgroundColor: isDragging ? Colors.accent : accentColor,
              },
            ]}
          />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              width: thumbSize,
              height: thumbSize,
              borderRadius: thumbSize / 2,
              left: Math.max(0, Math.min(barWidth - thumbSize, fillWidth - thumbSize / 2)),
              backgroundColor: isDragging ? Colors.accent : Colors.textPrimary,
            },
          ]}
        />
      </View>

      <View style={styles.timeRow}>
        <Text style={styles.timeText}>{formatDuration(displayTime)}</Text>
        <Text style={styles.timeText}>
          -{formatDuration(Math.max(0, safeDuration - displayTime))}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  touchArea: {
    height: 32,
    justifyContent: 'center',
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
  thumb: {
    position: 'absolute',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 4,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  timeText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
