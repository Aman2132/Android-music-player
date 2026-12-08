import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaylistPickerSheet } from '@/components/PlaylistModals';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { SortableTrackList } from '@/components/SortableTrackList';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing } from '@/theme/tokens';
import type { Track } from '@/types/music';

export default function LikedSongsScreen() {
  const insets = useSafeAreaInsets();
  const { likedTracks, isHydrated, reorderLikedTracks } = useLibrary();
  const { playTrack, playList } = usePlayer();
  const [sorting, setSorting] = useState(false);
  const sortingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const playable = likedTracks.some((track) => track.available !== false);

  useFocusEffect(useCallback(() => () => {
    sortingRef.current = false;
    setSorting(false);
  }, []));

  const startSorting = () => {
    sortingRef.current = true;
    setSorting(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.heading}>
          <Ionicons name="heart" size={28} color={Colors.accent} />
          <Text style={styles.title}>Liked Songs</Text>
        </View>
        {sorting ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Done sorting liked songs"
            disabled={dragging}
            onPress={() => { sortingRef.current = false; setSorting(false); }}
            style={[styles.done, dragging && styles.disabled]}
          >
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Play liked songs in saved order"
            disabled={!isHydrated || !playable}
            onPress={() => playList(likedTracks, 0, 'Liked Songs', false)}
            style={[styles.play, (!isHydrated || !playable) && styles.disabled]}
          >
            <Ionicons name="play" size={22} color={Colors.bg} />
          </Pressable>
        )}
      </View>
      <View style={styles.instructions}>
        <Text style={styles.count}>
          {likedTracks.length} {likedTracks.length === 1 ? 'song' : 'songs'} · Your order
        </Text>
        <Text style={[styles.hint, sorting && styles.sortHint]} accessibilityLiveRegion="polite">
          {sorting
            ? 'Drag songs into place. Tap Done when finished.'
            : 'Press and hold a song to arrange your favorites.'}
        </Text>
      </View>
      {!isHydrated ? <ActivityIndicator style={styles.loading} color={Colors.accent} /> : (
        <SortableTrackList
          tracks={likedTracks}
          sorting={sorting}
          onStartSorting={startSorting}
          onDragStateChange={setDragging}
          onReorder={reorderLikedTracks}
          onPlay={(track) => {
            if (!sortingRef.current && track.available !== false) playTrack(track, likedTracks, 'Liked Songs');
          }}
          onMore={setActionTrack}
          empty={
            <View style={styles.empty}>
              <Ionicons name="heart-outline" size={44} color={Colors.textMuted} />
              <Text style={styles.emptyTitle}>No liked songs yet</Text>
              <Text style={styles.hint}>Tap the heart on any song to save it here.</Text>
            </View>
          }
        />
      )}
      <TrackActionSheet track={actionTrack} visible={Boolean(actionTrack)}
        onClose={() => setActionTrack(null)} onAddToPlaylist={setPickerTrack} />
      <PlaylistPickerSheet track={pickerTrack} visible={Boolean(pickerTrack)}
        onClose={() => setPickerTrack(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  header: { paddingHorizontal: Spacing.lg, paddingBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flexShrink: 1, color: Colors.textPrimary, fontSize: 25, fontWeight: '800', letterSpacing: -0.5 },
  instructions: { paddingHorizontal: Spacing.lg, paddingBottom: 16, gap: 6, borderBottomWidth: 1, borderBottomColor: Colors.border },
  count: { color: Colors.textSecondary, fontSize: 13, fontWeight: '600' },
  hint: { color: Colors.textMuted, fontSize: 13, lineHeight: 20 },
  sortHint: { color: Colors.accent },
  done: { minHeight: 44, paddingHorizontal: 20, justifyContent: 'center', backgroundColor: Colors.accent, borderRadius: Radii.pill },
  doneText: { color: Colors.bg, fontSize: 14, fontWeight: '800' },
  play: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.accent, borderRadius: 23 },
  disabled: { opacity: 0.4 },
  loading: { marginTop: 48 },
  empty: { margin: Spacing.lg, padding: 28, alignItems: 'center', gap: 12, backgroundColor: Colors.surfaceElevated, borderRadius: Radii.lg },
  emptyTitle: { color: Colors.textPrimary, fontSize: 18, fontWeight: '700' },
});
