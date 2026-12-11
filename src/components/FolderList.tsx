import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Artwork } from '@/components/Artwork';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing, formatTotalMinutes } from '@/theme/tokens';
import type { FolderGroup } from '@/types/music';

interface FolderListProps {
  folders: FolderGroup[];
  emptyTitle?: string;
  emptySubtitle?: string;
  onScanPress?: () => void;
  isScanning?: boolean;
  compact?: boolean;
}

export function FolderList({
  folders,
  emptyTitle = 'No storage folders found yet',
  emptySubtitle = 'Scan your Android device to organize songs by their storage folders.',
  onScanPress,
  isScanning,
  compact = false,
}: FolderListProps) {
  const router = useRouter();
  const { playList } = usePlayer();

  if (folders.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="folder-open-outline" size={34} color={Colors.textMuted} />
        <Text style={styles.emptyTitle}>{emptyTitle}</Text>
        <Text style={styles.emptySub}>{emptySubtitle}</Text>
        {onScanPress && (
          <Pressable
            onPress={onScanPress}
            disabled={isScanning}
            style={styles.scanBtn}
          >
            <Ionicons name="scan-outline" size={15} color="#0A0A0D" />
            <Text style={styles.scanBtnText}>
              {isScanning ? 'Scanningâ€¦' : 'Scan Phone'}
            </Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <View style={[styles.list, compact && styles.compactList]}>
      {folders.map((folder) => (
        <Pressable
          key={folder.path}
          onPress={() =>
            router.push({
              pathname: '/playlist/[id]',
              params: { id: `folder:${encodeURIComponent(folder.path)}` },
            })
          }
          style={({ pressed }) => [
            styles.card,
            pressed && { backgroundColor: Colors.surfaceHighlight },
          ]}
        >
          <Artwork
            source={folder.coverArtwork}
            size={52}
            borderRadius={10}
            primaryColor={folder.primaryColor}
            secondaryColor={folder.secondaryColor}
            iconName="folder"
          />

          <View style={styles.meta}>
            <Text style={styles.folderName} numberOfLines={1}>
              {folder.name}
            </Text>
            <Text style={styles.folderPath} numberOfLines={1}>
              Internal Storage / {folder.path}
            </Text>
            <Text style={styles.folderStats}>
              {folder.count} {folder.count === 1 ? 'song' : 'songs'}
              {folder.totalDuration > 0
                ? ` â€¢ ${formatTotalMinutes(folder.totalDuration)}`
                : ''}
            </Text>
          </View>

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              playList(folder.tracks, 0, folder.name, false);
            }}
            hitSlop={8}
            style={({ pressed }) => [
              styles.playBtn,
              pressed && { transform: [{ scale: 0.94 }] },
            ]}
            accessibilityLabel={`Play folder ${folder.name}`}
          >
            <Ionicons name="play" size={16} color="#0A0A0D" style={{ marginLeft: 2 }} />
          </Pressable>

          <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: Spacing.lg,
    gap: 10,
  },
  compactList: {
    gap: 8,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  folderName: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  folderPath: {
    color: Colors.textMuted,
    fontSize: 11.5,
    fontWeight: '500',
  },
  folderStats: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    marginHorizontal: Spacing.lg,
    padding: 28,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  scanBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  scanBtnText: {
    color: '#0A0A0D',
    fontSize: 13,
    fontWeight: '800',
  },
});
