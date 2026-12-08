import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/Artwork';
import { MiniPlayer } from '@/components/MiniPlayer';
import { CreatePlaylistModal, PlaylistPickerSheet } from '@/components/PlaylistModals';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { TrackRow } from '@/components/TrackRow';
import { ScanStatus } from '@/components/ScanStatus';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing, formatTotalMinutes, hexToRgba } from '@/theme/tokens';
import type { Track } from '@/types/music';

export default function PlaylistDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    getPlaylistById,
    getPlaylistTracks,
    renamePlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    scanDeviceMusic,
    importAudioFiles,
    isScanning,
    isImporting,
    isHydrated,
  } = useLibrary();
  const {
    currentTrack,
    isPlaying,
    shuffle,
    playTrack,
    playList,
    togglePlayPause,
    toggleShuffle,
  } = usePlayer();

  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [showRename, setShowRename] = useState(false);

  const playlist = id ? getPlaylistById(id) : undefined;
  const tracks = useMemo(
    () => (playlist ? getPlaylistTracks(playlist) : []),
    [playlist, getPlaylistTracks],
  );

  if (id === 'liked') return <Redirect href="/liked" />;

  if (!playlist) {
    return (
      <View style={[styles.root, styles.centered]}>
        <Text style={styles.notFoundText}>Playlist not found</Text>
        <Pressable onPress={() => router.back()} style={styles.backFallbackBtn}>
          <Text style={styles.backFallbackLabel}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const totalSeconds = tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  const isCustom = !playlist.isSystem && playlist.id.startsWith('pl-');
  const isPlayingFromThis =
    Boolean(currentTrack) && tracks.some((t) => t.id === currentTrack?.id);

  const handleMainPlay = () => {
    if (tracks.length === 0) return;
    if (isPlayingFromThis) {
      togglePlayPause();
    } else {
      playList(tracks, 0, playlist.title, false);
    }
  };

  const handleDeletePlaylist = () => {
    Alert.alert(
      'Delete Playlist',
      `Delete "${playlist.title}"? Your songs stay safe in your library.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deletePlaylist(playlist.id);
            router.back();
          },
        },
      ],
    );
  };

  const iconName =
    playlist.id === 'liked'
      ? 'heart'
      : playlist.id === 'device'
        ? 'phone-portrait-outline'
        : 'musical-notes';

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={[
          hexToRgba(playlist.accentColor, 0.56),
          hexToRgba(playlist.secondaryColor, 0.16),
          Colors.bg,
        ]}
        locations={[0, 0.34, 0.62]}
        style={StyleSheet.absoluteFill}
      />

      {/* Top Navigation */}
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.navCircle}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </Pressable>

        {isCustom && (
          <View style={styles.customActions}>
            <Pressable
              onPress={() => setShowRename(true)}
              style={styles.navCircle}
              accessibilityLabel="Rename playlist"
            >
              <Ionicons name="pencil-outline" size={18} color={Colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={handleDeletePlaylist}
              style={styles.navCircle}
              accessibilityLabel="Delete playlist"
            >
              <Ionicons name="trash-outline" size={18} color={Colors.danger} />
            </Pressable>
          </View>
        )}
      </View>

      <FlatList
        data={tracks}
        keyExtractor={(track, index) => `${track.id}-${index}`}
        initialNumToRender={16}
        renderItem={({ item: track, index }) => <TrackRow track={track} index={index} showIndex
          onPress={() => playTrack(track, tracks, playlist.title)} onMorePress={setActionTrack} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        ListHeaderComponent={<>
        {/* Hero Artwork & Info */}
        <View style={styles.hero}>
          <View style={styles.artworkShadow}>
            <Artwork
              source={playlist.coverArtwork ?? tracks[0]?.artwork ?? null}
              size={200}
              borderRadius={16}
              primaryColor={playlist.accentColor}
              secondaryColor={playlist.secondaryColor}
              iconName={iconName}
            />
          </View>

          <Text style={styles.title}>{playlist.title}</Text>
          <Text style={styles.description}>{playlist.description}</Text>

          <Text style={styles.metaStats}>
            {playlist.subtitle} • {tracks.length}{' '}
            {tracks.length === 1 ? 'song' : 'songs'}
            {totalSeconds > 0 ? ` • ${formatTotalMinutes(totalSeconds)}` : ''}
          </Text>
        </View>

        {/* Transport Action Bar */}
        <View style={styles.actionBar}>
          <View style={styles.leftActions}>
            {playlist.id === 'device' && (
              <>
                <Pressable disabled={isScanning || !isHydrated} onPress={scanDeviceMusic} style={styles.pillBtn}>
                  {isScanning ? <ActivityIndicator size="small" color={Colors.accent} /> : <Ionicons name="scan-outline" size={16} color={Colors.textPrimary} />}
                  <Text style={styles.pillBtnText}>{isScanning ? 'Scanning…' : 'Scan'}</Text>
                </Pressable>
                <Pressable disabled={isImporting || !isHydrated} onPress={importAudioFiles} style={styles.pillBtn}>
                  <Ionicons name="folder-open-outline" size={16} color={Colors.textPrimary} />
                  <Text style={styles.pillBtnText}>{isImporting ? 'Importing…' : 'Import'}</Text>
                </Pressable>
              </>
            )}
          </View>

          <View style={styles.rightActions}>
            <Pressable
              onPress={() => {
                if (tracks.length > 0) {
                  playList(tracks, 0, playlist.title, true);
                } else {
                  toggleShuffle();
                }
              }}
              style={styles.shuffleBtn}
              accessibilityLabel="Shuffle play"
            >
              <Ionicons
                name="shuffle"
                size={24}
                color={shuffle ? Colors.accent : Colors.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={handleMainPlay}
              style={({ pressed }) => [
                styles.playFab,
                tracks.length === 0 && { opacity: 0.4 },
                pressed && { transform: [{ scale: 0.95 }] },
              ]}
            >
              <Ionicons
                name={isPlayingFromThis && isPlaying ? 'pause' : 'play'}
                size={26}
                color="#0A0A0D"
                style={!(isPlayingFromThis && isPlaying) ? { marginLeft: 2 } : undefined}
              />
            </Pressable>
          </View>
        </View>

        {(playlist.id === 'device' || playlist.id.startsWith('folder:')) && <ScanStatus />}
        </>}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="musical-notes-outline" size={34} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>Nothing here yet</Text>
            <Text style={styles.emptySub}>
              {playlist.id === 'device'
                ? 'Tap Scan or Import above to load audio files from your Android phone.'
                : 'Add tracks using the "..." menu on any song in Home or Search.'}
            </Text>
          </View>
        }
      />

      {/* Docked MiniPlayer */}
      <View style={{ paddingBottom: insets.bottom + 4, backgroundColor: Colors.bg }}>
        <MiniPlayer />
      </View>

      <TrackActionSheet
        track={actionTrack}
        visible={Boolean(actionTrack)}
        onClose={() => setActionTrack(null)}
        onAddToPlaylist={(t) => setPickerTrack(t)}
        onRemoveFromPlaylist={
          isCustom
            ? (t) => removeTrackFromPlaylist(playlist.id, t.id)
            : undefined
        }
      />

      <PlaylistPickerSheet
        track={pickerTrack}
        visible={Boolean(pickerTrack)}
        onClose={() => setPickerTrack(null)}
      />

      <CreatePlaylistModal
        visible={showRename}
        initialTitle={playlist.title}
        heading="Rename Playlist"
        submitLabel="Save"
        onClose={() => setShowRename(false)}
        onSubmit={(nextTitle) => renamePlaylist(playlist.id, nextTitle)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  notFoundText: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  backFallbackBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: Radii.pill,
  },
  backFallbackLabel: {
    color: '#0A0A0D',
    fontWeight: '700',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: 6,
    zIndex: 10,
  },
  navCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(10, 10, 13, 0.55)',
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customActions: {
    flexDirection: 'row',
    gap: 8,
  },
  scrollContent: {
    paddingBottom: 28,
  },
  hero: {
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: 8,
    gap: 10,
  },
  artworkShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 16,
    marginBottom: 6,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  description: {
    color: Colors.textSecondary,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
  metaStats: {
    color: Colors.textMuted,
    fontSize: 12.5,
    fontWeight: '600',
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 18,
  },
  leftActions: {
    flexDirection: 'row',
    gap: 8,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  pillBtnText: {
    color: Colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  shuffleBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playFab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  list: {
    gap: 2,
  },
  emptyBox: {
    marginHorizontal: Spacing.lg,
    padding: 30,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  emptySub: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
});
