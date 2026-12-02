import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Artwork } from '@/components/Artwork';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { Colors, MINI_PLAYER_HEIGHT, Radii, hexToRgba } from '@/theme/tokens';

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
    <Pressable
      onPress={() => router.push('/player')}
      style={({ pressed }) => [
        styles.wrapper,
        pressed && { opacity: 0.94, transform: [{ scale: 0.992 }] },
      ]}
    >
      <LinearGradient
        colors={[
          hexToRgba(currentTrack.primaryColor, 0.48),
          hexToRgba(currentTrack.secondaryColor, 0.34),
          '#18181F',
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        <View style={styles.content}>
          <Artwork
            source={currentTrack.artwork}
            size={44}
            borderRadius={8}
            primaryColor={currentTrack.primaryColor}
            secondaryColor={currentTrack.secondaryColor}
          />

          <View style={styles.meta}>
            <Text style={styles.title} numberOfLines={1}>
              {currentTrack.title}
            </Text>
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
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityLabel={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
            >
              <Ionicons
                name={liked ? 'heart' : 'heart-outline'}
                size={21}
                color={liked ? Colors.accent : Colors.textPrimary}
              />
            </Pressable>

            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                togglePlayPause();
              }}
              hitSlop={10}
              style={styles.playBtn}
              accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={21}
                color={Colors.textPrimary}
              />
            </Pressable>

            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                playNext(false);
              }}
              hitSlop={10}
              style={styles.iconBtn}
              accessibilityLabel="Next track"
            >
              <Ionicons name="play-skip-forward" size={19} color={Colors.textSecondary} />
            </Pressable>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${progress * 100}%`,
                backgroundColor: Colors.textPrimary,
              },
            ]}
          />
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 10,
    marginBottom: 8,
    borderRadius: Radii.md,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 10,
  },
  card: {
    height: MINI_PLAYER_HEIGHT,
    backgroundColor: '#18181F',
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    justifyContent: 'space-between',
  },
  content: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 10,
  },
  meta: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  artist: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.12)',
    width: '100%',
  },
  progressFill: {
    height: 2,
  },
});
