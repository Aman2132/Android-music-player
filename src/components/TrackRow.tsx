import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
  onLongPress?: () => void;
  onMorePress?: (track: Track) => void;
}

export function TrackRow({
  track,
  index,
  showIndex = false,
  onPress,
  onLongPress,
  onMorePress,
}: TrackRowProps) {
  const { isLiked, toggleLike } = useLibrary();
  const { currentTrack, isPlaying } = usePlayer();

  const isActive = currentTrack?.id === track.id;
  const liked = isLiked(track.id);

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={320}
      disabled={track.available === false}
      accessibilityLabel={`${track.title}${track.available === false ? ', unavailable' : ''}`}
      style={({ pressed }) => [
        styles.row,
        isActive && styles.activeRow,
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
            {track.available === false ? 'Unavailable Â· file removed or access lost' : track.artist}
            {track.duration > 0 ? ` â€¢ ${formatDuration(track.duration)}` : ''}
          </Text>
        </View>
      </View>

      <Pressable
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
      </Pressable>

      {onMorePress && (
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
