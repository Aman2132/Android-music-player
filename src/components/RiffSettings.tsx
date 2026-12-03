import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { useRiff } from '@/context/RiffContext';
import { Colors } from '@/theme/tokens';

export function RiffSettings() {
  const { status, available, busy, headset, setHeadset, prepare, cancelDownload, enable, disable } = useRiff();
  const enabled = ['armed', 'listening', 'starting'].includes(status.phase);
  const downloading = status.phase === 'downloading';
  return <View style={styles.root}>
    <View style={styles.row}>
      <Text style={styles.title}>Riff voice control</Text>
      <Switch accessibilityLabel="Enable Riff voice control" value={enabled} disabled={!available || !status.modelReady || busy}
        onValueChange={(value) => { void (value ? enable() : disable()); }} trackColor={{ true: Colors.accent }} />
    </View>
    <Text style={styles.detail}>Say “Riff”, wait for the tone, then “next” or “previous”. Music lowers while listening and returns after a command or seven seconds. “Cancel” ends the command.</Text>
    <Text style={styles.detail}>Enable before riding. Listening continues with the screen locked and uses extra battery. Speech is processed on your phone; audio is never uploaded or saved.</Text>
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.label}>Use headset microphone</Text>
        <Text style={styles.detail}>Recommended inside a helmet. Bluetooth may switch to call-quality audio while Riff is enabled. Turn off to test with the phone mic.</Text>
      </View>
      <Switch accessibilityLabel="Use headset microphone" value={headset} disabled={enabled || busy || !available} onValueChange={setHeadset} trackColor={{ true: Colors.accent }} />
    </View>
    <Text accessibilityLiveRegion="polite" style={styles.status}>{available ? status.message : 'Available on Android after installing a new native build.'}</Text>
    {status.input && enabled && <Text style={styles.detail}>{status.input}</Text>}
    {!status.modelReady && available && <>
      <Text style={styles.detail}>One-time English model download: about 40 MB; about 70 MB on your phone after setup. Then works offline.</Text>
      <Pressable accessibilityRole="button" disabled={busy && !downloading} onPress={() => { if (downloading) cancelDownload(); else void prepare(); }} style={styles.button}>
        <Text style={styles.link}>{downloading ? 'Cancel download' : 'Download offline voice model'}</Text>
      </Pressable>
    </>}
    <Text style={styles.detail}>Test with your helmet and earbuds while stationary. Wind and a muffled microphone can prevent recognition. If Riff misses you, repeat after the music returns.</Text>
  </View>;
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
});
