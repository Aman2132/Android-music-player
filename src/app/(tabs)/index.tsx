import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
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
import { CreatePlaylistModal, PlaylistPickerSheet } from '@/components/PlaylistModals';
import { QueueModeToggleButton, QueueModeTrackList } from '@/components/QueueModeTrackList';
import { ScanStatus } from '@/components/ScanStatus';
import { TopSearchBar } from '@/components/TopSearchBar';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing, hexToRgba } from '@/theme/tokens';
import type { Track } from '@/types/music';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function FeaturedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    allTracks,
    localTracks,
    likedTracks,
    recentTracks,
    customPlaylists,
    allPlaylists,
    visibleFolders,
    isScanning,
    scanMessage,
    scanDeviceMusic,
    importAudioFiles,
    createPlaylist,
  } = useLibrary();
  const { currentTrack, playTrack, playList } = usePlayer();

  const [searchQuery, setSearchQuery] = useState('');
  const [queueMode, setQueueMode] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);

  const ambientColor = currentTrack?.primaryColor ?? Colors.accent;
  const trimmed = searchQuery.trim().toLowerCase();

  const matchingTracks = useMemo(() => {
    if (!trimmed) return [];
    return allTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(trimmed) ||
        t.artist.toLowerCase().includes(trimmed) ||
        t.album.toLowerCase().includes(trimmed) ||
        (t.folder ?? '').toLowerCase().includes(trimmed),
    );
  }, [trimmed, allTracks]);

  const matchingPlaylists = useMemo(() => {
    if (!trimmed) return [];
    return allPlaylists.filter(
      (p) =>
        p.title.toLowerCase().includes(trimmed) ||
        p.subtitle.toLowerCase().includes(trimmed),
    );
  }, [trimmed, allPlaylists]);

  const matchingFolders = useMemo(() => {
    if (!trimmed) return [];
    return visibleFolders.filter(
      (f) =>
        f.name.toLowerCase().includes(trimmed) ||
        f.path.toLowerCase().includes(trimmed),
    );
  }, [trimmed, visibleFolders]);

  const recentlyAdded = useMemo(
    () => [...allTracks].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 20),
    [allTracks],
  );

  const quickGridItems = useMemo(
    () => [
      {
        id: 'liked',
        title: `Favorites (${likedTracks.length})`,
        artwork: likedTracks[0]?.artwork ?? null,
        primaryColor: '#4F359B',
        secondaryColor: '#1ED760',
        iconName: 'heart' as const,
        onPress: () => router.push('/favorites'),
      },
      {
        id: 'device',
        title: `On Device (${localTracks.length})`,
        artwork: localTracks[0]?.artwork ?? null,
        primaryColor: '#0096C7',
        secondaryColor: '#1ED760',
        iconName: 'phone-portrait-outline' as const,
        onPress: () => router.push('/device'),
      },
      {
        id: 'all',
        title: `All Songs (${allTracks.length})`,
        artwork: allTracks[0]?.artwork ?? null,
        primaryColor: '#1ED760',
        secondaryColor: '#0096C7',
        iconName: 'musical-notes' as const,
        onPress: () => router.push('/all'),
      },
      ...customPlaylists.slice(0, 3).map((p) => ({
        id: p.id,
        title: p.title,
        artwork: p.coverArtwork ?? null,
        primaryColor: p.accentColor,
        secondaryColor: p.secondaryColor,
        iconName: 'disc-outline' as const,
        onPress: () =>
          router.push({
            pathname: '/playlist/[id]',
            params: { id: p.id },
          }),
      })),
    ],
    [likedTracks, localTracks, allTracks, customPlaylists, router],
  );

  const handleImport = async () => {
    const imported = await importAudioFiles();
    if (imported.length > 0) {
      playTrack(imported[0], imported, 'Imported Audio');
    }
  };

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={[hexToRgba(ambientColor, 0.32), hexToRgba(ambientColor, 0.08), Colors.bg]}
        locations={[0, 0.24, 0.5]}
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.stickyTop, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brandTag}>RESONANCE</Text>
            <Text style={styles.greeting}>{getGreeting()}</Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={scanDeviceMusic}
              style={styles.headerIconBtn}
              accessibilityLabel="Scan device audio"
            >
              {isScanning ? (
                <ActivityIndicator size="small" color={Colors.accent} />
              ) : (
                <Ionicons name="scan-outline" size={19} color={Colors.textPrimary} />
              )}
            </Pressable>
            <Pressable
              onPress={handleImport}
              style={styles.headerIconBtn}
              accessibilityLabel="Import audio files"
            >
              <Ionicons name="folder-open-outline" size={19} color={Colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => router.push('/library-settings')}
              style={styles.headerIconBtn}
              accessibilityLabel="Library settings"
            >
              <Ionicons name="settings-outline" size={19} color={Colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        <TopSearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search featured, songs, playlists, folders..."
          resultCount={matchingTracks.length + matchingPlaylists.length + matchingFolders.length}
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        {trimmed ? (
          <View style={styles.searchResultsWrap}>
            {matchingTracks.length === 0 &&
            matchingPlaylists.length === 0 &&
            matchingFolders.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="search-outline" size={34} color={Colors.textMuted} />
                <Text style={styles.emptyTitle}>No matches for &quot;{searchQuery.trim()}&quot;</Text>
                <Text style={styles.emptySub}>
                  Try searching another song, artist, playlist, or folder name.
                </Text>
              </View>
            ) : (
              <>
                {matchingTracks.length > 0 && (
                  <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                      <Text style={styles.sectionTitle}>
                        Songs ({matchingTracks.length})
                      </Text>
                      <QueueModeToggleButton
                        active={queueMode}
                        onToggle={() => setQueueMode((v) => !v)}
                        compact
                      />
                    </View>
                    <QueueModeTrackList
                      tracks={matchingTracks}
                      sourceLabel="Featured Search"
                      queueMode={queueMode}
                      onQueueModeChange={setQueueMode}
                      onPlayTrack={(track, list) =>
                        playTrack(track, list, 'Featured Search')
                      }
                      onMorePress={setActionTrack}
                      nestedInScrollView
                    />
                  </View>
                )}

                {matchingPlaylists.length > 0 && (
                  <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                      <Text style={styles.sectionTitle}>Playlists</Text>
                    </View>
                    <View style={styles.listPad}>
                      {matchingPlaylists.map((pl) => (
                        <Pressable
                          key={pl.id}
                          onPress={() =>
                            router.push({
                              pathname: '/playlist/[id]',
                              params: { id: pl.id },
                            })
                          }
                          style={styles.matchCard}
                        >
                          <Artwork
                            source={pl.coverArtwork}
                            size={48}
                            borderRadius={8}
                            primaryColor={pl.accentColor}
                            secondaryColor={pl.secondaryColor}
                            iconName="musical-notes"
                          />
                          <View style={styles.matchMeta}>
                            <Text style={styles.matchTitle} numberOfLines={1}>
                              {pl.title}
                            </Text>
                            <Text style={styles.matchSub}>
                              {pl.trackIds.length}{' '}
                              {pl.trackIds.length === 1 ? 'song' : 'songs'}
                            </Text>
                          </View>
                          <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )}

                {matchingFolders.length > 0 && (
                  <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                      <Text style={styles.sectionTitle}>Folders</Text>
                    </View>
                    <FolderList folders={matchingFolders} compact />
                  </View>
                )}
              </>
            )}
          </View>
        ) : (
          <>
            {/* Quick Access Grid */}
            <View style={styles.quickGrid}>
              {quickGridItems.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={item.onPress}
                  style={({ pressed }) => [
                    styles.quickTile,
                    pressed && { opacity: 0.84 },
                  ]}
                >
                  <Artwork
                    source={item.artwork}
                    size={50}
                    borderRadius={6}
                    primaryColor={item.primaryColor}
                    secondaryColor={item.secondaryColor}
                    iconName={item.iconName}
                  />
                  <Text style={styles.quickTileText} numberOfLines={2}>
                    {item.title}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Local Android Music Scanner Banner */}
            <LinearGradient
              colors={['rgba(30, 215, 96, 0.16)', 'rgba(20, 20, 26, 0.92)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.deviceBanner}
            >
              <View style={styles.bannerTextCol}>
                <Text style={styles.bannerTitle}>
                  {localTracks.length > 0
                    ? `${localTracks.length} Local Songs in ${visibleFolders.length} ${
                        visibleFolders.length === 1 ? 'Folder' : 'Folders'
                      }`
                    : 'Scan Your Android Music'}
                </Text>
                <Text style={styles.bannerSub}>
                  {scanMessage ??
                    'Scan phone storage for MP3, FLAC, M4A, WAV & WebM audio, or import files directly.'}
                </Text>
              </View>
              <View style={styles.bannerButtons}>
                <Pressable onPress={scanDeviceMusic} style={styles.bannerPrimaryBtn}>
                  <Ionicons name="musical-note" size={14} color="#0A0A0D" />
                  <Text style={styles.bannerPrimaryText}>
                    {isScanning ? 'Scanningâ€¦' : 'Scan Phone'}
                  </Text>
                </Pressable>
                <Pressable onPress={handleImport} style={styles.bannerSecondaryBtn}>
                  <Text style={styles.bannerSecondaryText}>Import</Text>
                </Pressable>
              </View>
            </LinearGradient>

            <ScanStatus />

            {/* Jump Back In Carousel */}
            {recentTracks.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Jump back in</Text>
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/playlist/[id]', params: { id: 'recent' } })
                    }
                  >
                    <Text style={styles.seeAll}>See all</Text>
                  </Pressable>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.carouselRow}
                >
                  {recentTracks.map((track) => (
                    <Pressable
                      key={track.id}
                      onPress={() => playTrack(track, recentTracks, 'Recently Played')}
                      style={({ pressed }) => [
                        styles.trackCard,
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      <Artwork
                        source={track.artwork}
                        size={132}
                        borderRadius={12}
                        primaryColor={track.primaryColor}
                        secondaryColor={track.secondaryColor}
                      />
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {track.title}
                      </Text>
                      <Text style={styles.cardSub} numberOfLines={1}>
                        {track.artist}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* Your Playlists Carousel */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Your playlists</Text>
                <Pressable
                  onPress={() => setShowCreateModal(true)}
                  style={styles.createPillBtn}
                >
                  <Ionicons name="add" size={15} color="#0A0A0D" />
                  <Text style={styles.createPillText}>New Playlist</Text>
                </Pressable>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.carouselRow}
              >
                <Pressable
                  onPress={() => setShowCreateModal(true)}
                  style={({ pressed }) => [
                    styles.newPlaylistCard,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <View style={styles.newPlaylistIcon}>
                    <Ionicons name="add" size={30} color={Colors.accent} />
                  </View>
                  <Text style={styles.cardTitle}>Create Mix</Text>
                  <Text style={styles.cardSub} numberOfLines={2}>
                    Build your own custom playlist
                  </Text>
                </Pressable>

                {customPlaylists.map((playlist) => (
                  <Pressable
                    key={playlist.id}
                    onPress={() =>
                      router.push({
                        pathname: '/playlist/[id]',
                        params: { id: playlist.id },
                      })
                    }
                    style={({ pressed }) => [
                      styles.mixCard,
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Artwork
                      source={playlist.coverArtwork}
                      size={140}
                      borderRadius={14}
                      primaryColor={playlist.accentColor}
                      secondaryColor={playlist.secondaryColor}
                    />
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {playlist.title}
                    </Text>
                    <Text style={styles.cardSub} numberOfLines={1}>
                      {playlist.trackIds.length}{' '}
                      {playlist.trackIds.length === 1 ? 'song' : 'songs'}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            {/* Android Storage Folders Preview */}
            {visibleFolders.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Android folders</Text>
                  <Pressable onPress={() => router.push('/device')}>
                    <Text style={styles.seeAll}>Browse all</Text>
                  </Pressable>
                </View>
                <FolderList folders={visibleFolders.slice(0, 4)} compact />
              </View>
            )}

            {/* Recently Added Songs with Queue Mode */}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Featured tracks</Text>
                <View style={styles.sectionHeaderBtns}>
                  {recentlyAdded.length > 0 && (
                    <>
                      <QueueModeToggleButton
                        active={queueMode}
                        onToggle={() => setQueueMode((v) => !v)}
                        compact
                      />
                      <Pressable
                        onPress={() =>
                          playList(recentlyAdded, 0, 'Featured Queue', true)
                        }
                        style={styles.shuffleMiniBtn}
                      >
                        <Ionicons name="shuffle" size={14} color={Colors.accent} />
                        <Text style={styles.shuffleMiniText}>Shuffle</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </View>

              <QueueModeTrackList
                tracks={recentlyAdded}
                sourceLabel="Featured"
                queueMode={queueMode}
                onQueueModeChange={setQueueMode}
                onPlayTrack={(track, list) => playTrack(track, list, 'Featured')}
                onMorePress={setActionTrack}
                nestedInScrollView
                ListEmptyComponent={
                  <View style={styles.emptyCard}>
                    <Ionicons name="disc-outline" size={34} color={Colors.textMuted} />
                    <Text style={styles.emptyTitle}>Your library is empty</Text>
                    <Text style={styles.emptySub}>
                      Tap &quot;Scan Phone&quot; or &quot;Import&quot; above to load your own audio files.
                    </Text>
                  </View>
                }
              />
            </View>
          </>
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
  stickyTop: {
    paddingBottom: 12,
    gap: 12,
  },
  scrollContent: {
    paddingTop: 6,
    paddingBottom: 28,
    gap: 20,
  },
  searchResultsWrap: {
    gap: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
  },
  brandTag: {
    color: Colors.accent,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 2,
  },
  greeting: {
    color: Colors.textPrimary,
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  quickTile: {
    width: '48.7%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceElevated,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 10,
    paddingRight: 8,
  },
  quickTileText: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  deviceBanner: {
    marginHorizontal: Spacing.lg,
    padding: 14,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(30, 215, 96, 0.25)',
    gap: 12,
  },
  bannerTextCol: {
    gap: 3,
  },
  bannerTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  bannerSub: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 17,
  },
  bannerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bannerPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  bannerPrimaryText: {
    color: '#0A0A0D',
    fontSize: 12.5,
    fontWeight: '800',
  },
  bannerSecondaryBtn: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  bannerSecondaryText: {
    color: Colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  section: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  sectionHeaderBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  seeAll: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  createPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  createPillText: {
    color: '#0A0A0D',
    fontSize: 12,
    fontWeight: '800',
  },
  carouselRow: {
    paddingHorizontal: Spacing.lg,
    gap: 12,
  },
  trackCard: {
    width: 132,
  },
  mixCard: {
    width: 140,
  },
  newPlaylistCard: {
    width: 140,
  },
  newPlaylistIcon: {
    width: 140,
    height: 140,
    borderRadius: 14,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: hexToRgba(Colors.accent, 0.55),
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    color: Colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 8,
  },
  cardSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  shuffleMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accentSoft,
  },
  shuffleMiniText: {
    color: Colors.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  listPad: {
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  matchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  matchMeta: {
    flex: 1,
    minWidth: 0,
  },
  matchTitle: {
    color: Colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '700',
  },
  matchSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  emptyCard: {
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
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
