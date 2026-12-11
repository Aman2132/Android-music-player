import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaylistPickerSheet } from '@/components/PlaylistModals';
import { QueueModeToggleButton, QueueModeTrackList } from '@/components/QueueModeTrackList';
import { TopSearchBar } from '@/components/TopSearchBar';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing } from '@/theme/tokens';
import type { Track } from '@/types/music';

export default function FavoritesScreen() {
  const insets = useSafeAreaInsets();
  const { likedTracks } = useLibrary();
  const { playTrack, playList } = usePlayer();

  const [query, setQuery] = useState('');
  const [sortAZ, setSortAZ] = useState(false);
  const [queueMode, setQueueMode] = useState(false);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);

  // Scoped strictly to likedTracks (favorites only)
  const filteredFavorites = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? likedTracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            t.album.toLowerCase().includes(q) ||
            (t.folder ?? '').toLowerCase().includes(q),
        )
      : likedTracks;
    if (!sortAZ) return base;
    return [...base].sort((a, b) => a.title.localeCompare(b.title));
  }, [likedTracks, query, sortAZ]);

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['rgba(79, 53, 155, 0.34)', 'rgba(30, 215, 96, 0.08)', Colors.bg]}
        locations={[0, 0.25, 0.55]}
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.headerWrap, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerRow}>
          <View style={styles.titleRow}>
            <View style={styles.heartBadge}>
              <Ionicons name="heart" size={18} color="#FFFFFF" />
            </View>
            <View>
              <Text style={styles.title}>Favorites</Text>
              <Text style={styles.subtitle}>
                {likedTracks.length}{' '}
                {likedTracks.length === 1 ? 'favorite song' : 'favorite songs'}
              </Text>
            </View>
          </View>

          <QueueModeToggleButton
            active={queueMode}
            onToggle={() => setQueueMode((v) => !v)}
          />
        </View>

        <TopSearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Search only in favorites..."
          resultCount={filteredFavorites.length}
        />

        <View style={styles.toolbar}>
          <Pressable
            onPress={() => setSortAZ((s) => !s)}
            style={styles.pillBtn}
          >
            <Ionicons name="swap-vertical" size={14} color={Colors.textSecondary} />
            <Text style={styles.pillBtnText}>{sortAZ ? 'Aâ€“Z' : 'Recent'}</Text>
          </Pressable>

          {filteredFavorites.length > 0 && (
            <View style={styles.playBtns}>
              <Pressable
                onPress={() => playList(filteredFavorites, 0, 'Favorites', false)}
                style={styles.playAllBtn}
              >
                <Ionicons name="play" size={14} color="#0A0A0D" />
                <Text style={styles.playAllText}>Play All</Text>
              </Pressable>
              <Pressable
                onPress={() => playList(filteredFavorites, 0, 'Favorites', true)}
                style={styles.shuffleBtn}
              >
                <Ionicons name="shuffle" size={14} color={Colors.accent} />
                <Text style={styles.shuffleText}>Shuffle</Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>

      <QueueModeTrackList
        tracks={filteredFavorites}
        sourceLabel="Favorites"
        queueMode={queueMode}
        onQueueModeChange={setQueueMode}
        onPlayTrack={(track, list) => playTrack(track, list, 'Favorites')}
        onMorePress={setActionTrack}
        showIndex
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons
              name={query.trim() ? 'search-outline' : 'heart-outline'}
              size={36}
              color={Colors.textMuted}
            />
            <Text style={styles.emptyTitle}>
              {query.trim()
                ? `No favorite songs match "${query.trim()}"`
                : 'No favorite songs yet'}
            </Text>
            <Text style={styles.emptySub}>
              {query.trim()
                ? 'Search here only looks through your hearted songs.'
                : 'Tap the heart icon on any song to save it to Favorites.'}
            </Text>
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heartBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#4F359B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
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
  playBtns: {
    flexDirection: 'row',
    alignItems: 'center',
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
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accentSoft,
  },
  shuffleText: {
    color: Colors.accent,
    fontSize: 12.5,
    fontWeight: '700',
  },
  listContent: {
    paddingVertical: 12,
    paddingBottom: 32,
  },
  emptyBox: {
    margin: Spacing.lg,
    padding: 32,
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
