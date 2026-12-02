import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Artwork } from '@/components/Artwork';
import { Visualizer } from '@/components/Visualizer';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing, formatDuration } from '@/theme/tokens';

interface QueueSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function QueueSheet({ visible, onClose }: QueueSheetProps) {
  const {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    sourceLabel,
    playList,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
  } = usePlayer();

  const upcoming = queue.slice(currentIndex + 1);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View>
              <Text style={styles.heading}>Queue</Text>
              <Text style={styles.subheading}>{sourceLabel}</Text>
            </View>
            <View style={styles.headerActions}>
              {upcoming.length > 0 && (
                <Pressable onPress={clearUpcomingQueue} style={styles.clearBtn}>
                  <Text style={styles.clearText}>Clear Up Next</Text>
                </Pressable>
              )}
              <Pressable onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close" size={22} color={Colors.textPrimary} />
              </Pressable>
            </View>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            {currentTrack && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Now Playing</Text>
                <View style={styles.nowCard}>
                  <Artwork
                    source={currentTrack.artwork}
                    size={48}
                    borderRadius={8}
                    primaryColor={currentTrack.primaryColor}
                    secondaryColor={currentTrack.secondaryColor}
                  />
                  <View style={styles.meta}>
                    <Text style={[styles.title, { color: Colors.accent }]} numberOfLines={1}>
                      {currentTrack.title}
                    </Text>
                    <Text style={styles.artist} numberOfLines={1}>
                      {currentTrack.artist}
                    </Text>
                  </View>
                  <Visualizer isPlaying={isPlaying} barCount={4} height={16} />
                </View>
              </View>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                Next In Queue ({upcoming.length})
              </Text>

              {upcoming.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="musical-notes-outline" size={28} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>
                    Queue is clear. Tap &quot;Add to Queue&quot; on any track to line it up.
                  </Text>
                </View>
              ) : (
                upcoming.map((item, offset) => {
                  const actualIndex = currentIndex + 1 + offset;
                  return (
                    <Pressable
                      key={`${item.id}-${actualIndex}`}
                      onPress={() => playList(queue, actualIndex, sourceLabel)}
                      style={({ pressed }) => [
                        styles.queueRow,
                        pressed && { backgroundColor: 'rgba(255,255,255,0.06)' },
                      ]}
                    >
                      <Artwork
                        source={item.artwork}
                        size={42}
                        borderRadius={7}
                        primaryColor={item.primaryColor}
                        secondaryColor={item.secondaryColor}
                      />
                      <View style={styles.meta}>
                        <Text style={styles.title} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text style={styles.artist} numberOfLines={1}>
                          {item.artist}
                          {item.duration > 0 ? ` • ${formatDuration(item.duration)}` : ''}
                        </Text>
                      </View>

                      <View style={styles.rowBtns}>
                        {offset > 0 && (
                          <Pressable
                            onPress={() => moveQueueItem(actualIndex, actualIndex - 1)}
                            hitSlop={8}
                            style={styles.smallBtn}
                          >
                            <Ionicons name="chevron-up" size={18} color={Colors.textSecondary} />
                          </Pressable>
                        )}
                        <Pressable
                          onPress={() => removeFromQueue(actualIndex)}
                          hitSlop={8}
                          style={styles.smallBtn}
                        >
                          <Ionicons name="close-circle-outline" size={19} color={Colors.textMuted} />
                        </Pressable>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '78%',
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: 1,
    borderColor: Colors.borderStrong,
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  heading: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
  },
  subheading: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  clearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceHighlight,
  },
  clearText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surfaceHighlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    padding: Spacing.lg,
    paddingBottom: 40,
    gap: 20,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  nowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: Radii.md,
    backgroundColor: 'rgba(30, 215, 96, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(30, 215, 96, 0.28)',
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceElevated,
  },
  meta: {
    flex: 1,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  artist: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
  rowBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  smallBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radii.lg,
    gap: 10,
  },
  emptyText: {
    color: Colors.textMuted,
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
  },
});
