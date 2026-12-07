import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { computeScrubRatio } from '@/services/queueOrder';
import { Colors, formatDuration } from '@/theme/tokens';

interface ProgressBarProps {
  position: number;
  duration: number;
  onSeek: (seconds: number) => void;
  accentColor?: string;
}

const TRACK_INSET = 10;

export function ProgressBar({
  position,
  duration,
  onSeek,
  accentColor = Colors.textPrimary,
}: ProgressBarProps) {
  const [containerWidth, setContainerWidth] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState(0);
  const [pendingSeek, setPendingSeek] = useState<{
    value: number;
    expiresAt: number;
  } | null>(null);

  const lastRatioRef = useRef(0);
  const committedRef = useRef(false);

  const safeDuration = duration > 0 ? duration : 0;

  const isPendingActive =
    pendingSeek !== null && Math.abs(position - pendingSeek.value) >= 0.8;

  useEffect(() => {
    if (!pendingSeek) return;
    const remaining =
      Math.abs(position - pendingSeek.value) < 0.8
        ? 0
        : Math.max(0, pendingSeek.expiresAt - Date.now());
    const timer = setTimeout(() => {
      setPendingSeek(null);
    }, remaining);
    return () => clearTimeout(timer);
  }, [pendingSeek, position]);

  const effectivePosition = isPendingActive ? pendingSeek.value : position;
  const liveRatio =
    safeDuration > 0
      ? Math.max(0, Math.min(1, effectivePosition / safeDuration))
      : 0;
  const displayRatio = isDragging ? dragRatio : liveRatio;
  const displayTime = displayRatio * safeDuration;

  const commitSeek = (ratio: number) => {
    if (committedRef.current) return;
    committedRef.current = true;
    setIsDragging(false);
    if (safeDuration > 0) {
      const targetSec = ratio <= 0.025 ? 0 : ratio * safeDuration;
      setPendingSeek({ value: targetSec, expiresAt: Date.now() + 650 });
      onSeek(targetSec);
    }
  };

  const panGesture = usePanGesture({
    minDistance: 0,
    shouldCancelWhenOutside: false,
    hitSlop: { top: 16, bottom: 16, left: 24, right: 24 },
    runOnJS: true,
    onBegin: (event) => {
      committedRef.current = false;
      const ratio = computeScrubRatio(event.x, containerWidth, TRACK_INSET);
      lastRatioRef.current = ratio;
      setDragRatio(ratio);
      setIsDragging(true);
    },
    onUpdate: (event) => {
      const ratio = computeScrubRatio(event.x, containerWidth, TRACK_INSET);
      lastRatioRef.current = ratio;
      setDragRatio(ratio);
    },
    onFinalize: (event) => {
      const ratio = computeScrubRatio(event.x, containerWidth, TRACK_INSET);
      const finalRatio =
        Number.isFinite(event.x) ? ratio : lastRatioRef.current;
      setDragRatio(finalRatio);
      commitSeek(finalRatio);
    },
  });

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      setContainerWidth(w);
    }
  };

  const trackWidth = Math.max(1, containerWidth - TRACK_INSET * 2);
  const fillWidth = Math.max(0, Math.min(trackWidth, displayRatio * trackWidth));
  const thumbSize = isDragging ? 18 : 12;
  const thumbLeft = useMemo(
    () => TRACK_INSET + fillWidth - thumbSize / 2,
    [fillWidth, thumbSize],
  );

  return (
    <View style={styles.container}>
      <GestureDetector gesture={panGesture}>
        <View
          style={styles.touchArea}
          onLayout={handleLayout}
          accessibilityRole="adjustable"
          accessibilityLabel="Playback timeline"
        >
          <View pointerEvents="none" style={styles.track}>
            <View
              pointerEvents="none"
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
                left: thumbLeft,
                backgroundColor: isDragging ? Colors.accent : Colors.textPrimary,
              },
            ]}
          />
        </View>
      </GestureDetector>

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
    height: 36,
    paddingHorizontal: TRACK_INSET,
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
    shadowOpacity: 0.45,
    shadowRadius: 4,
    elevation: 4,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
    paddingHorizontal: TRACK_INSET,
  },
  timeText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
