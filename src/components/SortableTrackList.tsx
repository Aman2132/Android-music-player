import React, { useEffect, useRef, useState } from 'react';
import { Animated, FlatList, PanResponder, StyleSheet, View } from 'react-native';
import type { PanResponderInstance } from 'react-native';

import { TrackRow } from '@/components/TrackRow';
import type { Track } from '@/types/music';

const ROW_HEIGHT = 72;
const EDGE = 64;

interface Props {
  tracks: Track[];
  sorting: boolean;
  onStartSorting: () => void;
  onDragStateChange: (dragging: boolean) => void;
  onReorder: (ids: string[]) => void;
  onPlay: (track: Track) => void;
  onMore: (track: Track) => void;
  empty: React.ReactElement;
}

interface Drag {
  track: Track;
  ids: string[];
  from: number;
  to: number;
  startY: number;
  fingerY: number;
  startOffset: number;
}

// The responder lives outside virtualized cells, so edge scrolling can unmount
// the original row without interrupting a drag. Only the drop updates song order.
export function SortableTrackList(props: Props) {
  const callbacks = useRef(props);
  useEffect(() => { callbacks.current = props; }, [props]);
  const list = useRef<FlatList<Track>>(null);
  const viewport = useRef<React.ElementRef<typeof View>>(null);
  const bounds = useRef({ top: 0, height: 0 });
  const offset = useRef(0);
  const touchY = useRef(0);
  const drag = useRef<Drag | null>(null);
  const [active, setActive] = useState<Drag | null>(null);
  const [translateY] = useState(() => new Animated.Value(0));
  const frame = useRef<ReturnType<typeof requestAnimationFrame> | null>(null);

  const updatePosition = () => {
    const current = drag.current;
    if (!current) return;
    const delta = current.fingerY - current.startY + offset.current - current.startOffset;
    translateY.setValue(current.from * ROW_HEIGHT - offset.current + delta);
    const to = Math.max(0, Math.min(current.ids.length - 1,
      Math.round(current.from + delta / ROW_HEIGHT)));
    if (to !== current.to) {
      current.to = to;
      setActive({ ...current });
    }
  };

  const stop = (save: boolean) => {
    const current = drag.current;
    drag.current = null;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    setActive(null);
    callbacks.current.onDragStateChange(false);
    if (save && current && current.from !== current.to) {
      const ids = [...current.ids];
      ids.splice(current.to, 0, ids.splice(current.from, 1)[0]);
      callbacks.current.onReorder(ids);
    }
  };

  const animateScroll = () => {
    const current = drag.current;
    if (!current) return;
    const { top, height } = bounds.current;
    const relativeY = current.fingerY - top;
    const speed = relativeY < EDGE ? -Math.min(10, (EDGE - relativeY) / 6)
      : relativeY > height - EDGE ? Math.min(10, (relativeY - height + EDGE) / 6) : 0;
    const nextOffset = Math.max(0, Math.min(
      Math.max(0, current.ids.length * ROW_HEIGHT - height), offset.current + speed));
    if (nextOffset !== offset.current) {
      offset.current = nextOffset;
      list.current?.scrollToOffset({ offset: nextOffset, animated: false });
      updatePosition();
    }
    frame.current = requestAnimationFrame(animateScroll);
  };

  const begin = (track: Track, index: number) => {
    if (drag.current) return;
    const current: Drag = { track, from: index, to: index,
      ids: callbacks.current.tracks.map((item) => item.id), startY: touchY.current,
      fingerY: touchY.current, startOffset: offset.current };
    drag.current = current;
    translateY.setValue(index * ROW_HEIGHT - offset.current);
    setActive({ ...current });
    callbacks.current.onDragStateChange(true);
    frame.current = requestAnimationFrame(animateScroll);
  };

  // Keep handlers stable while reading current callbacks/drag state from refs.
  const handlers = useRef({ move: (y: number) => {}, stop: (save: boolean) => {} });
  useEffect(() => {
    handlers.current = {
      move: (y) => { if (drag.current) { drag.current.fingerY = y; updatePosition(); } },
      stop,
    };
  });
  const [responder, setResponder] = useState<PanResponderInstance | null>(null);
  useEffect(() => { setResponder(PanResponder.create({
    onMoveShouldSetPanResponderCapture: () => drag.current !== null,
    onPanResponderMove: (event) => handlers.current.move(event.nativeEvent.pageY),
    onPanResponderRelease: () => handlers.current.stop(true),
    onPanResponderTerminate: () => handlers.current.stop(false),
    onPanResponderTerminationRequest: () => false,
  })); }, []);

  useEffect(() => {
    if (!props.sorting && drag.current) handlers.current.stop(false);
  }, [props.sorting]);
  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    drag.current = null;
  }, []);

  const moveAccessible = (from: number, to: number) => {
    const ids = props.tracks.map((track) => track.id);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    props.onReorder(ids);
  };

  return (
    <View ref={viewport} style={styles.viewport} {...responder?.panHandlers}
      onLayout={() => viewport.current?.measureInWindow((_x, top, _width, height) => {
        bounds.current = { top, height };
      })}
      onTouchEnd={() => { if (drag.current) handlers.current.stop(true); }}
      onTouchCancel={() => { if (drag.current) handlers.current.stop(false); }}>
      <FlatList
        ref={list}
        data={props.tracks}
        keyExtractor={(track) => track.id}
        extraData={{ active, sorting: props.sorting }}
        initialNumToRender={16}
        getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: index * ROW_HEIGHT, index })}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!active}
        scrollEventThrottle={16}
        onScroll={(event) => { offset.current = event.nativeEvent.contentOffset.y; }}
        ListEmptyComponent={props.empty}
        renderItem={({ item, index }) => {
          const shift = !active ? 0 : active.from < active.to && index > active.from && index <= active.to
            ? -ROW_HEIGHT : active.from > active.to && index >= active.to && index < active.from ? ROW_HEIGHT : 0;
          return (
            <View style={[styles.row, { transform: [{ translateY: shift }], opacity: active?.track.id === item.id ? 0 : 1 }]}>
              <TrackRow track={item} index={index} showIndex sorting={props.sorting}
                onPressIn={(event) => {
                  touchY.current = event.nativeEvent.pageY;
                  if (callbacks.current.sorting) begin(item, index);
                }}
                onLongPress={() => { props.onStartSorting(); begin(item, index); }}
                onPress={() => { if (!drag.current) props.onPlay(item); }}
                onMorePress={props.onMore}
                onMoveUp={index > 0 ? () => moveAccessible(index, index - 1) : undefined}
                onMoveDown={index < props.tracks.length - 1 ? () => moveAccessible(index, index + 1) : undefined}
              />
            </View>
          );
        }}
      />
      {active && (
        <Animated.View pointerEvents="none" style={[styles.hover, { transform: [{ translateY }] }]}>
          <TrackRow track={active.track} index={active.to} showIndex sorting dragging onPress={() => {}} />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: { flex: 1, overflow: 'hidden' },
  row: { height: ROW_HEIGHT, justifyContent: 'center' },
  hover: { position: 'absolute', top: 0, left: 0, right: 0, height: ROW_HEIGHT, justifyContent: 'center', zIndex: 1 },
});
