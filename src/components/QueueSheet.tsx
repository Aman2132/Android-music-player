import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';

import { Artwork } from '@/components/Artwork';
import { DraggableQueueRow } from '@/components/QueueModeTrackList';
import { Visualizer } from '@/components/Visualizer';
import { usePlayer } from '@/context/PlayerContext';
import { applyDragQueueOrder, applyTapQueueOrder } from '@/services/queueOrder';
import { Colors, Radii, Spacing } from '@/theme/tokens';

interface QueueSheetProps {
  visible: boolean;
  onClose: () => void;
}

function QueueSheetBody({ onClose }: { onClose: () => void }) {
  const {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    sourceLabel,
    playList,
    removeFromQueue,
    replaceUpcomingQueue,
    clearUpcomingQueue,
  } = usePlayer();

  const [tapOrderMode, setTapOrderMode] = useState(false);
  const [pickedCount, setPickedCount] = useState(0);
  const [scrollEnabled, setScrollEnabled] = useState(true);

  const upcoming = queue.slice(currentIndex + 1);

  const dragFromIndex = useSharedValue(-1);
  const dragHoverIndex = useSharedValue(-1);
  const dragTranslateY = useSharedValue(0);

  useLayoutEffect(() => {
    dragFromIndex.set(-1);
    dragHoverIndex.set(-1);
    dragTranslateY.set(0);
  }, [upcoming.length, queue, dragFromIndex, dragHoverIndex, dragTranslateY]);

  const handleToggleTapOrder = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setTapOrderMode((prev) => {
      if (prev) setPickedCount(0);
      return !prev;
    });
  };

  const handleTapRow = useCallback(
    (offsetIndex: number) => {
      const actualIndex = currentIndex + 1 + offsetIndex;
      if (!tapOrderMode) {
        playList(queue, actualIndex, sourceLabel);
        return;
      }
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
      const result = applyTapQueueOrder(upcoming, offsetIndex, pickedCount);
      setPickedCount(result.pickedCount);
      replaceUpcomingQueue(result.items);
    },
    [tapOrderMode, currentIndex, playList, queue, sourceLabel, upcoming, pickedCount, replaceUpcomingQueue],
  );

  const handleDragStart = useCallback(() => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    setScrollEnabled(false);
  }, []);

  const handleHoverChange = useCallback(() => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
  }, []);

  const handleDragEnd = useCallback(
    (fromOffset: number, toOffset: number) => {
      setScrollEnabled(true);
      if (fromOffset >= 0 && toOffset >= 0 && fromOffset !== toOffset) {
        const result = applyDragQueueOrder(
          upcoming,
          fromOffset,
          toOffset,
          tapOrderMode ? pickedCount : 0,
        );
        if (tapOrderMode) {
          setPickedCount(result.pickedCount);
        }
        replaceUpcomingQueue(result.items);
      }
    },
    [upcoming, tapOrderMode, pickedCount, replaceUpcomingQueue],
  );

  const handleRemoveUpcoming = useCallback(
    (offsetIndex: number) => {
      if (tapOrderMode && offsetIndex < pickedCount) {
        setPickedCount((c) => Math.max(0, c - 1));
      }
      removeFromQueue(currentIndex + 1 + offsetIndex);
    },
    [tapOrderMode, pickedCount, removeFromQueue, currentIndex],
  );

  return (
    <GestureHandlerRootView style={styles.flexOne}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.heading}>Queue</Text>
              <Text style={styles.subheading} numberOfLines={1}>
                {sourceLabel}
              </Text>
            </View>
            <View style={styles.headerActions}>
              {upcoming.length > 0 && (
                <Pressable
                  onPress={handleToggleTapOrder}
                  style={[
                    styles.tapOrderBtn,
                    tapOrderMode && styles.tapOrderBtnActive,
                  ]}
                >
                  <Ionicons
                    name="layers-outline"
                    size={13}
                    color={tapOrderMode ? '#0A0A0D' : Colors.textPrimary}
                  />
                  <Text
                    style={[
                      styles.tapOrderText,
                      tapOrderMode && styles.tapOrderTextActive,
                    ]}
                  >
                    Tap Order
                  </Text>
                </Pressable>
              )}
              {upcoming.length > 0 && (
                <Pressable
                  onPress={() => {
                    setPickedCount(0);
                    clearUpcomingQueue();
                  }}
                  style={styles.clearBtn}
                >
                  <Text style={styles.clearText}>Clear</Text>
                </Pressable>
              )}
              <Pressable onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close" size={22} color={Colors.textPrimary} />
              </Pressable>
            </View>
          </View>

          {tapOrderMode && upcoming.length > 0 && (
            <View style={styles.modeBanner}>
              <Text style={styles.modeBannerText}>
                Tap songs to set 1st, 2nd, 3rd up next â€” or drag â˜° anytime.
              </Text>
              {pickedCount > 0 && (
                <View style={styles.pickedBadge}>
                  <Text style={styles.pickedBadgeText}>{pickedCount}</Text>
                </View>
              )}
            </View>
          )}

          <ScrollView
            scrollEnabled={scrollEnabled}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scroll}
          >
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

            <View style={styles.upcomingSection}>
              <Text style={[styles.sectionTitle, styles.upcomingTitle]}>
                Next In Queue ({upcoming.length})
              </Text>

              {upcoming.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="musical-notes-outline" size={28} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>
                    Queue is clear. Tap &quot;Add to Queue&quot; or enable Queue Mode on any screen.
                  </Text>
                </View>
              ) : (
                upcoming.map((item, offset) => (
                  <DraggableQueueRow
                    key={`${item.id}-${currentIndex + 1 + offset}`}
                    track={item}
                    index={offset}
                    isPicked={tapOrderMode && offset < pickedCount}
                    tapToOrder={tapOrderMode}
                    totalCount={upcoming.length}
                    dragFromIndex={dragFromIndex}
                    dragHoverIndex={dragHoverIndex}
                    dragTranslateY={dragTranslateY}
                    onTapRow={handleTapRow}
                    onDragStart={handleDragStart}
                    onHoverChange={handleHoverChange}
                    onDragEnd={handleDragEnd}
                    onRemove={handleRemoveUpcoming}
                  />
                ))
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </GestureHandlerRootView>
  );
}

export function QueueSheet({ visible, onClose }: QueueSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {visible && <QueueSheetBody onClose={onClose} />}
    </Modal>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '80%',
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
    gap: 10,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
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
    gap: 8,
  },
  tapOrderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceHighlight,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  tapOrderBtnActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  tapOrderText: {
    color: Colors.textPrimary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  tapOrderTextActive: {
    color: '#0A0A0D',
  },
  clearBtn: {
    paddingHorizontal: 11,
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
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.surfaceHighlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginHorizontal: Spacing.lg,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.md,
    backgroundColor: 'rgba(30, 215, 96, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(30, 215, 96, 0.28)',
  },
  modeBannerText: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  pickedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accent,
  },
  pickedBadgeText: {
    color: '#0A0A0D',
    fontSize: 11,
    fontWeight: '800',
  },
  scroll: {
    paddingTop: Spacing.lg,
    paddingBottom: 40,
    gap: 18,
  },
  section: {
    paddingHorizontal: Spacing.lg,
    gap: 10,
  },
  upcomingSection: {
    gap: 4,
  },
  upcomingTitle: {
    paddingHorizontal: Spacing.lg,
    marginBottom: 6,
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
  emptyBox: {
    marginHorizontal: Spacing.lg,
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
