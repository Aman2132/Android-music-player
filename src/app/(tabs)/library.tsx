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

import { Artwork } from '@/components/Artwork';
import { FolderList } from '@/components/FolderList';
import { CreatePlaylistModal } from '@/components/PlaylistModals';
import { ScanStatus } from '@/components/ScanStatus';
import { TopSearchBar } from '@/components/TopSearchBar';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing, hexToRgba } from '@/theme/tokens';
import type { Track } from '@/types/music';

type LibraryTab = 'playlists' | 'folders' | 'artists';

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    allTracks,
    allPlaylists,
    visibleFolders,
    isScanning,
    scanDeviceMusic,
    importAudioFiles,
    createPlaylist,
  } = useLibrary();
  const { playTrack } = usePlayer();

  const [tab, setTab] = useState<LibraryTab>('playlists');
  const [query, setQuery] = useState('');
  const [sortAZ, setSortAZ] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const trimmed = query.trim().toLowerCase();

  const filteredPlaylists = useMemo(() => {
    const base = trimmed
      ? allPlaylists.filter(
          (pl) =>
            pl.title.toLowerCase().includes(trimmed) ||
            pl.subtitle.toLowerCase().includes(trimmed),
        )
      : [...allPlaylists];
    if (sortAZ) {
      base.sort((a, b) => a.title.localeCompare(b.title));
    }
    return base;
  }, [allPlaylists, trimmed, sortAZ]);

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
      : [...visibleFolders];
    if (sortAZ) {
      base.sort((a, b) => a.name.localeCompare(b.name));
    }
    return base;
  }, [visibleFolders, trimmed, sortAZ]);

  const artistGroups = useMemo(() => {
    const map = new Map<string, Track[]>();
    for (const track of allTracks) {
      const existing = map.get(track.artist) ?? [];
      existing.push(track);
      map.set(track.artist, existing);
    }
    const list = Array.from(map.entries())
      .filter(([artist]) =>
        trimmed ? artist.toLowerCase().includes(trimmed) : true,
      )
      .map(([artist, tracks]) => ({
        artist,
        tracks,
        sample: tracks[0],
      }));
    if (sortAZ) {
      list.sort((a, b) => a.artist.localeCompare(b.artist));
    }
    return list;
  }, [allTracks, trimmed, sortAZ]);

  const handleImport = async () => {
    const picked = await importAudioFiles();
    if (picked.length > 0) {
      playTrack(picked[0], picked, 'Imported Audio');
    }
  };

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={[styles.headerWrap, { paddingTop: insets.top + 10 }]}>
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <View style={styles.avatar}>
              <Ionicons name="albums" size={17} color="#0A0A0D" />
            </View>
            <Text style={styles.title}>Library</Text>
          </View>

          <View style={styles.headerBtns}>
            <Pressable
              onPress={() => router.push('/library-settings')}
              style={styles.iconBtn}
              accessibilityLabel="Library settings"
            >
              <Ionicons name="settings-outline" size={20} color={Colors.textPrimary} />
            </Pressable>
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
              onPress={() => setShowCreateModal(true)}
              style={styles.createIconBtn}
              accessibilityLabel="Create playlist"
            >
              <Ionicons name="add" size={22} color="#0A0A0D" />
            </Pressable>
          </View>
        </View>

        <TopSearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={
            tab === 'playlists'
              ? 'Search playlists...'
              : tab === 'folders'
                ? 'Search Android folders...'
                : 'Search artists...'
          }
          resultCount={
            tab === 'playlists'
              ? filteredPlaylists.length
              : tab === 'folders'
                ? filteredFolders.length
                : artistGroups.length
          }
        />

        {/* Filter & Sort Strip */}
        <View style={styles.controlsBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {(
              [
                { id: 'playlists', label: `Playlists (${allPlaylists.length})` },
                { id: 'folders', label: `Folders (${visibleFolders.length})` },
                { id: 'artists', label: 'Artists' },
              ] as const
            ).map((item) => {
              const active = tab === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setTab(item.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable onPress={() => setSortAZ((s) => !s)} style={styles.sortBtn}>
            <Ionicons name="swap-vertical" size={14} color={Colors.textSecondary} />
            <Text style={styles.sortText}>{sortAZ ? 'Aâ€“Z' : 'Recent'}</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        <ScanStatus />

        {tab === 'playlists' && (
          <View style={styles.listWrap}>
            <Pressable
              onPress={() => setShowCreateModal(true)}
              style={({ pressed }) => [
                styles.createBanner,
                pressed && { opacity: 0.88 },
              ]}
            >
              <View style={styles.createBannerIcon}>
                <Ionicons name="add" size={24} color={Colors.accent} />
              </View>
              <View style={styles.plMeta}>
                <Text style={styles.plTitle}>Create New Playlist</Text>
                <Text style={styles.plSub}>
                  Make a custom mix and add your favorite songs
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.accent} />
            </Pressable>

            {filteredPlaylists.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="search-outline" size={34} color={Colors.textMuted} />
                <Text style={styles.emptyTitle}>No playlists match &quot;{query.trim()}&quot;</Text>
              </View>
            ) : (
              filteredPlaylists.map((pl) => {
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
                      size={58}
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
                        {pl.subtitle} â€¢ {pl.trackIds.length}{' '}
                        {pl.trackIds.length === 1 ? 'song' : 'songs'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
                  </Pressable>
                );
              })
            )}
          </View>
        )}

        {tab === 'folders' && (
          <FolderList
            folders={filteredFolders}
            emptyTitle={
              trimmed
                ? `No folders match "${query.trim()}"`
                : 'No Android folders scanned yet'
            }
            emptySubtitle={
              trimmed
                ? 'Try searching another folder name or song.'
                : 'Scan your phone storage to see songs grouped by their Android storage folder.'
            }
            onScanPress={trimmed ? undefined : scanDeviceMusic}
            isScanning={isScanning}
          />
        )}

        {tab === 'artists' && (
          <View style={styles.listWrap}>
            {artistGroups.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="people-outline" size={34} color={Colors.textMuted} />
                <Text style={styles.emptyTitle}>
                  {trimmed ? `No artists match "${query.trim()}"` : 'No artists yet'}
                </Text>
                <Text style={styles.emptySub}>
                  Scan or import audio files to browse by artist.
                </Text>
              </View>
            ) : (
              artistGroups.map((group) => (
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
                    size={54}
                    borderRadius={27}
                    primaryColor={group.sample.primaryColor}
                    secondaryColor={group.sample.secondaryColor}
                  />
                  <View style={styles.plMeta}>
                    <Text style={styles.plTitle} numberOfLines={1}>
                      {group.artist}
                    </Text>
                    <Text style={styles.plSub}>
                      Artist â€¢ {group.tracks.length}{' '}
                      {group.tracks.length === 1 ? 'song' : 'songs'}
                    </Text>
                  </View>
                  <Ionicons name="play-circle" size={28} color={Colors.accent} />
                </Pressable>
              ))
            )}
          </View>
        )}
      </ScrollView>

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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
    gap: 6,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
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
  createBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: Radii.md,
    backgroundColor: 'rgba(30, 215, 96, 0.08)',
    borderWidth: 1,
    borderColor: hexToRgba(Colors.accent, 0.3),
    marginBottom: 4,
  },
  createBannerIcon: {
    width: 52,
    height: 52,
    borderRadius: 10,
    backgroundColor: 'rgba(30, 215, 96, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: Radii.md,
  },
  plMeta: {
    flex: 1,
    minWidth: 0,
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
  emptyBox: {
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
    fontSize: 15.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
});
