import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Colors } from '@/theme/tokens';

interface ArtworkProps {
  source?: number | string | null;
  size: number;
  borderRadius?: number;
  primaryColor?: string;
  secondaryColor?: string;
  iconName?: keyof typeof Ionicons.glyphMap;
}

export function Artwork({
  source,
  size,
  borderRadius = 8,
  primaryColor = '#1ED760',
  secondaryColor = '#0E241C',
  iconName = 'musical-notes',
}: ArtworkProps) {
  const [failedSource, setFailedSource] = useState<ArtworkProps['source']>();
  if (source !== null && source !== undefined && source !== failedSource) {
    return (
      <View
        style={[
          styles.frame,
          { width: size, height: size, borderRadius },
        ]}
      >
        <Image
          source={typeof source === 'string' ? { uri: source } : source}
          style={{ width: size, height: size, borderRadius }}
          contentFit="cover"
          transition={200}
          onError={() => setFailedSource(source)}
        />
      </View>
    );
  }

  return (
    <LinearGradient
      colors={[primaryColor, secondaryColor]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.frame,
        styles.fallback,
        { width: size, height: size, borderRadius },
      ]}
    >
      <View
        style={[
          styles.innerRing,
          {
            width: size * 0.64,
            height: size * 0.64,
            borderRadius: (size * 0.64) / 2,
          },
        ]}
      >
        <Ionicons
          name={iconName}
          size={Math.max(14, Math.round(size * 0.34))}
          color={Colors.textPrimary}
        />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerRing: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10, 10, 13, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
});
