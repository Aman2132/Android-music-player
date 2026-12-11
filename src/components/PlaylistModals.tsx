import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Artwork } from '@/components/Artwork';
import { TopSearchBar } from '@/components/TopSearchBar';
import { useLibrary } from '@/context/LibraryContext';
import { Colors, Radii, Spacing, formatDuration } from '@/theme/tokens';
import type { Track } from '@/types/music';

interface CreatePlaylistModalProps {
  visible: boolean;
  initialTitle?: string;
  heading?: string;
  submitLabel?: string;
  onClose: () => void;
  onSubmit: (title: string) => void;
}

function CreatePlaylistDialog({
  initialTitle,
  heading,
  submitLabel,
  onClose,
  onSubmit,
}: {
  initialTitle: string;
  heading: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (title: string) => void;
}) {
  const [title, setTitle] = useState(initialTitle);

  const handleConfirm = () => {
    const clean = title.trim();
    if (!clean) return;
    onSubmit(clean);
    onClose();
  };

  return (
    <Pressable style={styles.centerBackdrop} onPress={onClose}>
      <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
        <Text style={styles.dialogTitle}>{heading}</Text>
        <Text style={styles.dialogSub}>Give your mix a memorable name.</Text>

        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Late Night Bass"
          placeholderTextColor={Colors.textMuted}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={handleConfirm}
          style={styles.input}
        />

        <View style={styles.dialogActions}>
          <Pressable onPress={onClose} style={styles.ghostBtn}>
            <Text style={styles.ghostText}>Cancel</Text>
          </Pressable>
          <Pressable
            onPress={handleConfirm}
            style={[styles.primaryBtn, !title.trim() && { opacity: 0.45 }]}
          >
            <Text style={styles.primaryText}>{submitLabel}</Text>
          </Pressable>
        </View>
      </Pressable>
    </Pressable>
  );
}

export function CreatePlaylistModal({
  visible,
  initialTitle = '',
  heading = 'Create Playlist',
  submitLabel = 'Create',
  onClose,
  onSubmit,
}: CreatePlaylistModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible && (
        <CreatePlaylistDialog
          initialTitle={initialTitle}
          heading={heading}
          submitLabel={submitLabel}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      )}
    </Modal>
  );
}

interface PlaylistPickerSheetProps {
  track: Track | null;
  visible: boolean;
  onClose: () => void;
}

export function PlaylistPickerSheet({
  track,
  visible,
  onClose,
}: PlaylistPickerSheetProps) {
  const { customPlaylists, createPlaylist, toggleTrackInPlaylist } = useLibrary();
  const [showCreate, setShowCreate] = useState(false);

  if (!track) return null;

  return (
    <>
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <Pressable style={styles.bottomBackdrop} onPress={onClose}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <View style={styles.headerMetaCol}>
                <Text style={styles.sheetTitle}>Add to Playlist</Text>
                <Text style={styles.sheetSub} numberOfLines={1}>
                  {track.title}
                </Text>
              </View>
              <Pressable
                onPress={() => setShowCreate(true)}
                style={styles.newPlBtn}
              >
                <Ionicons name="add" size={18} color="#0A0A0D" />
                <Text style={styles.newPlText}>New</Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.listContent}>
              {customPlaylists.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons name="albums-outline" size={30} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>
                    You haven&apos;t created a playlist yet. Tap &quot;New&quot; above!
                  </Text>
                </View>
              ) : (
                customPlaylists.map((pl) => {
                  const alreadyIn = pl.trackIds.includes(track.id);
                  return (
                    <Pressable
                      key={pl.id}
                      onPress={() => toggleTrackInPlaylist(pl.id, track.id)}
                      style={({ pressed }) => [
                        styles.plRow,
                        alreadyIn && styles.plRowSelected,
                        pressed && { backgroundColor: 'rgba(255,255,255,0.06)' },
                      ]}
                    >
                      <Artwork
                        source={pl.coverArtwork}
                        size={46}
                        borderRadius={8}
                        primaryColor={pl.accentColor}
                        secondaryColor={pl.secondaryColor}
                        iconName="musical-notes"
                      />
                      <View style={styles.plMeta}>
                        <Text style={styles.plName} numberOfLines={1}>
                          {pl.title}
                        </Text>
                        <Text style={styles.plCount}>
                          {pl.trackIds.length} {pl.trackIds.length === 1 ? 'song' : 'songs'}
                        </Text>
                      </View>
                      <Ionicons
                        name={alreadyIn ? 'checkmark-circle' : 'add-circle-outline'}
                        size={24}
                        color={alreadyIn ? Colors.accent : Colors.textSecondary}
                      />
                    </Pressable>
                  );
                })
              )}
            </ScrollView>

            <View style={styles.sheetFooter}>
              <Pressable onPress={onClose} style={styles.doneBtn}>
                <Text style={styles.doneBtnText}>Done</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <CreatePlaylistModal
        visible={showCreate}
        onClose={() => setShowCreate(false)}
        onSubmit={(name) => {
          createPlaylist(name, track.id);
        }}
      />
    </>
  );
}

