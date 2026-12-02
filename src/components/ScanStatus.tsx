import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { useLibrary } from '@/context/LibraryContext';
import { Colors } from '@/theme/tokens';

export function ScanStatus() {
  const { isScanning, isImporting, scanProgress, scanMessage, cancelScan } = useLibrary();
  return (
    <View style={styles.card}>
      {(isScanning || isImporting) && (
        <View style={styles.row}>
          <ActivityIndicator color={Colors.accent} />
          <Text accessibilityLiveRegion="polite" style={styles.title}>
            {isImporting ? 'Importing audio…' : scanProgress?.phase === 'reading'
              ? `Reading audio · ${scanProgress.processed} checked · ${scanProgress.found} found`
              : 'Checking audio access…'}
          </Text>
        </View>
      )}
      {isScanning && Boolean(scanProgress?.filename) && <Text style={styles.detail} numberOfLines={1}>{scanProgress?.filename}</Text>}
      {scanMessage && <Text accessibilityLiveRegion="polite" style={styles.detail}>{scanMessage}</Text>}
      <View style={styles.row}>
        {isScanning && <Pressable accessibilityRole="button" onPress={cancelScan} style={styles.button}><Text style={styles.link}>Cancel scan</Text></Pressable>}
        <Pressable accessibilityRole="button" onPress={() => router.push('/library-settings')} style={styles.button}>
          <Text style={styles.link}>Folders & library settings</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 20, marginVertical: 10, padding: 14, borderRadius: 14, backgroundColor: Colors.surfaceElevated, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  title: { color: Colors.textPrimary, flex: 1, fontSize: 13, fontWeight: '600' },
  detail: { color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  button: { minHeight: 44, justifyContent: 'center' },
  link: { color: Colors.accent, fontSize: 13, fontWeight: '600' },
});
