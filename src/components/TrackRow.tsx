import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { GestureResponderEvent } from 'react-native';

import { Artwork } from '@/components/Artwork';
import { Visualizer } from '@/components/Visualizer';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Spacing, formatDuration } from '@/theme/tokens';
import type { Track } from '@/types/music';

interface TrackRowProps {
  track: Track;
  index?: number;
  showIndex?: boolean;
  onPress: () => void;
  onMorePress?: (track: Track) => void;
  onLongPress?: () => void;
  onPressIn?: (event: GestureResponderEvent) => void;
  sorting?: boolean;
  dragging?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export function TrackRow({
  track,
  index,
  showIndex = false,
  onPress,
  onMorePress,
  onLongPress,
  onPressIn,
  sorting = false,
  dragging = false,
  onMoveUp,
  onMoveDown,
}: TrackRowProps) {
  const { isLiked, toggleLike } = useLibrary();
  const { currentTrack, isPlaying } = usePlayer();

  const isActive = currentTrack?.id === track.id;
  const liked = isLiked(track.id);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={onPressIn}
      delayLongPress={400}
      disabled={!onLongPress && !sorting && track.available === false}
      accessibilityHint={sorting ? 'Drag to reorder. Use accessibility actions to move up or down.' : onLongPress ? 'Press and hold to sort liked songs.' : undefined}
      accessibilityActions={sorting ? [
        ...(onMoveUp ? [{ name: 'increment', label: 'Move up' }] : []),
        ...(onMoveDown ? [{ name: 'decrement', label: 'Move down' }] : []),
      ] : undefined}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'increment') onMoveUp?.();
        if (event.nativeEvent.actionName === 'decrement') onMoveDown?.();
      }}
      accessibilityLabel={`${track.title}${track.available === false ? ', unavailable' : ''}`}
      style={({ pressed }) => [
        styles.row,
        isActive && styles.activeRow,
        dragging && styles.draggingRow,
        pressed && styles.pressedRow,
        track.available === false && { opacity: 0.45 },
      ]}
    >
      {showIndex && typeof index === 'number' && (
        <View style={styles.indexCol}>
          {isActive ? (
            <Visualizer isPlaying={isPlaying} barCount={3} height={14} barWidth={3} gap={2} />
          ) : (
            <Text style={styles.indexText}>{index + 1}</Text>
          )}
        </View>
      )}

      <View style={styles.artWrap}>
        <Artwork
          source={track.artwork}
          size={48}
          borderRadius={8}
          primaryColor={track.primaryColor}
          secondaryColor={track.secondaryColor}
        />
        {!showIndex && isActive && (
          <View style={styles.artOverlay}>
            <Visualizer isPlaying={isPlaying} barCount={3} height={14} barWidth={3} gap={2} />
          </View>
        )}
      </View>

      <View style={styles.infoCol}>
        <Text
          style={[styles.title, isActive && styles.activeTitle]}
          numberOfLines={1}
        >
          {track.title}
        </Text>
        <View style={styles.subRow}>
          {track.sourceKind !== 'demo' && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {track.sourceKind === 'device' ? 'DEVICE' : 'IMPORT'}
              </Text>
            </View>
          )}
          <Text style={styles.subtitle} numberOfLines={1}>
            {track.available === false ? 'Unavailable · file removed or access lost' : track.artist}
            {track.duration > 0 ? ` • ${formatDuration(track.duration)}` : ''}
          </Text>
        </View>
      </View>

      {sorting ? (
        <View style={styles.actionBtn} pointerEvents="none">
          <Ionicons name="reorder-three" size={28} color={Colors.accent} />
        </View>
      ) : <Pressable
        onPress={(e) => {
          e.stopPropagation();
          toggleLike(track.id);
        }}
        hitSlop={10}
        style={styles.actionBtn}
        accessibilityLabel={liked ? 'Unlike track' : 'Like track'}
      >
        <Ionicons
          name={liked ? 'heart' : 'heart-outline'}
          size={20}
          color={liked ? Colors.accent : Colors.textMuted}
        />
      </Pressable>}

      {!sorting && onMorePress && (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onMorePress(track);
          }}
          hitSlop={10}
          style={styles.actionBtn}
          accessibilityLabel="More options"
        >
          <Ionicons name="ellipsis-vertical" size={18} color={Colors.textSecondary} />
        </Pressable>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: Spacing.lg,
    gap: 12,
    borderRadius: 10,
  },
  activeRow: {
    backgroundColor: 'rgba(30, 215, 96, 0.08)',
  },
  draggingRow: {
    backgroundColor: Colors.surfaceHighlight,
    elevation: 8,
  },
  pressedRow: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  indexCol: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indexText: {
    color: Colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  artWrap: {
    position: 'relative',
  },
  artOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10, 10, 13, 0.62)',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  activeTitle: {
    color: Colors.accent,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  badge: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  badgeText: {
    color: Colors.textSecondary,
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    flex: 1,
  },
  actionBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
