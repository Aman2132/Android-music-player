import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FolderList } from '@/components/FolderList';
import { PlaylistPickerSheet } from '@/components/PlaylistModals';
import { QueueModeToggleButton, QueueModeTrackList } from '@/components/QueueModeTrackList';
import { ScanStatus } from '@/components/ScanStatus';
import { TopSearchBar } from '@/components/TopSearchBar';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing } from '@/theme/tokens';
import type { Track } from '@/types/music';

type DeviceMode = 'songs' | 'folders';

export default function OnDeviceScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    localTracks,
    visibleFolders,
    isScanning,
    scanDeviceMusic,
    importAudioFiles,
  } = useLibrary();
  const { playTrack, playList } = usePlayer();

  const [mode, setMode] = useState<DeviceMode>('songs');
  const [query, setQuery] = useState('');
  const [sortAZ, setSortAZ] = useState(false);
  const [queueMode, setQueueMode] = useState(false);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);

  const trimmed = query.trim().toLowerCase();

  const filteredSongs = useMemo(() => {
    const base = trimmed
      ? localTracks.filter(
          (t) =>
            t.title.toLowerCase().includes(trimmed) ||
            t.artist.toLowerCase().includes(trimmed) ||
            t.album.toLowerCase().includes(trimmed) ||
            (t.folder ?? '').toLowerCase().includes(trimmed),
        )
      : localTracks;
    if (!sortAZ) return base;
    return [...base].sort((a, b) => a.title.localeCompare(b.title));
  }, [localTracks, trimmed, sortAZ]);

  const filteredFolders = useMemo(() => {
    const base = trimmed
      ? visibleFolders.filter(
          (f) =>
            f.name.toLowerCase().includes(trimmed) ||
            f.path.toLowerCase().includes(trimmed) ||
            f.tracks.some(
              (t) =>
                t.title.toLowerCase().includes(trimmed) ||
                t.artist.toLowerCase().includes(trimmed),
            ),
        )
      : visibleFolders;
    if (!sortAZ) return base;
    return [...base].sort((a, b) => a.name.localeCompare(b.name));
  }, [visibleFolders, trimmed, sortAZ]);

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
            <Text style={styles.title}>On Device</Text>
            <Text style={styles.subtitle}>
              {localTracks.length} {localTracks.length === 1 ? 'song' : 'songs'} â€¢{' '}
              {visibleFolders.length}{' '}
              {visibleFolders.length === 1 ? 'folder' : 'folders'}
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
            <Pressable
              onPress={() => router.push('/library-settings')}
              style={styles.iconBtn}
              accessibilityLabel="Library settings"
            >
              <Ionicons name="settings-outline" size={20} color={Colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        <TopSearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={
            mode === 'songs'
              ? 'Search on-device songs...'
              : 'Search Android storage folders...'
          }
          resultCount={
            mode === 'songs' ? filteredSongs.length : filteredFolders.length
          }
        />

        <View style={styles.toolbar}>
          <View style={styles.segmentWrap}>
            <Pressable
              onPress={() => setMode('songs')}
              style={[styles.segmentBtn, mode === 'songs' && styles.segmentBtnActive]}
            >
              <Text
                style={[
                  styles.segmentText,
                  mode === 'songs' && styles.segmentTextActive,
                ]}
              >
                Songs ({localTracks.length})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setMode('folders')}
              style={[styles.segmentBtn, mode === 'folders' && styles.segmentBtnActive]}
            >
              <Text
                style={[
                  styles.segmentText,
                  mode === 'folders' && styles.segmentTextActive,
                ]}
              >
                Folders ({visibleFolders.length})
              </Text>
            </Pressable>
          </View>

          <View style={styles.toolbarRight}>
            <Pressable
              onPress={() => setSortAZ((s) => !s)}
              style={styles.pillBtn}
            >
              <Ionicons name="swap-vertical" size={14} color={Colors.textSecondary} />
              <Text style={styles.pillBtnText}>{sortAZ ? 'Aâ€“Z' : 'Default'}</Text>
            </Pressable>

            {mode === 'songs' && (
              <QueueModeToggleButton
                active={queueMode}
                onToggle={() => setQueueMode((v) => !v)}
                compact
              />
            )}
          </View>
        </View>
      </View>

      {mode === 'songs' ? (
        <QueueModeTrackList
          tracks={filteredSongs}
          sourceLabel="On-Device Audio"
          queueMode={queueMode}
          onQueueModeChange={setQueueMode}
          onPlayTrack={(track, list) =>
            playTrack(track, list, 'On-Device Audio')
          }
          onMorePress={setActionTrack}
          showIndex
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.headerBannerWrap}>
              <ScanStatus />
              {filteredSongs.length > 0 && !queueMode && (
                <View style={styles.quickActionRow}>
                  <Pressable
                    onPress={() =>
                      playList(filteredSongs, 0, 'On-Device Audio', false)
                    }
                    style={styles.playAllBtn}
                  >
                    <Ionicons name="play" size={14} color="#0A0A0D" />
                    <Text style={styles.playAllText}>Play All</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      playList(filteredSongs, 0, 'On-Device Audio', true)
                    }
                    style={styles.shuffleBtn}
                  >
                    <Ionicons name="shuffle" size={14} color={Colors.accent} />
                    <Text style={styles.shuffleText}>Shuffle</Text>
                  </Pressable>
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons
                name={trimmed ? 'search-outline' : 'phone-portrait-outline'}
                size={36}
                color={Colors.textMuted}
              />
              <Text style={styles.emptyTitle}>
                {trimmed
                  ? `No on-device matches for "${query.trim()}"`
                  : 'No device audio scanned yet'}
              </Text>
              <Text style={styles.emptySub}>
                {trimmed
                  ? 'Try another track title, artist, or folder name.'
                  : 'Tap Scan or Import above to load music from your Android storage.'}
              </Text>
            </View>
          }
        />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
        >
          <ScanStatus />
          <FolderList
            folders={filteredFolders}
            emptyTitle={
              trimmed
                ? `No folders match "${query.trim()}"`
                : 'No Android folders discovered yet'
            }
            emptySubtitle={
              trimmed
                ? 'Try a different folder name or song title.'
                : 'Scan your phone storage to group songs by their Android storage folder.'
            }
            onScanPress={trimmed ? undefined : scanDeviceMusic}
            isScanning={isScanning}
          />
        </ScrollView>
      )}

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
    gap: 8,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radii.pill,
    padding: 3,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  segmentBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  segmentBtnActive: {
    backgroundColor: Colors.accent,
  },
  segmentText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  segmentTextActive: {
    color: '#0A0A0D',
  },
  toolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillBtnText: {
    color: Colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  listContent: {
    paddingVertical: 12,
    paddingBottom: 32,
  },
  headerBannerWrap: {
    gap: 6,
    marginBottom: 8,
  },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  playAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accent,
  },
  playAllText: {
    color: '#0A0A0D',
    fontSize: 12.5,
    fontWeight: '800',
  },
  shuffleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accentSoft,
  },
  shuffleText: {
    color: Colors.accent,
    fontSize: 12.5,
    fontWeight: '700',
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
});
