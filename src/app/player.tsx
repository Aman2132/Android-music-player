import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/Artwork';
import { EqualizerSheet } from '@/components/EqualizerSheet';
import { PlaylistPickerSheet } from '@/components/PlaylistModals';
import { ProgressBar } from '@/components/ProgressBar';
import { QueueSheet } from '@/components/QueueSheet';
import { SleepTimerSheet } from '@/components/SleepTimerSheet';
import { TrackActionSheet } from '@/components/TrackActionSheet';
import { Visualizer } from '@/components/Visualizer';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { useRiff } from '@/context/RiffContext';
import { Colors, Radii, Spacing, formatDuration, hexToRgba } from '@/theme/tokens';

export default function NowPlayingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { isLiked, toggleLike } = useLibrary();
  const { status: riffStatus, available: riffAvailable } = useRiff();
  const {
    currentTrack,
    sourceLabel,
    isPlaying,
    position,
    duration,
    shuffle,
    repeatMode,
    eqPreset,
    playbackRate,
    sleepTimer,
    sleepRemainingSec,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    toggleShuffle,
    cycleRepeatMode,
  } = usePlayer();

  const [showLyrics, setShowLyrics] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [showEq, setShowEq] = useState(false);
  const [showTimer, setShowTimer] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [showPicker, setShowPicker] = useState(false);

  const artworkSize = Math.min(340, Math.max(240, width - 56));

  const activeLyricIndex = useMemo(() => {
    const lines = currentTrack?.lyrics;
    if (!lines || lines.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (position >= lines[i].time) idx = i;
    }
    return idx;
  }, [currentTrack?.lyrics, position]);

  if (!currentTrack) {
    return (
      <View style={[styles.root, styles.centered]}>
        <Text style={styles.emptyMsg}>No track selected</Text>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>Return to Library</Text>
        </Pressable>
      </View>
    );
  }

  const liked = isLiked(currentTrack.id);
  const hasLyrics = Boolean(currentTrack.lyrics && currentTrack.lyrics.length > 0);
  const timerActive = sleepTimer !== null;

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={[
          hexToRgba(currentTrack.primaryColor, 0.72),
          hexToRgba(currentTrack.secondaryColor, 0.25),
          Colors.bgDeep,
        ]}
        locations={[0, 0.45, 0.92]}
        style={StyleSheet.absoluteFill}
      />

      <View
        style={[
          styles.container,
          {
            paddingTop: insets.top + 8,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
          },
        ]}
      >
        {/* Top Bar */}
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            style={styles.topBtn}
            accessibilityLabel="Minimize player"
          >
            <Ionicons name="chevron-down" size={26} color={Colors.textPrimary} />
          </Pressable>

          <View style={styles.topCenter}>
            <Text style={styles.playingFromLabel}>PLAYING FROM</Text>
            <Text style={styles.playingFromTitle} numberOfLines={1}>
              {sourceLabel}
            </Text>
          </View>

          {riffAvailable && <Pressable
            onPress={() => router.push('/library-settings')}
            style={styles.topBtn}
            accessibilityLabel={`Riff voice settings. ${riffStatus.message}`}
          >
            <Ionicons name={riffStatus.phase === 'listening' ? 'mic' : 'mic-outline'} size={22}
              color={['armed', 'listening'].includes(riffStatus.phase) ? Colors.accent : Colors.textSecondary} />
          </Pressable>}
          <Pressable
            onPress={() => setShowActions(true)}
            hitSlop={12}
            style={styles.topBtn}
            accessibilityLabel="Track options"
          >
            <Ionicons name="ellipsis-horizontal" size={22} color={Colors.textPrimary} />
          </Pressable>
        </View>

        {/* Center Stage: Artwork OR Synced Lyrics */}
        <View style={styles.stage}>
          {showLyrics ? (
            <View
              style={[
                styles.lyricsCard,
                {
                  width: artworkSize,
                  height: artworkSize,
                  backgroundColor: hexToRgba(currentTrack.primaryColor, 0.32),
                },
              ]}
            >
              <View style={styles.lyricsHeader}>
                <Text style={styles.lyricsHeading}>Lyrics</Text>
                <Pressable
                  onPress={() => setShowLyrics(false)}
                  style={styles.lyricsClose}
                >
                  <Ionicons name="image-outline" size={16} color={Colors.textPrimary} />
                  <Text style={styles.lyricsCloseText}>Cover</Text>
                </Pressable>
              </View>

              {hasLyrics ? (
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.lyricsScroll}
                >
                  {currentTrack.lyrics?.map((line, idx) => {
                    const active = idx === activeLyricIndex;
                    return (
                      <Pressable
                        key={`${line.time}-${idx}`}
                        onPress={() => seekTo(line.time)}
                        style={styles.lyricLineBtn}
                      >
                        <Text
                          style={[
                            styles.lyricLine,
                            active && styles.lyricLineActive,
                          ]}
                        >
                          {line.text}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : (
                <View style={styles.noLyrics}>
                  <Ionicons name="musical-note" size={28} color={Colors.textSecondary} />
                  <Text style={styles.noLyricsText}>
                    Local audio file â€” enjoy pure instrumental playback.
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.artworkStage}>
              <View style={styles.artworkShadow}>
                <Artwork
                  source={currentTrack.artwork}
                  size={artworkSize}
                  borderRadius={18}
                  primaryColor={currentTrack.primaryColor}
                  secondaryColor={currentTrack.secondaryColor}
                />
              </View>

              <View style={styles.telemetryPill}>
                <Visualizer
                  isPlaying={isPlaying}
                  barCount={5}
                  height={14}
                  barWidth={3}
                  gap={2.5}
                />
                <Text style={styles.telemetryText}>
                  {currentTrack.genre}
                  {currentTrack.bpm ? ` â€¢ ${currentTrack.bpm} BPM` : ''}
                  {playbackRate !== 1 ? ` â€¢ ${playbackRate}x` : ''}
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Track Meta + Heart */}
        <View style={styles.metaRow}>
          <View style={styles.metaTextCol}>
            <Text style={styles.trackTitle} numberOfLines={1}>
              {currentTrack.title}
            </Text>
            <Text style={styles.trackArtist} numberOfLines={1}>
              {currentTrack.artist} â€¢ {currentTrack.album}
            </Text>
          </View>

          <Pressable
            onPress={() => toggleLike(currentTrack.id)}
            hitSlop={12}
            style={styles.heartBtn}
            accessibilityLabel={liked ? 'Remove from Liked Songs' : 'Like track'}
          >
            <Ionicons
              name={liked ? 'heart' : 'heart-outline'}
              size={27}
              color={liked ? Colors.accent : Colors.textPrimary}
            />
          </Pressable>
        </View>

        {/* Scrubber */}
        <ProgressBar
          position={position}
          duration={duration}
          onSeek={seekTo}
          accentColor={Colors.textPrimary}
        />

        {/* Main Transport Controls */}
        <View style={styles.transportRow}>
          <Pressable
            onPress={toggleShuffle}
            hitSlop={10}
            style={styles.secondaryControl}
            accessibilityLabel="Shuffle"
          >
            <Ionicons
              name="shuffle"
              size={24}
              color={shuffle ? Colors.accent : Colors.textSecondary}
            />
            {shuffle && <View style={styles.activeDot} />}
          </Pressable>

          <Pressable
            onPress={() => playPrevious()}
            hitSlop={10}
            style={styles.skipControl}
            accessibilityLabel="Previous track"
          >
            <Ionicons name="play-skip-back" size={32} color={Colors.textPrimary} />
          </Pressable>

          <Pressable
            onPress={togglePlayPause}
            style={({ pressed }) => [
              styles.playCircle,
              pressed && { transform: [{ scale: 0.94 }] },
            ]}
            accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
          >
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={34}
              color="#0A0A0D"
              style={!isPlaying ? { marginLeft: 3 } : undefined}
            />
          </Pressable>

          <Pressable
            onPress={() => playNext(false)}
            hitSlop={10}
            style={styles.skipControl}
            accessibilityLabel="Next track"
          >
            <Ionicons name="play-skip-forward" size={32} color={Colors.textPrimary} />
          </Pressable>

          <Pressable
            onPress={cycleRepeatMode}
            hitSlop={10}
            style={styles.secondaryControl}
            accessibilityLabel="Repeat mode"
          >
            <Ionicons
              name="repeat"
              size={24}
              color={repeatMode !== 'off' ? Colors.accent : Colors.textSecondary}
            />
            {repeatMode === 'one' && (
              <View style={styles.repeatOneBadge}>
                <Text style={styles.repeatOneText}>1</Text>
              </View>
            )}
            {repeatMode !== 'off' && <View style={styles.activeDot} />}
          </Pressable>
        </View>

        {/* Bottom Utility Dock */}
        <View style={styles.utilityRow}>
          <Pressable
            onPress={() => setShowLyrics((v) => !v)}
            style={styles.utilBtn}
          >
            <Ionicons
              name="chatbox-ellipses-outline"
              size={20}
              color={showLyrics ? Colors.accent : Colors.textSecondary}
            />
            <Text
              style={[
                styles.utilLabel,
                showLyrics && { color: Colors.accent },
              ]}
            >
              Lyrics
            </Text>
          </Pressable>

          <Pressable onPress={() => setShowEq(true)} style={styles.utilBtn}>
            <Ionicons
              name="options-outline"
              size={20}
              color={eqPreset !== 'flat' || playbackRate !== 1 ? Colors.accent : Colors.textSecondary}
            />
            <Text
              style={[
                styles.utilLabel,
                (eqPreset !== 'flat' || playbackRate !== 1) && { color: Colors.accent },
              ]}
            >
              EQ
            </Text>
          </Pressable>

          <Pressable onPress={() => setShowTimer(true)} style={styles.utilBtn}>
            <Ionicons
              name="moon-outline"
              size={20}
              color={timerActive ? Colors.accent : Colors.textSecondary}
            />
            <Text style={[styles.utilLabel, timerActive && { color: Colors.accent }]}>
              {sleepRemainingSec !== null
                ? formatDuration(sleepRemainingSec)
                : sleepTimer === 'track_end'
                  ? 'End'
                  : 'Timer'}
            </Text>
          </Pressable>

          <Pressable onPress={() => setShowPicker(true)} style={styles.utilBtn}>
            <Ionicons name="add-circle-outline" size={20} color={Colors.textSecondary} />
            <Text style={styles.utilLabel}>Save</Text>
          </Pressable>

          <Pressable onPress={() => setShowQueue(true)} style={styles.utilBtn}>
            <Ionicons name="list" size={21} color={Colors.textSecondary} />
            <Text style={styles.utilLabel}>Queue</Text>
          </Pressable>
        </View>
      </View>

      <QueueSheet visible={showQueue} onClose={() => setShowQueue(false)} />
      <EqualizerSheet visible={showEq} onClose={() => setShowEq(false)} />
      <SleepTimerSheet visible={showTimer} onClose={() => setShowTimer(false)} />

      <TrackActionSheet
        track={currentTrack}
        visible={showActions}
        onClose={() => setShowActions(false)}
        onAddToPlaylist={() => setShowPicker(true)}
      />

      <PlaylistPickerSheet
        track={currentTrack}
        visible={showPicker}
        onClose={() => setShowPicker(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bgDeep,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  emptyMsg: {
    color: Colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  backBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accent,
  },
  backBtnText: {
    color: '#0A0A0D',
    fontWeight: '700',
  },
  container: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCenter: {
    flex: 1,
    alignItems: 'center',
  },
  playingFromLabel: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  playingFromTitle: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 1,
  },
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 6,
  },
  artworkStage: {
    alignItems: 'center',
    gap: 14,
  },
  artworkShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.55,
    shadowRadius: 28,
    elevation: 18,
  },
  telemetryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  telemetryText: {
    color: Colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  lyricsCard: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: 18,
    overflow: 'hidden',
  },
  lyricsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  lyricsHeading: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  lyricsClose: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  lyricsCloseText: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  lyricsScroll: {
    gap: 14,
    paddingVertical: 6,
  },
  lyricLineBtn: {
    paddingVertical: 2,
  },
  lyricLine: {
    color: 'rgba(255,255,255,0.48)',
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 25,
  },
  lyricLineActive: {
    color: Colors.textPrimary,
    fontSize: 19.5,
  },
  noLyrics: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  noLyricsText: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  metaTextCol: {
    flex: 1,
  },
  trackTitle: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  trackArtist: {
    color: Colors.textSecondary,
    fontSize: 14.5,
    fontWeight: '500',
    marginTop: 2,
  },
  heartBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  secondaryControl: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  skipControl: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  activeDot: {
    position: 'absolute',
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.accent,
  },
  repeatOneBadge: {
    position: 'absolute',
    top: 8,
    right: 6,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatOneText: {
    color: '#0A0A0D',
    fontSize: 8.5,
    fontWeight: '900',
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  utilBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 52,
    paddingVertical: 6,
  },
  utilLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
