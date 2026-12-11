import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/Artwork';
import { MiniPlayer } from '@/components/MiniPlayer';
import {
  AddSongsToPlaylistSheet,
  CreatePlaylistModal,
  PlaylistPickerSheet,
} from '@/components/PlaylistModals';
import { QueueModeToggleButton, QueueModeTrackList } from '@/components/QueueModeTrackList';
import { ScanStatus } from '@/components/ScanStatus';
import { TopSearchBar } from '@/components/TopSearchBar';
import { TrackActionSheet } from '@/components/TrackActionSheet';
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

  const [query, setQuery] = useState('');
  const [queueMode, setQueueMode] = useState(false);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [showRename, setShowRename] = useState(false);
  const [showAddSongs, setShowAddSongs] = useState(false);

  const playlist = id ? getPlaylistById(id) : undefined;
  const tracks = useMemo(
    () => (playlist ? getPlaylistTracks(playlist) : []),
    [playlist, getPlaylistTracks],
  );

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q),
    );
  }, [tracks, query]);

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
  const isFolder = playlist.id.startsWith('folder:');
  const isPlayingFromThis =
    Boolean(currentTrack) && tracks.some((t) => t.id === currentTrack?.id);

  const handleMainPlay = () => {
    if (filteredTracks.length === 0) return;
    if (isPlayingFromThis && !query.trim()) {
      togglePlayPause();
    } else {
      playList(filteredTracks, 0, playlist.title, false);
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
        : isFolder
          ? 'folder'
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

        <View style={styles.topRightActions}>
          {isCustom && (
            <>
              <Pressable
                onPress={() => setShowAddSongs(true)}
                style={styles.addSongsTopBtn}
                accessibilityLabel="Add songs to playlist"
              >
                <Ionicons name="add" size={16} color="#0A0A0D" />
                <Text style={styles.addSongsTopText}>Add Songs</Text>
              </Pressable>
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
            </>
          )}
        </View>
      </View>

      <QueueModeTrackList
        tracks={filteredTracks}
        sourceLabel={playlist.title}
        queueMode={queueMode}
        onQueueModeChange={setQueueMode}
        onPlayTrack={(track, list) => playTrack(track, list, playlist.title)}
        onMorePress={setActionTrack}
        showIndex
        contentContainerStyle={styles.scrollContent}
        ListHeaderComponent={
          <>
            {/* Hero Artwork & Info */}
            <View style={styles.hero}>
              <View style={styles.artworkShadow}>
                <Artwork
                  source={playlist.coverArtwork ?? tracks[0]?.artwork ?? null}
                  size={180}
                  borderRadius={16}
                  primaryColor={playlist.accentColor}
                  secondaryColor={playlist.secondaryColor}
                  iconName={iconName}
                />
              </View>

              <Text style={styles.title}>{playlist.title}</Text>
              <Text style={styles.description}>{playlist.description}</Text>

              <Text style={styles.metaStats}>
                {playlist.subtitle} â€¢ {tracks.length}{' '}
                {tracks.length === 1 ? 'song' : 'songs'}
                {totalSeconds > 0 ? ` â€¢ ${formatTotalMinutes(totalSeconds)}` : ''}
              </Text>
            </View>

            <View style={styles.searchWrap}>
              <TopSearchBar
                value={query}
                onChangeText={setQuery}
                placeholder={`Search in ${playlist.title}...`}
                resultCount={filteredTracks.length}
              />
            </View>

            {/* Transport Action Bar */}
            <View style={styles.actionBar}>
              <View style={styles.leftActions}>
                {playlist.id === 'device' && (
                  <>
                    <Pressable
                      disabled={isScanning || !isHydrated}
                      onPress={scanDeviceMusic}
                      style={styles.pillBtn}
                    >
                      {isScanning ? (
                        <ActivityIndicator size="small" color={Colors.accent} />
                      ) : (
                        <Ionicons name="scan-outline" size={15} color={Colors.textPrimary} />
                      )}
                      <Text style={styles.pillBtnText}>
                        {isScanning ? 'Scanningâ€¦' : 'Scan'}
                      </Text>
                    </Pressable>
                    <Pressable
                      disabled={isImporting || !isHydrated}
                      onPress={importAudioFiles}
                      style={styles.pillBtn}
                    >
                      <Ionicons name="folder-open-outline" size={15} color={Colors.textPrimary} />
                      <Text style={styles.pillBtnText}>
                        {isImporting ? 'Importingâ€¦' : 'Import'}
                      </Text>
                    </Pressable>
                  </>
                )}

                {isCustom && (
                  <Pressable
                    onPress={() => setShowAddSongs(true)}
                    style={styles.pillBtn}
                  >
                    <Ionicons name="add-circle-outline" size={15} color={Colors.accent} />
                    <Text style={styles.pillBtnText}>Add Songs</Text>
                  </Pressable>
                )}

                <QueueModeToggleButton
                  active={queueMode}
                  onToggle={() => setQueueMode((v) => !v)}
                  compact
                />
              </View>

              <View style={styles.rightActions}>
                <Pressable
                  onPress={() => {
                    if (filteredTracks.length > 0) {
                      playList(filteredTracks, 0, playlist.title, true);
                    } else {
                      toggleShuffle();
                    }
                  }}
                  style={styles.shuffleBtn}
                  accessibilityLabel="Shuffle play"
                >
                  <Ionicons
                    name="shuffle"
                    size={22}
                    color={shuffle ? Colors.accent : Colors.textSecondary}
                  />
                </Pressable>

                <Pressable
                  onPress={handleMainPlay}
                  style={({ pressed }) => [
                    styles.playFab,
                    filteredTracks.length === 0 && { opacity: 0.4 },
                    pressed && { transform: [{ scale: 0.95 }] },
                  ]}
                >
                  <Ionicons
                    name={isPlayingFromThis && isPlaying ? 'pause' : 'play'}
                    size={24}
                    color="#0A0A0D"
                    style={!(isPlayingFromThis && isPlaying) ? { marginLeft: 2 } : undefined}
                  />
                </Pressable>
              </View>
            </View>

            {(playlist.id === 'device' || isFolder) && <ScanStatus />}
          </>
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons
              name={query.trim() ? 'search-outline' : 'musical-notes-outline'}
              size={34}
              color={Colors.textMuted}
            />
            <Text style={styles.emptyTitle}>
              {query.trim() ? `No matches for "${query.trim()}"` : 'Nothing here yet'}
            </Text>
            <Text style={styles.emptySub}>
              {query.trim()
                ? 'Try a different song title or artist in this list.'
                : playlist.id === 'device'
                  ? 'Tap Scan or Import above to load audio files from your Android phone.'
                  : isCustom
                    ? 'Tap "Add Songs" to pick tracks from your library for this playlist.'
                    : 'Add tracks using the menu on any song.'}
            </Text>
            {isCustom && !query.trim() && (
              <Pressable
                onPress={() => setShowAddSongs(true)}
                style={styles.emptyAddBtn}
              >
                <Ionicons name="add" size={16} color="#0A0A0D" />
                <Text style={styles.emptyAddText}>Add Songs</Text>
              </Pressable>
            )}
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

      {isCustom && (
        <AddSongsToPlaylistSheet
          playlistId={playlist.id}
          visible={showAddSongs}
          onClose={() => setShowAddSongs(false)}
        />
      )}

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
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addSongsTopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  addSongsTopText: {
    color: '#0A0A0D',
    fontSize: 12.5,
    fontWeight: '800',
  },
  scrollContent: {
    paddingBottom: 28,
  },
  hero: {
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: 8,
    gap: 8,
  },
  artworkShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.55,
    shadowRadius: 24,
    elevation: 16,
    marginBottom: 4,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  description: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  metaStats: {
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  searchWrap: {
    paddingTop: 14,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 14,
    gap: 8,
  },
  leftActions: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  pillBtnText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  shuffleBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playFab: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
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
  emptyAddBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  emptyAddText: {
    color: '#0A0A0D',
    fontSize: 13,
    fontWeight: '800',
  },
});
