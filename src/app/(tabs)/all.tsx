import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaylistPickerSheet } from '@/components/PlaylistModals';
import { QueueModeToggleButton, QueueModeTrackList } from '@/components/QueueModeTrackList';
import { TopSearchBar } from '@/components/TopSearchBar';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing } from '@/theme/tokens';
import type { Track } from '@/types/music';

export default function AllSongsScreen() {
  const insets = useSafeAreaInsets();
  const { allTracks, isScanning, scanDeviceMusic, importAudioFiles } = useLibrary();
  const { playTrack, playList } = usePlayer();

  const [query, setQuery] = useState('');
  const [sortAZ, setSortAZ] = useState(false);
  const [queueMode, setQueueMode] = useState(false);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? allTracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            t.album.toLowerCase().includes(q) ||
            (t.folder ?? '').toLowerCase().includes(q),
        )
      : allTracks;
    if (!sortAZ) return base;
    return [...base].sort((a, b) => a.title.localeCompare(b.title));
  }, [allTracks, query, sortAZ]);

  const handleImport = async () => {
    const picked = await importAudioFiles();
    if (picked.length > 0) {
      playTrack(picked[0], picked, 'Imported Audio');
    }
  };

  return (
    <View style={styles.root}>
      <View style={[styles.headerWrap, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerRow}>
          <View style={styles.titleCol}>
            <Text style={styles.title}>All Songs</Text>
            <Text style={styles.subtitle}>
              {allTracks.length} {allTracks.length === 1 ? 'track' : 'tracks'}
            </Text>
          </View>
          <View style={styles.headerBtns}>
            <Pressable
              onPress={scanDeviceMusic}
              style={styles.iconBtn}
              accessibilityLabel="Scan device music"
            >
              {isScanning ? (
                <ActivityIndicator size="small" color={Colors.accent} />
              ) : (
                <Ionicons name="scan-outline" size={20} color={Colors.textPrimary} />
              )}
            </Pressable>
            <Pressable
              onPress={handleImport}
              style={styles.iconBtn}
              accessibilityLabel="Import audio files"
            >
              <Ionicons name="folder-open-outline" size={20} color={Colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        <TopSearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Search all songs, artists, albums..."
          resultCount={filteredTracks.length}
        />

        <View style={styles.toolbar}>
          <View style={styles.toolbarLeft}>
            <Pressable
              onPress={() => setSortAZ((s) => !s)}
              style={styles.pillBtn}
            >
              <Ionicons name="swap-vertical" size={14} color={Colors.textSecondary} />
              <Text style={styles.pillBtnText}>{sortAZ ? 'Aâ€“Z' : 'Recent'}</Text>
            </Pressable>

            {filteredTracks.length > 0 && (
              <Pressable
                onPress={() => playList(filteredTracks, 0, 'All Songs', true)}
                style={styles.shuffleBtn}
              >
                <Ionicons name="shuffle" size={14} color={Colors.accent} />
                <Text style={styles.shuffleText}>Shuffle</Text>
              </Pressable>
            )}
          </View>

          <QueueModeToggleButton
            active={queueMode}
            onToggle={() => setQueueMode((v) => !v)}
          />
        </View>
      </View>

      <QueueModeTrackList
        tracks={filteredTracks}
        sourceLabel="All Songs"
        queueMode={queueMode}
        onQueueModeChange={setQueueMode}
        onPlayTrack={(track, list) => playTrack(track, list, 'All Songs')}
        onMorePress={setActionTrack}
        showIndex
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons
              name={query.trim() ? 'search-outline' : 'musical-notes-outline'}
              size={36}
              color={Colors.textMuted}
            />
            <Text style={styles.emptyTitle}>
              {query.trim() ? `No matches for "${query.trim()}"` : 'No songs yet'}
            </Text>
            <Text style={styles.emptySub}>
              {query.trim()
                ? 'Try a different song title, artist, or folder.'
                : 'Scan your Android device or import audio files to fill your library.'}
            </Text>
            {!query.trim() && (
              <View style={styles.emptyActions}>
                <Pressable onPress={scanDeviceMusic} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>
                    {isScanning ? 'Scanningâ€¦' : 'Scan Phone'}
                  </Text>
                </Pressable>
                <Pressable onPress={handleImport} style={styles.secondaryBtn}>
                  <Text style={styles.secondaryBtnText}>Import Files</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
      />

      <TrackActionSheet
        track={actionTrack}
        visible={Boolean(actionTrack)}
        onClose={() => setActionTrack(null)}
        onAddToPlaylist={(t) => setPickerTrack(t)}
      />

      <PlaylistPickerSheet
        track={pickerTrack}
        visible={Boolean(pickerTrack)}
        onClose={() => setPickerTrack(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  headerWrap: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
  },
  titleCol: {
    gap: 2,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  headerBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
  },
  toolbarLeft: {
    flexDirection: 'row',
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
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillBtnText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  shuffleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accentSoft,
  },
  shuffleText: {
    color: Colors.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  listContent: {
    paddingVertical: 12,
    paddingBottom: 32,
  },
  emptyBox: {
    margin: Spacing.lg,
    padding: 30,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  primaryBtnText: {
    color: '#0A0A0D',
    fontSize: 13,
    fontWeight: '800',
  },
  secondaryBtn: {
    backgroundColor: Colors.surfaceHighlight,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  secondaryBtnText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
});
