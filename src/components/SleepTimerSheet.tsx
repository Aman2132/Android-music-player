import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { usePlayer } from '@/context/PlayerContext';
import { Colors, Radii, Spacing, formatDuration } from '@/theme/tokens';
import type { SleepTimerOption } from '@/types/music';

interface SleepTimerSheetProps {
  visible: boolean;
  onClose: () => void;
}

const OPTIONS: { value: SleepTimerOption; label: string; sub: string }[] = [
  { value: null, label: 'Off', sub: 'Continuous playback' },
  { value: 5, label: '5 minutes', sub: 'Quick wind-down' },
  { value: 15, label: '15 minutes', sub: 'Short nap timer' },
  { value: 30, label: '30 minutes', sub: 'Deep sleep fade' },
  { value: 45, label: '45 minutes', sub: 'Extended night session' },
  { value: 'track_end', label: 'End of track', sub: 'Pause after current song finishes' },
];

export function SleepTimerSheet({ visible, onClose }: SleepTimerSheetProps) {
  const { sleepTimer, sleepRemainingSec, setSleepTimer } = usePlayer();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View>
              <Text style={styles.heading}>Sleep Timer</Text>
              <Text style={styles.subheading}>
                {sleepRemainingSec !== null
                  ? `Pausing in ${formatDuration(sleepRemainingSec)}`
                  : sleepTimer === 'track_end'
                    ? 'Will pause when current track finishes'
                    : 'Automatically pause playback'}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={Colors.textPrimary} />
            </Pressable>
          </View>

          <View style={styles.list}>
            {OPTIONS.map((opt) => {
              const selected = sleepTimer === opt.value;
              return (
                <Pressable
                  key={String(opt.value)}
                  onPress={() => {
                    setSleepTimer(opt.value);
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.row,
                    selected && styles.rowSelected,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <View>
                    <Text style={[styles.label, selected && { color: Colors.accent }]}>
                      {opt.label}
                    </Text>
                    <Text style={styles.sub}>{opt.sub}</Text>
                  </View>
                  {selected && (
                    <Ionicons name="checkmark-circle" size={22} color={Colors.accent} />
                  )}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    borderTopWidth: 1,
    borderColor: Colors.borderStrong,
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    paddingBottom: 30,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  heading: {
    color: Colors.textPrimary,
    fontSize: 19,
    fontWeight: '800',
  },
  subheading: {
    color: Colors.accent,
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.surfaceHighlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rowSelected: {
    borderColor: Colors.accent,
    backgroundColor: 'rgba(30, 215, 96, 0.1)',
  },
  label: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  sub: {
    color: Colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
});
