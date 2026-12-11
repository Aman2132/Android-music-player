import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Artwork } from '@/components/Artwork';
import { Visualizer } from '@/components/Visualizer';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, hexToRgba } from '@/theme/tokens';

export function MiniPlayer() {
  const router = useRouter();
  const { isLiked, toggleLike } = useLibrary();
  const {
    currentTrack,
    isPlaying,
    position,
    duration,
    togglePlayPause,
    playNext,
    playPrevious,
  } = usePlayer();

  if (!currentTrack) return null;

  const liked = isLiked(currentTrack.id);
  const progress =
    duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0;
  const primary = currentTrack.primaryColor || Colors.accent;
  const secondary = currentTrack.secondaryColor || '#14141D';

  return (
    <View style={styles.outerDock}>
      <Pressable
        onPress={() => router.push('/player')}
        accessibilityRole="button"
        accessibilityLabel={`Now playing ${currentTrack.title} by ${currentTrack.artist}. Open player`}
        style={({ pressed }) => [
          styles.islandShadow,
          { shadowColor: primary },
          pressed && { opacity: 0.96, transform: [{ scale: 0.99 }] },
        ]}
      >
        <View style={styles.islandShell}>
          <LinearGradient
            colors={[
              hexToRgba(primary, 0.42),
              hexToRgba(secondary, 0.2),
              'rgba(9, 9, 14, 0.98)',
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(255, 255, 255, 0.16)', 'rgba(255, 255, 255, 0)']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 0.42 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          <View style={styles.content}>
            <View
              style={[
                styles.artRing,
                {
                  borderColor: isPlaying
                    ? hexToRgba(Colors.accent, 0.85)
                    : 'rgba(255, 255, 255, 0.22)',
                },
              ]}
            >
              <Artwork
                source={currentTrack.artwork}
                size={42}
                borderRadius={21}
                primaryColor={primary}
                secondaryColor={secondary}
              />
            </View>

            <View style={styles.meta}>
              <View style={styles.titleRow}>
                <Text style={styles.title} numberOfLines={1}>
                  {currentTrack.title}
                </Text>
                {isPlaying && (
                  <Visualizer
                    isPlaying={isPlaying}
                    barCount={3}
                    height={10}
                    barWidth={2.5}
                    gap={2}
                  />
                )}
              </View>
              <Text style={styles.artist} numberOfLines={1}>
                {currentTrack.artist}
              </Text>
            </View>

            <View style={styles.actions}>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  toggleLike(currentTrack.id);
                }}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.heartBtn,
                  pressed && { opacity: 0.7 },
                ]}
                accessibilityLabel={liked ? 'Remove from Favorites' : 'Save to Favorites'}
              >
                <Ionicons
                  name={liked ? 'heart' : 'heart-outline'}
                  size={17}
                  color={liked ? Colors.accent : 'rgba(255, 255, 255, 0.85)'}
                />
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  playPrevious();
                }}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.skipCircleBtn,
                  pressed && {
                    transform: [{ scale: 0.93 }],
                    backgroundColor: 'rgba(255,255,255,0.24)',
                  },
                ]}
                accessibilityLabel="Previous track"
              >
                <Ionicons name="play-skip-back" size={16} color="#FFFFFF" />
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  togglePlayPause();
                }}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.playCircleBtn,
                  pressed && { transform: [{ scale: 0.93 }] },
                ]}
                accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
              >
                <Ionicons
                  name={isPlaying ? 'pause' : 'play'}
                  size={17}
                  color="#08080D"
                  style={!isPlaying ? { marginLeft: 2 } : undefined}
                />
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  playNext(false);
                }}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.skipCircleBtn,
                  pressed && {
                    transform: [{ scale: 0.93 }],
                    backgroundColor: 'rgba(255,255,255,0.24)',
                  },
                ]}
                accessibilityLabel="Next track"
              >
                <Ionicons name="play-skip-forward" size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          <View style={styles.progressTrack} pointerEvents="none">
            <View
              style={[
                styles.progressFill,
                {
                  width: `${progress * 100}%`,
                  backgroundColor: Colors.accent,
                },
              ]}
            />
          </View>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  outerDock: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  islandShadow: {
    borderRadius: 34,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 18,
    elevation: 14,
  },
  islandShell: {
    height: 70,
    borderRadius: 34,
    backgroundColor: '#08080D',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  content: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 10,
    paddingRight: 10,
    gap: 9,
  },
  artRing: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#06060A',
  },
  meta: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  artist: {
    color: Colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  heartBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  skipCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  progressTrack: {
    height: 2.5,
    marginHorizontal: 22,
    marginBottom: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: 2.5,
    borderRadius: 2,
  },
});
