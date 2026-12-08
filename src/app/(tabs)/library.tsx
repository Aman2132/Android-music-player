import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/Artwork';
import { CreatePlaylistModal, PlaylistPickerSheet } from '@/components/PlaylistModals';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { TrackRow } from '@/components/TrackRow';
import { ScanStatus } from '@/components/ScanStatus';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing } from '@/theme/tokens';
import type { Track } from '@/types/music';

type LibraryTab = 'all' | 'playlists' | 'liked' | 'device' | 'artists' | 'folders';

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    allTracks,
    likedTracks,
    localTracks,
    allPlaylists,
    isScanning,
    scanMessage,
    scanDeviceMusic,
    importAudioFiles,
    createPlaylist,
    folders,
  } = useLibrary();
  const { playTrack } = usePlayer();

  const [tab, setTab] = useState<LibraryTab>('all');
  const [sortAZ, setSortAZ] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);

  const sortedPlaylists = useMemo(() => {
    const base = [...allPlaylists];
    if (sortAZ) {
      base.sort((a, b) => a.title.localeCompare(b.title));
    }
    return base;
  }, [allPlaylists, sortAZ]);

  const artistGroups = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (const track of allTracks) {
      const existing = map.get(track.artist) ?? [];
      existing.push(track);
      map.set(track.artist, existing);
    }
    const list = Array.from(map.entries()).map(([artist, tracks]) => ({
      artist,
      tracks,
      sample: tracks[0],
    }));
    if (sortAZ) {
      list.sort((a, b) => a.artist.localeCompare(b.artist));
    }
    return list;
  }, [allTracks, sortAZ]);

  const handleImport = async () => {
    const picked = await importAudioFiles();
    if (picked.length > 0) {
      playTrack(picked[0], picked, 'Imported Audio');
    }
  };

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.titleRow}>
          <View style={styles.avatar}>
            <Ionicons name="musical-notes" size={18} color="#0A0A0D" />
          </View>
          <Text style={styles.title}>Your Library</Text>
        </View>

        <View style={styles.headerBtns}>
          <Pressable onPress={() => router.push('/library-settings')} style={styles.iconBtn} accessibilityLabel="Library settings">
            <Ionicons name="settings-outline" size={21} color={Colors.textPrimary} />
          </Pressable>
          <Pressable
            onPress={scanDeviceMusic}
            style={styles.iconBtn}
            accessibilityLabel="Scan device music"
          >
            {isScanning ? (
              <ActivityIndicator size="small" color={Colors.accent} />
            ) : (
              <Ionicons name="scan-outline" size={21} color={Colors.textPrimary} />
            )}
          </Pressable>
          <Pressable
            onPress={handleImport}
            style={styles.iconBtn}
            accessibilityLabel="Import audio files"
          >
            <Ionicons name="folder-open-outline" size={21} color={Colors.textPrimary} />
          </Pressable>
          <Pressable
            onPress={() => setShowCreateModal(true)}
            style={styles.iconBtn}
            accessibilityLabel="Create playlist"
          >
            <Ionicons name="add" size={25} color={Colors.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Filter & Sort Strip */}
      <View style={styles.controlsBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'playlists', label: 'Playlists' },
              { id: 'liked', label: `Liked (${likedTracks.length})` },
              { id: 'device', label: `On Device (${localTracks.length})` },
              { id: 'artists', label: 'Artists' },
              { id: 'folders', label: 'Folders' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => item.id === 'liked' ? router.navigate('/liked') : setTab(item.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          onPress={() => setSortAZ((s) => !s)}
          style={styles.sortBtn}
        >
          <Ionicons name="swap-vertical" size={15} color={Colors.textSecondary} />
          <Text style={styles.sortText}>{sortAZ ? 'A–Z' : 'Recent'}</Text>
        </Pressable>
      </View>

      <FlatList
        data={tab === 'device' ? localTracks : tab === 'liked' ? likedTracks : []}
        keyExtractor={(track) => track.id}
        renderItem={({ item: track, index }) => <TrackRow track={track} index={index} showIndex
          onPress={() => playTrack(track, tab === 'device' ? localTracks : likedTracks, tab === 'device' ? 'On-Device Audio' : 'Liked Songs')}
          onMorePress={setActionTrack} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        ListHeaderComponent={<>
        <ScanStatus />
        {tab === 'folders' && <View style={styles.listWrap}>
          {folders.length === 0 && <Text style={styles.plSub}>Scan your phone to discover music folders.</Text>}
          {folders.map((folder) => <Pressable key={folder.path} style={styles.playlistRow}
            onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: `folder:${encodeURIComponent(folder.path)}` } })}>
            <Ionicons name="folder-outline" size={28} color={Colors.accent} />
            <View style={styles.plMeta}><Text style={styles.plTitle} numberOfLines={2}>{folder.path}</Text><Text style={styles.plSub}>{folder.count} audio files</Text></View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </Pressable>)}
        </View>}
        {(tab === 'all' || tab === 'playlists') && (
          <View style={styles.listWrap}>
            {sortedPlaylists.map((pl) => {
              const iconName =
                pl.id === 'liked'
                  ? 'heart'
                  : pl.id === 'device'
                    ? 'phone-portrait-outline'
                    : 'musical-notes';
              return (
                <Pressable
                  key={pl.id}
                  onPress={() =>
                    router.push({
                      pathname: '/playlist/[id]',
                      params: { id: pl.id },
                    })
                  }
                  style={({ pressed }) => [
                    styles.playlistRow,
                    pressed && { backgroundColor: 'rgba(255,255,255,0.05)' },
                  ]}
                >
                  <Artwork
                    source={pl.coverArtwork}
                    size={60}
                    borderRadius={10}
                    primaryColor={pl.accentColor}
                    secondaryColor={pl.secondaryColor}
                    iconName={iconName}
                  />
                  <View style={styles.plMeta}>
                    <View style={styles.plTitleRow}>
                      {pl.isSystem && (
                        <Ionicons
                          name="pin"
                          size={13}
                          color={Colors.accent}
                          style={{ marginRight: 5 }}
                        />
                      )}
                      <Text style={styles.plTitle} numberOfLines={1}>
                        {pl.title}
                      </Text>
                    </View>
                    <Text style={styles.plSub} numberOfLines={1}>
                      {pl.subtitle} • {pl.trackIds.length}{' '}
                      {pl.trackIds.length === 1 ? 'song' : 'songs'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
                </Pressable>
              );
            })}
          </View>
        )}

        {tab === 'liked' && (
          <View style={styles.tracksSection}>
            {likedTracks.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="heart-outline" size={34} color={Colors.textMuted} />
                <Text style={styles.emptyTitle}>No liked songs yet</Text>
                <Text style={styles.emptySub}>
                  Tap the heart icon on any track to save it here.
                </Text>
              </View>
            ) : null}
          </View>
        )}

        {tab === 'device' && (
          <View style={styles.tracksSection}>
            <View style={styles.deviceCtaCard}>
              <Text style={styles.ctaTitle}>Local Android Storage</Text>
              <Text style={styles.ctaSub}>
                {scanMessage ??
                  'Scan MediaStore for MP3, M4A, FLAC & WAV songs or import files directly.'}
              </Text>
              <View style={styles.ctaRow}>
                <Pressable onPress={scanDeviceMusic} style={styles.ctaPrimary}>
                  <Text style={styles.ctaPrimaryText}>
                    {isScanning ? 'Scanning…' : 'Scan Phone'}
                  </Text>
                </Pressable>
                <Pressable onPress={handleImport} style={styles.ctaSecondary}>
                  <Text style={styles.ctaSecondaryText}>Import Files</Text>
                </Pressable>
              </View>
            </View>

          </View>
        )}

        {tab === 'artists' && (
          <View style={styles.listWrap}>
            {artistGroups.map((group) => (
              <Pressable
                key={group.artist}
                onPress={() =>
                  playTrack(group.tracks[0], group.tracks, group.artist)
                }
                style={({ pressed }) => [
                  styles.playlistRow,
                  pressed && { backgroundColor: 'rgba(255,255,255,0.05)' },
                ]}
              >
                <Artwork
                  source={group.sample.artwork}
                  size={56}
                  borderRadius={28}
                  primaryColor={group.sample.primaryColor}
                  secondaryColor={group.sample.secondaryColor}
                />
                <View style={styles.plMeta}>
                  <Text style={styles.plTitle} numberOfLines={1}>
                    {group.artist}
                  </Text>
                  <Text style={styles.plSub}>
                    Artist • {group.tracks.length}{' '}
                    {group.tracks.length === 1 ? 'track' : 'tracks'}
                  </Text>
                </View>
                <Ionicons name="play-circle" size={28} color={Colors.accent} />
              </Pressable>
            ))}
          </View>
        )}
        </>}
      />

      <CreatePlaylistModal
        visible={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSubmit={(title) => {
          const created = createPlaylist(title);
          router.push({
            pathname: '/playlist/[id]',
            params: { id: created.id },
          });
        }}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  headerBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  chipsRow: {
    paddingLeft: Spacing.lg,
    paddingRight: 8,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  chipText: {
    color: Colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#0A0A0D',
    fontWeight: '700',
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  sortText: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  scrollContent: {
    paddingVertical: 14,
    paddingBottom: 32,
  },
  listWrap: {
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: Radii.md,
  },
  plMeta: {
    flex: 1,
  },
  plTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  plTitle: {
    color: Colors.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
  },
  plSub: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    marginTop: 3,
  },
  tracksSection: {
    gap: 6,
  },
  deviceCtaCard: {
    marginHorizontal: Spacing.lg,
    marginBottom: 10,
    padding: 16,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    gap: 8,
  },
  ctaTitle: {
    color: Colors.textPrimary,
    fontSize: 15.5,
    fontWeight: '800',
  },
  ctaSub: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  ctaRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  ctaPrimary: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  ctaPrimaryText: {
    color: '#0A0A0D',
    fontSize: 13,
    fontWeight: '800',
  },
  ctaSecondary: {
    backgroundColor: Colors.surfaceHighlight,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.pill,
  },
  ctaSecondaryText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyBox: {
    margin: Spacing.lg,
    padding: 32,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceElevated,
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
  },
});
