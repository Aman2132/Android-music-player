import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useRiff } from '@/context/RiffContext';
import { Colors, Radii } from '@/theme/tokens';

export function RiffSettings() {
  const {
    status,
    available,
    busy,
    headset,
    setHeadset,
    voiceFeedback,
    setVoiceFeedback,
    wakeWord,
    setWakeWord,
    isCapturingWakeWord,
    captureWakeWord,
    prepare,
    cancelDownload,
    enable,
    disable,
  } = useRiff();

  const [draftOverride, setDraftOverride] = useState<string | null>(null);
  const draftWakeWord = draftOverride ?? wakeWord;

  const enabled = ['armed', 'listening', 'starting'].includes(status.phase);
  const downloading = status.phase === 'downloading';
  const displayWake = wakeWord.charAt(0).toUpperCase() + wakeWord.slice(1);

  const handleSaveWakeWord = () => {
    setWakeWord(draftWakeWord);
    setDraftOverride(null);
  };

  const handleCaptureWakeWord = async () => {
    try {
      const heard = await captureWakeWord();
      if (heard) setDraftOverride(null);
    } catch (error) {
      Alert.alert(
        'Could not capture name',
        error instanceof Error ? error.message : 'Please try speaking clearly again.',
      );
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <Text style={styles.title}>{displayWake} voice control</Text>
        <Switch
          accessibilityLabel="Enable voice control"
          value={enabled}
          disabled={!available || !status.modelReady || busy}
          onValueChange={(value) => {
            void (value ? enable() : disable());
          }}
          trackColor={{ true: Colors.accent }}
        />
      </View>

      <Text style={styles.detail}>
        While active (open, playing, or paused under 15 min), say “{displayWake}” for a bell chime. In standby (closed or idle 15 min), say “Hey {displayWake}” — it replies “Hello sir” and listens for your command.
      </Text>
      <Text style={styles.detail}>
        Runs offline in the background even with the screen locked. Speech is processed on your phone and never uploaded or saved.
      </Text>

      {available && (
        <View style={styles.wakeCard}>
          <Text style={styles.label}>Wake word</Text>
          <Text style={styles.detail}>
            Customize the word that wakes voice control (type it or tap Say name).
          </Text>
          <View style={styles.wakeRow}>
            <TextInput
              value={draftWakeWord}
              onChangeText={setDraftOverride}
              onSubmitEditing={handleSaveWakeWord}
              placeholder="riff"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.wakeInput}
              accessibilityLabel="Wake word input"
            />
            <Pressable
              onPress={handleSaveWakeWord}
              style={styles.wakeBtn}
              accessibilityRole="button"
              accessibilityLabel="Save wake word"
            >
              <Text style={styles.wakeBtnText}>Save</Text>
            </Pressable>
            <Pressable
              onPress={() => void handleCaptureWakeWord()}
              disabled={!status.modelReady || isCapturingWakeWord}
              style={[
                styles.sayBtn,
                (!status.modelReady || isCapturingWakeWord) && { opacity: 0.5 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Say wake word"
            >
              {isCapturingWakeWord ? (
                <ActivityIndicator size="small" color="#0A0A0D" />
              ) : (
                <Ionicons name="mic" size={16} color="#0A0A0D" />
              )}
              <Text style={styles.sayBtnText}>
                {isCapturingWakeWord ? 'Listening…' : 'Say name'}
              </Text>
            </Pressable>
          </View>
        </View>
      )}

      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.label}>Voice feedback</Text>
          <Text style={styles.detail}>
            Speak short offline confirmations and announce songs played by voice.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Voice feedback"
          value={voiceFeedback}
          disabled={busy || !available}
          onValueChange={setVoiceFeedback}
          trackColor={{ true: Colors.accent }}
        />
      </View>

      <View style={styles.row}>
        <View style={styles.text}>
          <Text style={styles.label}>Auto-switch headset microphone</Text>
          <Text style={styles.detail}>
            Automatically uses wired or Bluetooth headset mics when connected, and switches back to the phone mic when disconnected. Turn off to always use the phone mic.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Auto-switch headset microphone"
          value={headset}
          disabled={enabled || busy || !available}
          onValueChange={setHeadset}
          trackColor={{ true: Colors.accent }}
        />
      </View>

      <Text accessibilityLiveRegion="polite" style={styles.status}>
        {available
          ? status.message
          : 'Available on Android after installing a new native build.'}
      </Text>
      {status.input && enabled && <Text style={styles.detail}>{status.input}</Text>}
      {!status.modelReady && available && (
        <>
          <Text style={styles.detail}>
            One-time English model download: about 40 MB; about 70 MB on your phone after setup. Then works offline.
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={busy && !downloading}
            onPress={() => {
              if (downloading) cancelDownload();
              else void prepare();
            }}
            style={styles.button}
          >
            <Text style={styles.link}>
              {downloading ? 'Cancel download' : 'Download offline voice model'}
            </Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { padding: 20, gap: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1, gap: 5 },
  title: { flex: 1, color: Colors.textPrimary, fontSize: 21, fontWeight: '700' },
  label: { color: Colors.textPrimary, fontSize: 15, fontWeight: '600' },
  detail: { color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  status: { color: Colors.textPrimary, fontSize: 14, lineHeight: 20 },
  button: { minHeight: 48, justifyContent: 'center' },
  link: { color: Colors.accent, fontWeight: '600' },
  wakeCard: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radii.md,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  wakeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  wakeInput: {
    flex: 1,
    backgroundColor: Colors.bg,
    color: Colors.textPrimary,
    borderRadius: Radii.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  wakeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: Radii.sm,
    backgroundColor: Colors.surfaceHighlight,
  },
  wakeBtnText: { color: Colors.textPrimary, fontSize: 13, fontWeight: '600' },
  sayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: Radii.sm,
    backgroundColor: Colors.accent,
  },
  sayBtnText: { color: '#0A0A0D', fontSize: 13, fontWeight: '700' },
});