interface AddSongsToPlaylistSheetProps {
  playlistId: string;
  visible: boolean;
  onClose: () => void;
}

export function AddSongsToPlaylistSheet({
  playlistId,
  visible,
  onClose,
}: AddSongsToPlaylistSheetProps) {
  const { allTracks, getPlaylistById, toggleTrackInPlaylist } = useLibrary();
  const [query, setQuery] = useState('');

  const playlist = getPlaylistById(playlistId);
  const selectedIds = useMemo(
    () => new Set(playlist?.trackIds ?? []),
    [playlist?.trackIds],
  );

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allTracks;
    return allTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q),
    );
  }, [allTracks, query]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.bottomBackdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, styles.tallSheet]} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.sheetHeader}>
            <View style={styles.headerMetaCol}>
              <Text style={styles.sheetTitle}>Add Songs</Text>
              <Text style={styles.sheetSub} numberOfLines={1}>
                {playlist?.title ?? 'Playlist'} â€¢ {selectedIds.size} selected
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.newPlBtn}>
              <Text style={styles.newPlText}>Done</Text>
            </Pressable>
          </View>

          <View style={styles.searchWrap}>
            <TopSearchBar
              value={query}
              onChangeText={setQuery}
              placeholder="Search your songs..."
              resultCount={filteredTracks.length}
            />
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
          >
            {filteredTracks.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="musical-notes-outline" size={30} color={Colors.textMuted} />
                <Text style={styles.emptyText}>
                  {allTracks.length === 0
                    ? 'No songs in your library yet. Scan or import audio files first.'
                    : 'No songs match your search.'}
                </Text>
              </View>
            ) : (
              filteredTracks.map((item) => {
                const inPlaylist = selectedIds.has(item.id);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => toggleTrackInPlaylist(playlistId, item.id)}
                    style={({ pressed }) => [
                      styles.plRow,
                      inPlaylist && styles.plRowSelected,
                      pressed && { backgroundColor: 'rgba(255,255,255,0.06)' },
                    ]}
                  >
                    <Artwork
                      source={item.artwork}
                      size={44}
                      borderRadius={8}
                      primaryColor={item.primaryColor}
                      secondaryColor={item.secondaryColor}
                    />
                    <View style={styles.plMeta}>
                      <Text style={styles.plName} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.plCount} numberOfLines={1}>
                        {item.artist}
                        {item.duration > 0 ? ` â€¢ ${formatDuration(item.duration)}` : ''}
                      </Text>
                    </View>
                    <Ionicons
                      name={inPlaylist ? 'checkmark-circle' : 'add-circle-outline'}
                      size={24}
                      color={inPlaylist ? Colors.accent : Colors.textSecondary}
                    />
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  centerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  dialog: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: Spacing.xl,
  },
  dialogTitle: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  dialogSub: {
    color: Colors.textSecondary,
    fontSize: 13.5,
    marginTop: 4,
    marginBottom: 16,
  },
  input: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.textPrimary,
    fontSize: 15.5,
    fontWeight: '600',
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 18,
  },
  ghostBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: Radii.pill,
  },
  ghostText: {
    color: Colors.textSecondary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  primaryBtn: {
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accent,
  },
  primaryText: {
    color: '#0A0A0D',
    fontSize: 14.5,
    fontWeight: '700',
  },
  bottomBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '75%',
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: 1,
    borderColor: Colors.borderStrong,
    paddingTop: 10,
  },
  tallSheet: {
    height: '82%',
    maxHeight: '85%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    gap: 12,
  },
  headerMetaCol: {
    flex: 1,
    minWidth: 0,
  },
  sheetTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  sheetSub: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
  searchWrap: {
    paddingTop: 12,
    paddingBottom: 4,
  },
  newPlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  newPlText: {
    color: '#0A0A0D',
    fontSize: 13,
    fontWeight: '800',
  },
  listContent: {
    padding: Spacing.lg,
    paddingBottom: 24,
    gap: 10,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 18,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radii.lg,
    gap: 10,
  },
  emptyText: {
    color: Colors.textSecondary,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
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
  plRowSelected: {
    backgroundColor: 'rgba(30, 215, 96, 0.1)',
    borderColor: 'rgba(30, 215, 96, 0.35)',
  },
  plMeta: {
    flex: 1,
    minWidth: 0,
  },
  plName: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  plCount: {
    color: Colors.textMuted,
    fontSize: 12.5,
    marginTop: 2,
  },
  sheetFooter: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 22,
    paddingTop: 6,
  },
  doneBtn: {
    backgroundColor: Colors.surfaceHighlight,
    paddingVertical: 13,
    borderRadius: Radii.pill,
    alignItems: 'center',
  },
  doneBtnText: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
});
