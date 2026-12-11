import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Artwork } from '@/components/Artwork';
import { TrackRow } from '@/components/TrackRow';
import { usePlayer } from '@/context/PlayerContext';
import { applyDragQueueOrder, applyTapQueueOrder } from '@/services/queueOrder';
import { Colors, Radii, Spacing, formatDuration } from '@/theme/tokens';
import type { Track } from '@/types/music';

export const QUEUE_ROW_HEIGHT = 68;

const DragIndexContext = createContext(-1);

function QueueCellRenderer({
  index,
  style,
  children,
  ...rest
}: React.ComponentProps<typeof View> & { index?: number }) {
  const draggingIndex = useContext(DragIndexContext);
  const isDragged = typeof index === 'number' && index === draggingIndex;
  return (
    <View
      {...rest}
      style={[
        style,
        isDragged ? { zIndex: 100, elevation: 12 } : { zIndex: 1 },
      ]}
    >
      {children}
    </View>
  );
}

interface QueueModeToggleButtonProps {
  active: boolean;
  onToggle: () => void;
  compact?: boolean;
}

export function QueueModeToggleButton({
  active,
  onToggle,
  compact = false,
}: QueueModeToggleButtonProps) {
  return (
    <Pressable
      onPress={onToggle}
      style={[
        styles.toggleBtn,
        compact && styles.toggleBtnCompact,
        active && styles.toggleBtnActive,
      ]}
      accessibilityRole="switch"
      accessibilityState={{ checked: active }}
      accessibilityLabel={active ? 'Done reordering queue' : 'Reorder queue'}
    >
      <Ionicons
        name={active ? 'checkmark-circle' : 'layers-outline'}
        size={14}
        color={active ? '#0A0A0D' : Colors.textPrimary}
      />
      <Text style={[styles.toggleText, active && styles.toggleTextActive]}>
        {active ? 'Done' : 'Reorder'}
      </Text>
    </Pressable>
  );
}

function hapticLight() {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function hapticMedium() {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }
}

function hapticSelection() {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

interface DraggableQueueRowProps {
  track: Track;
  index: number;
  isPicked: boolean;
  tapToOrder: boolean;
  totalCount: number;
  dragFromIndex: SharedValue<number>;
  dragHoverIndex: SharedValue<number>;
  dragTranslateY: SharedValue<number>;
  onTapRow: (index: number) => void;
  onDragStart: (index: number) => void;
  onHoverChange: (hoverIndex: number) => void;
  onDragEnd: (fromIndex: number, toIndex: number) => void;
  onRemove?: (index: number) => void;
}

export function DraggableQueueRow({
  track,
  index,
  isPicked,
  tapToOrder,
  totalCount,
  dragFromIndex,
  dragHoverIndex,
  dragTranslateY,
  onTapRow,
  onDragStart,
  onHoverChange,
  onDragEnd,
  onRemove,
}: DraggableQueueRowProps) {
  const { currentTrack } = usePlayer();
  const isPlayingTrack = currentTrack?.id === track.id;

  const panGesture = usePanGesture({
    minDistance: 2,
    onBegin: () => {
      'worklet';
      dragFromIndex.set(index);
      dragHoverIndex.set(index);
      dragTranslateY.set(0);
      scheduleOnRN(onDragStart, index);
    },
    onUpdate: (event) => {
      'worklet';
      dragTranslateY.set(event.translationY);
      const offsetRows = Math.round(event.translationY / QUEUE_ROW_HEIGHT);
      const nextHover = Math.max(0, Math.min(totalCount - 1, index + offsetRows));
      if (nextHover !== dragHoverIndex.get()) {
        dragHoverIndex.set(nextHover);
        scheduleOnRN(onHoverChange, nextHover);
      }
    },
    onFinalize: () => {
      'worklet';
      const finalFrom = dragFromIndex.get();
      const finalTo = dragHoverIndex.get();
      if (finalFrom === finalTo || finalFrom < 0) {
        dragFromIndex.set(-1);
        dragHoverIndex.set(-1);
        dragTranslateY.set(0);
      }
      scheduleOnRN(onDragEnd, finalFrom, finalTo);
    },
  });

  const animatedStyle = useAnimatedStyle(() => {
    const from = dragFromIndex.get();
    const hover = dragHoverIndex.get();
    if (from === index) {
      return {
        transform: [{ translateY: dragTranslateY.get() }, { scale: 1.02 }],
        zIndex: 100,
        elevation: 10,
      };
    }
    let shift = 0;
    if (from >= 0 && hover >= 0) {
      if (from < index && hover >= index) {
        shift = -QUEUE_ROW_HEIGHT;
      } else if (from > index && hover <= index) {
        shift = QUEUE_ROW_HEIGHT;
      }
    }
    return {
      transform: [{ translateY: withTiming(shift, { duration: 150 }) }, { scale: 1 }],
      zIndex: 1,
      elevation: 0,
    };
  }, [index]);

  return (
    <Animated.View style={[styles.queueRowOuter, animatedStyle]}>
      <Pressable
        onPress={() => onTapRow(index)}
        style={({ pressed }) => [
          styles.queueRowCard,
          isPicked && styles.queueRowPicked,
          pressed && { backgroundColor: Colors.surfaceHighlight },
        ]}
      >
        <View style={[styles.orderBadge, isPicked && styles.orderBadgePicked]}>
          {isPicked ? (
            <Text style={styles.orderBadgeText}>{index + 1}</Text>
          ) : (
            <Ionicons
              name={tapToOrder ? 'add' : 'musical-note'}
              size={14}
              color={Colors.textMuted}
            />
          )}
        </View>

        <Artwork
          source={track.artwork}
          size={42}
          borderRadius={7}
          primaryColor={track.primaryColor}
          secondaryColor={track.secondaryColor}
        />

        <View style={styles.metaCol}>
          <Text
            style={[styles.trackTitle, isPlayingTrack && { color: Colors.accent }]}
            numberOfLines={1}
          >
            {track.title}
          </Text>
          <Text style={styles.trackSub} numberOfLines={1}>
            {track.artist}
            {track.duration > 0 ? ` â€¢ ${formatDuration(track.duration)}` : ''}
          </Text>
        </View>

        {onRemove && (
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onRemove(index);
            }}
            hitSlop={8}
            style={styles.removeBtn}
            accessibilityLabel={`Remove ${track.title} from queue`}
          >
            <Ionicons name="close-circle-outline" size={19} color={Colors.textMuted} />
          </Pressable>
        )}

        <GestureDetector gesture={panGesture}>
          <View
            style={styles.dragHandle}
            accessibilityLabel={`Reorder ${track.title}`}
          >
            <Ionicons name="reorder-three" size={22} color={Colors.textSecondary} />
          </View>
        </GestureDetector>
      </Pressable>
    </Animated.View>
  );
}

