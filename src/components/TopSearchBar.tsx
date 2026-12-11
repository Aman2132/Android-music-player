import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Colors, Radii, Spacing } from '@/theme/tokens';

interface TopSearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  resultCount?: number;
  rightSlot?: React.ReactNode;
}

export function TopSearchBar({
  value,
  onChangeText,
  placeholder,
  resultCount,
  rightSlot,
}: TopSearchBarProps) {
  const hasQuery = value.trim().length > 0;

  return (
    <View style={styles.row}>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={Colors.textSecondary} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={Colors.textMuted}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          style={styles.input}
          accessibilityLabel={placeholder}
        />
        {hasQuery && typeof resultCount === 'number' && (
          <View style={styles.countPill}>
            <Text style={styles.countText}>{resultCount}</Text>
          </View>
        )}
        {value.length > 0 && (
          <Pressable
            onPress={() => onChangeText('')}
            hitSlop={10}
            style={styles.clearBtn}
            accessibilityLabel="Clear search"
          >
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </Pressable>
        )}
      </View>
      {rightSlot}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    paddingHorizontal: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '500',
    paddingVertical: 0,
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    backgroundColor: Colors.accentSoft,
  },
  countText: {
    color: Colors.accent,
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  clearBtn: {
    padding: 2,
  },
});
