import { Ionicons } from '@expo/vector-icons';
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
import { PlaylistPickerSheet } from '@/components/PlaylistModals';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { TrackRow } from '@/components/TrackRow';
import { ScanStatus } from '@/components/ScanStatus';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing, hexToRgba } from '@/theme/tokens';
import type { Track } from '@/types/music';

type HomeFilter = 'all' | 'music' | 'device' | 'favorites';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    allTracks,
    localTracks,
    likedTracks,
    recentTracks,
    curatedPlaylists,
    isScanning,
    scanMessage,
    scanDeviceMusic,
    importAudioFiles,
  } = useLibrary();
  const { currentTrack, playTrack, playList } = usePlayer();

  const [filter, setFilter] = useState<HomeFilter>('all');
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);

  const ambientColor = currentTrack?.primaryColor ?? Colors.accent;

  const quickGridItems = useMemo(
    () => [
      {
        id: 'liked',
        title: 'Liked Songs',
        artwork: null,
        primaryColor: '#4F359B',
        secondaryColor: '#1ED760',
        iconName: 'heart' as const,
      },
      {
        id: 'device',
        title: 'On Device',
        artwork: null,
        primaryColor: '#0096C7',
        secondaryColor: '#1ED760',
        iconName: 'phone-portrait-outline' as const,
      },
      ...curatedPlaylists.slice(0, 4).map((p) => ({
        id: p.id,
        title: p.title,
        artwork: p.coverArtwork,
        primaryColor: p.accentColor,
        secondaryColor: p.secondaryColor,
        iconName: 'musical-notes' as const,
      })),
    ],
    [curatedPlaylists],
  );

  const displayedTracks = useMemo(() => {
    if (filter === 'device') return localTracks;
    if (filter === 'favorites') return likedTracks;
    if (filter === 'music') return allTracks;
    return allTracks;
  }, [filter, allTracks, localTracks, likedTracks]);

  const handleImport = async () => {
    const imported = await importAudioFiles();
    if (imported.length > 0) {
      playTrack(imported[0], imported, 'Imported Audio');
    }
  };

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={[hexToRgba(ambientColor, 0.34), hexToRgba(ambientColor, 0.08), Colors.bg]}
        locations={[0, 0.25, 0.52]}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 12, paddingBottom: 28 },
        ]}
      >
        {/* Top Greeting & Quick Utility Row */}
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brandTag}>RESONANCE AUDIO</Text>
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
                <Ionicons name="scan-outline" size={20} color={Colors.textPrimary} />
              )}
            </Pressable>
            <Pressable
              onPress={handleImport}
              style={styles.headerIconBtn}
              accessibilityLabel="Import audio files"
            >
              <Ionicons name="folder-open-outline" size={20} color={Colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'music', label: 'Featured' },
              { id: 'device', label: `On Device (${localTracks.length})` },
              { id: 'favorites', label: `Favorites (${likedTracks.length})` },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setFilter(chip.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* 2x3 Spotify Quick Access Grid */}
        <View style={styles.quickGrid}>
          {quickGridItems.map((item) => (
            <Pressable
              key={item.id}
              onPress={() =>
                router.push({
                  pathname: '/playlist/[id]',
                  params: { id: item.id },
                })
              }
              style={({ pressed }) => [
                styles.quickTile,
                pressed && { opacity: 0.84 },
              ]}
            >
              <Artwork
                source={item.artwork}
                size={52}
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
                ? `${localTracks.length} Local Tracks Ready`
                : 'Play Your Android Music'}
            </Text>
            <Text style={styles.bannerSub}>
              {scanMessage ??
                'Scan phone storage for MP3, FLAC, M4A & WAV files or import directly.'}
            </Text>
          </View>
          <View style={styles.bannerButtons}>
            <Pressable onPress={scanDeviceMusic} style={styles.bannerPrimaryBtn}>
              <Ionicons name="musical-note" size={14} color="#0A0A0D" />
              <Text style={styles.bannerPrimaryText}>
                {isScanning ? 'Scanning…' : 'Scan Phone'}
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
              <Pressable onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: 'recent' } })}>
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
                    size={136}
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

        {/* Curated Mixes Carousel */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Made for your vibe</Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.carouselRow}
          >
            {curatedPlaylists.map((playlist) => (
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
                  size={152}
                  borderRadius={14}
                  primaryColor={playlist.accentColor}
                  secondaryColor={playlist.secondaryColor}
                />
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {playlist.title}
                </Text>
                <Text style={styles.cardSub} numberOfLines={2}>
                  {playlist.description}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Filtered Track List */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {filter === 'device'
                ? 'On-Device Tracks'
                : filter === 'favorites'
                  ? 'Favorite Tracks'
                  : 'All Tracks'}
            </Text>
            {displayedTracks.length > 0 && (
              <Pressable
                onPress={() =>
                  playList(displayedTracks, 0, 'Resonance Queue', true)
                }
                style={styles.shuffleMiniBtn}
              >
                <Ionicons name="shuffle" size={14} color={Colors.accent} />
                <Text style={styles.shuffleMiniText}>Shuffle</Text>
              </Pressable>
            )}
          </View>

          {displayedTracks.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="disc-outline" size={32} color={Colors.textMuted} />
              <Text style={styles.emptyTitle}>No tracks in this view yet</Text>
              <Text style={styles.emptySub}>
                {filter === 'device'
                  ? 'Tap "Scan Phone" or "Import" above to load your MP3/FLAC/M4A library.'
                  : 'Tap the heart icon on any song to save it to Favorites.'}
              </Text>
            </View>
          ) : (
            <View style={styles.trackList}>
              {displayedTracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  index={idx}
                  onPress={() =>
                    playTrack(track, displayedTracks, 'Home Library')
                  }
                  onMorePress={setActionTrack}
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>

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
  scrollContent: {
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
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsRow: {
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  chipText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#0A0A0D',
    fontWeight: '700',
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
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  seeAll: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  carouselRow: {
    paddingHorizontal: Spacing.lg,
    gap: 14,
  },
  trackCard: {
    width: 136,
  },
  mixCard: {
    width: 152,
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
  trackList: {
    gap: 2,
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
  },
  emptySub: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