interface QueueModeTrackListProps {
  tracks: Track[];
  sourceLabel: string;
  queueMode: boolean;
  onQueueModeChange: (active: boolean) => void;
  onPlayTrack: (track: Track, list: Track[]) => void;
  onMorePress?: (track: Track) => void;
  showIndex?: boolean;
  ListHeaderComponent?: React.ReactElement | null;
  ListEmptyComponent?: React.ReactElement | null;
  contentContainerStyle?: StyleProp<ViewStyle>;
  nestedInScrollView?: boolean;
}

function QueueBuilderList({
  tracks,
  sourceLabel,
  onQueueModeChange,
  ListHeaderComponent,
  ListEmptyComponent,
  contentContainerStyle,
  nestedInScrollView,
}: Omit<QueueModeTrackListProps, 'queueMode' | 'onPlayTrack' | 'onMorePress' | 'showIndex'>) {
  const { currentTrack, setCustomQueue, replaceUpcomingQueue } = usePlayer();
  const [customOrderIds, setCustomOrderIds] = useState<string[] | null>(null);
  const [pickedCount, setPickedCount] = useState(0);
  const [draggingJsIndex, setDraggingJsIndex] = useState(-1);
  const [scrollEnabled, setScrollEnabled] = useState(true);

  const dragFromIndex = useSharedValue(-1);
  const dragHoverIndex = useSharedValue(-1);
  const dragTranslateY = useSharedValue(0);

  const orderedTracks = useMemo(() => {
    if (!customOrderIds) return tracks;
    const byId = new Map(tracks.map((t) => [t.id, t]));
    const kept = customOrderIds
      .map((id) => byId.get(id))
      .filter((t): t is Track => Boolean(t));
    const keptIds = new Set(kept.map((t) => t.id));
    const added = tracks.filter((t) => !keptIds.has(t.id));
    return [...kept, ...added];
  }, [tracks, customOrderIds]);

  const effectivePickedCount = Math.min(pickedCount, orderedTracks.length);

  useLayoutEffect(() => {
    dragFromIndex.set(-1);
    dragHoverIndex.set(-1);
    dragTranslateY.set(0);
  }, [orderedTracks, dragFromIndex, dragHoverIndex, dragTranslateY]);

  const handleTapRow = useCallback(
    (index: number) => {
      hapticLight();
      const res = applyTapQueueOrder(orderedTracks, index, effectivePickedCount);
      setCustomOrderIds(res.items.map((t) => t.id));
      setPickedCount(res.pickedCount);
    },
    [orderedTracks, effectivePickedCount],
  );

  const handleDragStart = useCallback((index: number) => {
    hapticMedium();
    setDraggingJsIndex(index);
    setScrollEnabled(false);
  }, []);

  const handleHoverChange = useCallback(() => {
    hapticSelection();
  }, []);

  const handleDragEnd = useCallback(
    (from: number, to: number) => {
      setDraggingJsIndex(-1);
      setScrollEnabled(true);
      if (from >= 0 && to >= 0 && from !== to) {
        const res = applyDragQueueOrder(orderedTracks, from, to, effectivePickedCount);
        setCustomOrderIds(res.items.map((t) => t.id));
        setPickedCount(res.pickedCount);
      }
    },
    [orderedTracks, effectivePickedCount],
  );

  const handleReset = useCallback(() => {
    hapticLight();
    setCustomOrderIds(null);
    setPickedCount(0);
  }, []);

  const targetList = useMemo(() => {
    if (effectivePickedCount > 0) {
      return orderedTracks.slice(0, effectivePickedCount);
    }
    return orderedTracks;
  }, [orderedTracks, effectivePickedCount]);

  const handlePlayQueue = useCallback(() => {
    const listToPlay = targetList.length > 0 ? targetList : orderedTracks;
    if (listToPlay.length === 0) return;
    setCustomQueue(listToPlay, true, sourceLabel);
    onQueueModeChange(false);
  }, [targetList, orderedTracks, setCustomQueue, sourceLabel, onQueueModeChange]);

  const handleSetUpNext = useCallback(() => {
    const listToQueue = targetList.length > 0 ? targetList : orderedTracks;
    if (listToQueue.length === 0) return;
    hapticLight();
    replaceUpcomingQueue(listToQueue);
    onQueueModeChange(false);
  }, [targetList, orderedTracks, replaceUpcomingQueue, onQueueModeChange]);

  const queueModeBanner = (
    <View style={styles.queueBanner}>
      <View style={styles.bannerTopRow}>
        <View style={styles.bannerHintCol}>
          <Text style={styles.bannerTitle}>Queue Mode</Text>
          <Text style={styles.bannerSub}>
            Tap songs to order (1st, 2ndâ€¦) or drag â˜° handles
          </Text>
        </View>
        {effectivePickedCount > 0 && (
          <View style={styles.pickedPill}>
            <Text style={styles.pickedPillText}>{effectivePickedCount} picked</Text>
          </View>
        )}
      </View>

      <View style={styles.bannerActions}>
        <Pressable
          onPress={handlePlayQueue}
          disabled={orderedTracks.length === 0}
          style={[
            styles.primaryAction,
            orderedTracks.length === 0 && { opacity: 0.45 },
          ]}
        >
          <Ionicons name="play" size={14} color="#0A0A0D" />
          <Text style={styles.primaryActionText}>
            {effectivePickedCount > 0 ? `Play (${effectivePickedCount})` : 'Play Order'}
          </Text>
        </Pressable>

        {Boolean(currentTrack) && (
          <Pressable
            onPress={handleSetUpNext}
            disabled={orderedTracks.length === 0}
            style={[
              styles.secondaryAction,
              orderedTracks.length === 0 && { opacity: 0.45 },
            ]}
          >
            <Ionicons name="list" size={14} color={Colors.textPrimary} />
            <Text style={styles.secondaryActionText}>Up Next</Text>
          </Pressable>
        )}

        <Pressable onPress={handleReset} style={styles.ghostAction}>
          <Text style={styles.ghostActionText}>Reset</Text>
        </Pressable>

        <Pressable
          onPress={() => onQueueModeChange(false)}
          style={styles.ghostAction}
        >
          <Text style={[styles.ghostActionText, { color: Colors.accent }]}>
            Done
          </Text>
        </Pressable>
      </View>
    </View>
  );

  if (nestedInScrollView) {
    return (
      <View style={contentContainerStyle}>
        {ListHeaderComponent}
        {queueModeBanner}
        {orderedTracks.length === 0 ? (
          ListEmptyComponent
        ) : (
          <View style={styles.inlineList}>
            {orderedTracks.map((item, idx) => (
              <DraggableQueueRow
                key={item.id}
                track={item}
                index={idx}
                isPicked={idx < effectivePickedCount}
                tapToOrder
                totalCount={orderedTracks.length}
                dragFromIndex={dragFromIndex}
                dragHoverIndex={dragHoverIndex}
                dragTranslateY={dragTranslateY}
                onTapRow={handleTapRow}
                onDragStart={handleDragStart}
                onHoverChange={handleHoverChange}
                onDragEnd={handleDragEnd}
              />
            ))}
          </View>
        )}
      </View>
    );
  }

  return (
    <DragIndexContext.Provider value={draggingJsIndex}>
      <FlatList
        data={orderedTracks}
        keyExtractor={(item) => `${item.id}-q`}
        scrollEnabled={scrollEnabled}
        removeClippedSubviews={false}
        CellRendererComponent={QueueCellRenderer}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={contentContainerStyle}
        ListHeaderComponent={
          <>
            {ListHeaderComponent}
            {queueModeBanner}
          </>
        }
        ListEmptyComponent={ListEmptyComponent ?? undefined}
        renderItem={({ item, index }) => (
          <DraggableQueueRow
            track={item}
            index={index}
            isPicked={index < effectivePickedCount}
            tapToOrder
            totalCount={orderedTracks.length}
            dragFromIndex={dragFromIndex}
            dragHoverIndex={dragHoverIndex}
            dragTranslateY={dragTranslateY}
            onTapRow={handleTapRow}
            onDragStart={handleDragStart}
            onHoverChange={handleHoverChange}
            onDragEnd={handleDragEnd}
          />
        )}
      />
    </DragIndexContext.Provider>
  );
}

