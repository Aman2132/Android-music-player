import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { usePlayer } from '@/context/PlayerContext';
import { EQ_PRESETS } from '@/data/catalog';
import { Colors, Radii, Spacing } from '@/theme/tokens';

interface EqualizerSheetProps {
  visible: boolean;
  onClose: () => void;
}

const BAND_LABELS = ['60Hz', '230Hz', '910Hz', '3.6k', '14k'];
const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5];
const VOLUME_OPTIONS = [0.25, 0.5, 0.75, 1.0];

export function EqualizerSheet({ visible, onClose }: EqualizerSheetProps) {
  const { eqPreset, setEqPreset, playbackRate, setPlaybackRate, volume, setVolume } =
    usePlayer();

  const activePreset =
    EQ_PRESETS.find((p) => p.id === eqPreset) ?? EQ_PRESETS[0];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View>
              <Text style={styles.heading}>Audio Engine & EQ</Text>
              <Text style={styles.subheading}>
                {activePreset.name} â€¢ {playbackRate}x Speed â€¢ {Math.round(volume * 100)}% Gain
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={Colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            {/* 5-Band EQ Spectrum Preview */}
            <View style={styles.eqGraphCard}>
              <View style={styles.eqBarsRow}>
                {activePreset.bands.map((db, idx) => {
                  const pct = Math.max(12, Math.min(100, ((db + 12) / 24) * 100));
                  return (
                    <View key={BAND_LABELS[idx]} style={styles.bandCol}>
                      <Text style={styles.dbText}>
                        {db > 0 ? `+${db}` : db}dB
                      </Text>
                      <View style={styles.bandTrack}>
                        <View
                          style={[
                            styles.bandFill,
                            {
                              height: `${pct}%`,
                              backgroundColor: db >= 0 ? Colors.accent : Colors.cyan,
                            },
                          ]}
                        />
                      </View>
                      <Text style={styles.freqLabel}>{BAND_LABELS[idx]}</Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* EQ Preset Pills */}
            <Text style={styles.sectionLabel}>Acoustic Profile</Text>
            <View style={styles.presetGrid}>
              {EQ_PRESETS.map((preset) => {
                const selected = preset.id === eqPreset;
                return (
                  <Pressable
                    key={preset.id}
                    onPress={() => setEqPreset(preset.id)}
                    style={[styles.presetCard, selected && styles.presetSelected]}
                  >
                    <Text
                      style={[
                        styles.presetName,
                        selected && { color: Colors.accent },
                      ]}
                    >
                      {preset.name}
                    </Text>
                    <Text style={styles.presetSub} numberOfLines={1}>
                      {preset.subtitle}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Live Playback Speed */}
            <Text style={styles.sectionLabel}>Playback Speed (Live)</Text>
            <View style={styles.pillRow}>
              {SPEED_OPTIONS.map((rate) => {
                const selected = Math.abs(playbackRate - rate) < 0.01;
                return (
                  <Pressable
                    key={rate}
                    onPress={() => setPlaybackRate(rate)}
                    style={[styles.pill, selected && styles.pillSelected]}
                  >
                    <Text style={[styles.pillText, selected && styles.pillTextSelected]}>
                      {rate}x
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Live Output Volume */}
            <Text style={styles.sectionLabel}>Output Gain (Live)</Text>
            <View style={styles.pillRow}>
              {VOLUME_OPTIONS.map((vol) => {
                const selected = Math.abs(volume - vol) < 0.05;
                return (
                  <Pressable
                    key={vol}
                    onPress={() => setVolume(vol)}
                    style={[styles.pill, selected && styles.pillSelected]}
                  >
                    <Text style={[styles.pillText, selected && styles.pillTextSelected]}>
                      {Math.round(vol * 100)}%
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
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
    maxHeight: '82%',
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
  },
  heading: {
    color: Colors.textPrimary,
    fontSize: 19,
    fontWeight: '800',
  },
  subheading: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.surfaceHighlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: 32,
    gap: 14,
  },
  eqGraphCard: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radii.lg,
    paddingVertical: 16,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  eqBarsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
  },
  bandCol: {
    alignItems: 'center',
    gap: 8,
  },
  dbText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  bandTrack: {
    width: 14,
    height: 92,
    borderRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.08)',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  bandFill: {
    width: '100%',
    borderRadius: 7,
  },
  freqLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  sectionLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetCard: {
    width: '48.5%',
    padding: 12,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  presetSelected: {
    borderColor: Colors.accent,
    backgroundColor: 'rgba(30, 215, 96, 0.1)',
  },
  presetName: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  presetSub: {
    color: Colors.textMuted,
    fontSize: 11.5,
    marginTop: 2,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pill: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  pillSelected: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  pillText: {
    color: Colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pillTextSelected: {
    color: '#0A0A0D',
  },
});
