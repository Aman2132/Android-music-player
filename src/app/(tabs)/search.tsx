import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/Artwork';
import { PlaylistPickerSheet } from '@/components/PlaylistModals';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { TrackRow } from '@/components/TrackRow';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { BROWSE_GENRES } from '@/data/catalog';
import { Colors, Radii, Spacing } from '@/theme/tokens';
import type { Track } from '@/types/music';

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    allTracks,
    allPlaylists,
    recentSearches,
    addRecentSearch,
    clearRecentSearches,
  } = useLibrary();
  const { playTrack } = usePlayer();

  const [query, setQuery] = useState('');
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);

  const trimmed = query.trim().toLowerCase();

  const matchingTracks = useMemo(() => {
    if (!trimmed) return [];
    return allTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(trimmed) ||
        t.artist.toLowerCase().includes(trimmed) ||
        t.album.toLowerCase().includes(trimmed) ||
        t.genre.toLowerCase().includes(trimmed),
    );
  }, [trimmed, allTracks]);

  const matchingPlaylists = useMemo(() => {
    if (!trimmed) return [];
    return allPlaylists.filter(
      (p) =>
        p.title.toLowerCase().includes(trimmed) ||
        p.subtitle.toLowerCase().includes(trimmed) ||
        p.description.toLowerCase().includes(trimmed),
    );
  }, [trimmed, allPlaylists]);

  const topTrack = matchingTracks[0] ?? null;

  const handlePlayResult = (track: Track, list: Track[]) => {
    if (query.trim()) {
      addRecentSearch(query.trim());
    }
    playTrack(track, list, 'Search Results');
  };

  return (
    <View style={styles.root}>
      <View style={[styles.stickyHeader, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.screenTitle}>Search</Text>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={19} color={Colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Songs, artists, genres, or local files"
            placeholderTextColor={Colors.textMuted}
            returnKeyType="search"
            onSubmitEditing={() => {
              if (query.trim()) addRecentSearch(query.trim());
            }}
            style={styles.searchInput}
          />
          {query.length > 0 && (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={10}
              style={styles.clearIconBtn}
            >
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
      >
        {!trimmed ? (
          <>
            {/* Recent Searches */}
            {recentSearches.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Recent searches</Text>
                  <Pressable onPress={clearRecentSearches}>
                    <Text style={styles.clearLink}>Clear</Text>
                  </Pressable>
                </View>

                <View style={styles.recentWrap}>
                  {recentSearches.map((term) => (
                    <Pressable
                      key={term}
                      onPress={() => setQuery(term)}
                      style={styles.recentChip}
                    >
                      <Ionicons name="time-outline" size={14} color={Colors.textSecondary} />
                      <Text style={styles.recentText}>{term}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            {/* Browse All Genres */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Browse all moods & genres</Text>
              <View style={styles.genreGrid}>
                {BROWSE_GENRES.map((genre) => (
                  <Pressable
                    key={genre.id}
                    onPress={() =>
                      router.push({
                        pathname: '/playlist/[id]',
                        params: { id: `genre:${encodeURIComponent(genre.id)}` },
                      })
                    }
                    style={({ pressed }) => [
                      styles.genreTile,
                      pressed && { opacity: 0.86, transform: [{ scale: 0.98 }] },
                    ]}
                  >
                    <LinearGradient
                      colors={[genre.color, genre.secondaryColor]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.genreGradient}
                    >
                      <Text style={styles.genreTitle}>{genre.title}</Text>
                      <Text style={styles.genreSub} numberOfLines={1}>
                        {genre.subtitle}
                      </Text>
                      <View style={styles.genreIconWrap}>
                        <Ionicons
                          name={genre.icon as keyof typeof Ionicons.glyphMap}
                          size={34}
                          color="rgba(255,255,255,0.28)"
                        />
                      </View>
                    </LinearGradient>
                  </Pressable>
                ))}
              </View>
            </View>
          </>
        ) : matchingTracks.length === 0 && matchingPlaylists.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="search-outline" size={38} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>No results for &quot;{query.trim()}&quot;</Text>
            <Text style={styles.emptySub}>
              Try searching by artist, mood, or scan your Android storage on Home to include local songs.
            </Text>
          </View>
        ) : (
          <View style={styles.resultsWrap}>
            {/* Top Result Hero */}
            {topTrack && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Top result</Text>
                <Pressable
                  onPress={() => handlePlayResult(topTrack, matchingTracks)}
                  style={({ pressed }) => [
                    styles.topResultCard,
                    pressed && { opacity: 0.9 },
                  ]}
                >
                  <Artwork
                    source={topTrack.artwork}
                    size={76}
                    borderRadius={12}
                    primaryColor={topTrack.primaryColor}
                    secondaryColor={topTrack.secondaryColor}
                  />
                  <View style={styles.topResultMeta}>
                    <Text style={styles.topTitle} numberOfLines={1}>
                      {topTrack.title}
                    </Text>
                    <Text style={styles.topSub} numberOfLines={1}>
                      Song • {topTrack.artist}
                    </Text>
                    <View style={styles.genrePill}>
                      <Text style={styles.genrePillText}>{topTrack.genre}</Text>
                    </View>
                  </View>
                  <View style={styles.topPlayBtn}>
                    <Ionicons name="play" size={22} color="#0A0A0D" />
                  </View>
                </Pressable>
              </View>
            )}

            {/* Matching Songs */}
            {matchingTracks.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  Songs ({matchingTracks.length})
                </Text>
                <View style={styles.songsList}>
                  {matchingTracks.map((track) => (
                    <TrackRow
                      key={track.id}
                      track={track}
                      onPress={() => handlePlayResult(track, matchingTracks)}
                      onMorePress={setActionTrack}
                    />
                  ))}
                </View>
              </View>
            )}

            {/* Matching Playlists */}
            {matchingPlaylists.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Playlists & Mixes</Text>
                <View style={styles.plList}>
                  {matchingPlaylists.map((pl) => (
                    <Pressable
                      key={pl.id}
                      onPress={() => {
                        if (query.trim()) addRecentSearch(query.trim());
                        router.push({
                          pathname: '/playlist/[id]',
                          params: { id: pl.id },
                        });
                      }}
                      style={styles.plRow}
                    >
                      <Artwork
                        source={pl.coverArtwork}
                        size={52}
                        borderRadius={8}
                        primaryColor={pl.accentColor}
                        secondaryColor={pl.secondaryColor}
                      />
                      <View style={styles.plMeta}>
                        <Text style={styles.plName} numberOfLines={1}>
                          {pl.title}
                        </Text>
                        <Text style={styles.plSub} numberOfLines={1}>
                          {pl.subtitle} • {pl.trackIds.length} songs
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </View>
        )}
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
  stickyHeader: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 12,
    backgroundColor: Colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    gap: 12,
  },
  screenTitle: {
    color: Colors.textPrimary,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    paddingHorizontal: 12,
    height: 46,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  clearIconBtn: {
    padding: 4,
  },
  scrollContent: {
    paddingTop: 18,
    paddingBottom: 32,
    gap: 22,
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
    fontSize: 18,
    fontWeight: '800',
    paddingHorizontal: Spacing.lg,
  },
  clearLink: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    paddingRight: Spacing.lg,
  },
  recentWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  recentText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  genreGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    gap: 10,
  },
  genreTile: {
    width: '48.4%',
    height: 98,
    borderRadius: Radii.md,
    overflow: 'hidden',
  },
  genreGradient: {
    flex: 1,
    padding: 13,
    justifyContent: 'space-between',
  },
  genreTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  genreSub: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 11.5,
    fontWeight: '500',
    maxWidth: '75%',
  },
  genreIconWrap: {
    position: 'absolute',
    right: 10,
    bottom: 8,
    transform: [{ rotate: '-12deg' }],
  },
  emptyBox: {
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingVertical: 56,
    gap: 10,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    color: Colors.textSecondary,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
  },
  resultsWrap: {
    gap: 20,
  },
  topResultCard: {
    marginHorizontal: Spacing.lg,
    padding: 14,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  topResultMeta: {
    flex: 1,
    gap: 4,
  },
  topTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  topSub: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  genrePill: {
    alignSelf: 'flex-start',
    marginTop: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  genrePillText: {
    color: Colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  topPlayBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  songsList: {
    gap: 2,
  },
  plList: {
    paddingHorizontal: Spacing.lg,
    gap: 10,
  },
  plRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  plMeta: {
    flex: 1,
  },
  plName: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  plSub: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
});