export function QueueModeTrackList({
  tracks,
  sourceLabel,
  queueMode,
  onQueueModeChange,
  onPlayTrack,
  onMorePress,
  showIndex = false,
  ListHeaderComponent,
  ListEmptyComponent,
  contentContainerStyle,
  nestedInScrollView = false,
}: QueueModeTrackListProps) {
  if (queueMode) {
    return (
      <QueueBuilderList
        tracks={tracks}
        sourceLabel={sourceLabel}
        onQueueModeChange={onQueueModeChange}
        ListHeaderComponent={ListHeaderComponent}
        ListEmptyComponent={ListEmptyComponent}
        contentContainerStyle={contentContainerStyle}
        nestedInScrollView={nestedInScrollView}
      />
    );
  }

  if (nestedInScrollView) {
    return (
      <View style={contentContainerStyle}>
        {ListHeaderComponent}
        {tracks.length === 0 ? (
          ListEmptyComponent
        ) : (
          <View style={styles.inlineList}>
            {tracks.map((item, idx) => (
              <TrackRow
                key={item.id}
                track={item}
                index={idx}
                showIndex={showIndex}
                onPress={() => onPlayTrack(item, tracks)}
                onLongPress={() => {
                  hapticMedium();
                  onQueueModeChange(true);
                }}
                onMorePress={onMorePress}
              />
            ))}
          </View>
        )}
      </View>
    );
  }

  return (
    <FlatList
      data={tracks}
      keyExtractor={(item, idx) => `${item.id}-${idx}`}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={contentContainerStyle}
      ListHeaderComponent={ListHeaderComponent ?? undefined}
      ListEmptyComponent={ListEmptyComponent ?? undefined}
      renderItem={({ item, index }) => (
        <TrackRow
          track={item}
          index={index}
          showIndex={showIndex}
          onPress={() => onPlayTrack(item, tracks)}
          onLongPress={() => {
            hapticMedium();
            onQueueModeChange(true);
          }}
          onMorePress={onMorePress}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  toggleBtnCompact: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  toggleBtnActive: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  toggleText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  toggleTextActive: {
    color: '#0A0A0D',
  },
  queueBanner: {
    marginHorizontal: Spacing.lg,
    marginBottom: 10,
    padding: 12,
    borderRadius: Radii.lg,
    backgroundColor: 'rgba(30, 215, 96, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(30, 215, 96, 0.28)',
    gap: 10,
  },
  bannerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bannerHintCol: {
    flex: 1,
  },
  bannerTitle: {
    color: Colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '800',
  },
  bannerSub: {
    color: Colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  pickedPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accent,
  },
  pickedPillText: {
    color: '#0A0A0D',
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  bannerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  primaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.accent,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  primaryActionText: {
    color: '#0A0A0D',
    fontSize: 12,
    fontWeight: '800',
  },
  secondaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surfaceHighlight,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  secondaryActionText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  ghostAction: {
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  ghostActionText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  inlineList: {
    gap: 2,
  },
  queueRowOuter: {
    height: QUEUE_ROW_HEIGHT,
    paddingHorizontal: Spacing.lg,
    justifyContent: 'center',
  },
  queueRowCard: {
    height: QUEUE_ROW_HEIGHT - 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 10,
    paddingRight: 4,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  queueRowPicked: {
    backgroundColor: 'rgba(30, 215, 96, 0.11)',
    borderColor: 'rgba(30, 215, 96, 0.36)',
  },
  orderBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderBadgePicked: {
    backgroundColor: Colors.accent,
  },
  orderBadgeText: {
    color: '#0A0A0D',
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  metaCol: {
    flex: 1,
    minWidth: 0,
  },
  trackTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  trackSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  removeBtn: {
    width: 32,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragHandle: {
    width: 42,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
