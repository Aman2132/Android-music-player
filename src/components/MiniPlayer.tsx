import { Ionicons } from '@expo/vector-icons';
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
  const { currentTrack, isPlaying, position, duration, togglePlayPause, playNext } =
    usePlayer();

  if (!currentTrack) return null;

  const liked = isLiked(currentTrack.id);
  const progress =
    duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0;

  return (
    <View style={styles.outerDock}>
      <Pressable
        onPress={() => router.push('/player')}
        accessibilityRole="button"
        accessibilityLabel={`Now playing ${currentTrack.title} by ${currentTrack.artist}. Open player`}
        style={({ pressed }) => [
          styles.islandShadow,
          { shadowColor: currentTrack.primaryColor || Colors.accent },
          pressed && { opacity: 0.96, transform: [{ scale: 0.99 }] },
        ]}
      >
        <View style={styles.islandShell}>
          <LinearGradient
            colors={[
              hexToRgba(currentTrack.primaryColor, 0.36),
              hexToRgba(currentTrack.secondaryColor, 0.16),
              'rgba(14, 14, 21, 0.96)',
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient
            colors={['rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0)']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 0.45 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          <View style={styles.content}>
            <View
              style={[
                styles.artRing,
                {
                  borderColor: isPlaying
                    ? hexToRgba(Colors.accent, 0.8)
                    : Colors.borderStrong,
                },
              ]}
            >
              <Artwork
                source={currentTrack.artwork}
                size={42}
                borderRadius={21}
                primaryColor={currentTrack.primaryColor}
                secondaryColor={currentTrack.secondaryColor}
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
                  styles.ghostCircleBtn,
                  pressed && { opacity: 0.7 },
                ]}
                accessibilityLabel={liked ? 'Remove from Favorites' : 'Save to Favorites'}
              >
                <Ionicons
                  name={liked ? 'heart' : 'heart-outline'}
                  size={18}
                  color={liked ? Colors.accent : '#FFFFFF'}
                />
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
                  size={18}
                  color="#0A0A0D"
                  style={!isPlaying ? { marginLeft: 2 } : undefined}
                />
              </Pressable>

              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  playNext(false);
                }}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.nextCircleBtn,
                  pressed && { transform: [{ scale: 0.93 }], backgroundColor: 'rgba(255,255,255,0.24)' },
                ]}
                accessibilityLabel="Next track"
              >
                <Ionicons name="play-skip-forward" size={17} color="#FFFFFF" />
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
    borderRadius: 32,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.42,
    shadowRadius: 18,
    elevation: 14,
  },
  islandShell: {
    height: 68,
    borderRadius: 32,
    backgroundColor: '#0E0E15',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  content: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 10,
    paddingRight: 11,
    gap: 10,
  },
  artRing: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#09090D',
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
    gap: 6,
    flexShrink: 0,
  },
  ghostCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  playCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  nextCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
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
