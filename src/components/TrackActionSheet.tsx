import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Artwork } from '@/components/Artwork';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { normalizeFolderPath } from '@/services/libraryRules';
import { Colors, Radii, Spacing, formatDuration } from '@/theme/tokens';
import type { Track } from '@/types/music';

interface TrackActionSheetProps {
  track: Track | null;
  visible: boolean;
  onClose: () => void;
  onAddToPlaylist: (track: Track) => void;
  onRemoveFromPlaylist?: (track: Track) => void;
}

export function TrackActionSheet({
  track,
  visible,
  onClose,
  onAddToPlaylist,
  onRemoveFromPlaylist,
}: TrackActionSheetProps) {
  const { isLiked, toggleLike } = useLibrary();
  const { addToQueue, playNextInQueue } = usePlayer();

  if (!track) return null;

  const liked = isLiked(track.id);

  const actions: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    color?: string;
    onPress: () => void;
  }[] = [
    {
      icon: liked ? 'heart' : 'heart-outline',
      label: liked ? 'Remove from Liked Songs' : 'Add to Liked Songs',
      color: liked ? Colors.accent : Colors.textPrimary,
      onPress: () => {
        toggleLike(track.id);
        onClose();
      },
    },
    {
      icon: 'play-forward-outline',
      label: 'Play Next',
      onPress: () => {
        playNextInQueue(track);
        onClose();
      },
    },
    {
      icon: 'list-outline',
      label: 'Add to Queue',
      onPress: () => {
        addToQueue(track);
        onClose();
      },
    },
    {
      icon: 'add-circle-outline',
      label: 'Add to Playlist',
      onPress: () => {
        onClose();
        onAddToPlaylist(track);
      },
    },
  ];

  if (onRemoveFromPlaylist) {
    actions.push({
      icon: 'trash-outline',
      label: 'Remove from This Playlist',
      color: Colors.danger,
      onPress: () => {
        onRemoveFromPlaylist(track);
        onClose();
      },
    });
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <Artwork
              source={track.artwork}
              size={54}
              borderRadius={10}
              primaryColor={track.primaryColor}
              secondaryColor={track.secondaryColor}
            />
            <View style={styles.headerMeta}>
              <Text style={styles.trackTitle} numberOfLines={1}>
                {track.title}
              </Text>
              <Text style={styles.trackSub} numberOfLines={1}>
                {track.artist} â€¢ {track.album}
              </Text>
              <Text style={styles.trackMeta} numberOfLines={1}>
                {track.folder ? `${normalizeFolderPath(track.folder)}` : track.genre}
                {track.duration > 0 ? ` â€¢ ${formatDuration(track.duration)}` : ''}
                {track.bpm ? ` â€¢ ${track.bpm} BPM` : ''}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.list}>
            {actions.map((item) => (
              <Pressable
                key={item.label}
                onPress={item.onPress}
                style={({ pressed }) => [
                  styles.actionRow,
                  pressed && styles.actionPressed,
                ]}
              >
                <Ionicons
                  name={item.icon}
                  size={22}
                  color={item.color ?? Colors.textPrimary}
                />
                <Text
                  style={[
                    styles.actionText,
                    item.color ? { color: item.color } : null,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Pressable onPress={onClose} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Close</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surfaceElevated,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: 1,
    borderColor: Colors.borderStrong,
    paddingHorizontal: Spacing.lg,
    paddingBottom: 28,
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignSelf: 'center',
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  headerMeta: {
    flex: 1,
  },
  trackTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  trackSub: {
    color: Colors.textSecondary,
    fontSize: 13.5,
    marginTop: 2,
  },
  trackMeta: {
    color: Colors.textMuted,
    fontSize: 12,
    marginTop: 3,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 16,
  },
  list: {
    gap: 4,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: Radii.md,
  },
  actionPressed: {
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  actionText: {
    color: Colors.textPrimary,
    fontSize: 15.5,
    fontWeight: '600',
  },
  cancelBtn: {
    marginTop: 12,
    paddingVertical: 13,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceHighlight,
    alignItems: 'center',
  },
  cancelText: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
});
