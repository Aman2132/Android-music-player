import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScanStatus } from '@/components/ScanStatus';
import { RiffSettings } from '@/components/RiffSettings';
import { useLibrary } from '@/context/LibraryContext';
import { Colors } from '@/theme/tokens';
import type { LibrarySettings } from '@/types/music';

const toggles: { key: keyof Pick<LibrarySettings, 'showDemoMusic' | 'autoRefresh' | 'hideRecordings' | 'hideRingtones' | 'hideWhatsAppAudio'>; title: string; detail: string }[] = [
  { key: 'showDemoMusic', title: 'Show demo music', detail: 'Include the eight bundled samples and their curated mixes.' },
  { key: 'autoRefresh', title: 'Refresh library automatically', detail: 'Check for changed audio when the app opens, returns to the foreground, or storage changes.' },
  { key: 'hideRecordings', title: 'Hide voice recordings', detail: 'Use Android recording labels and common recording folder names.' },
  { key: 'hideRingtones', title: 'Hide ringtones and alerts', detail: 'Exclude audio marked as a ringtone, notification, or alarm, and their common folders.' },
  { key: 'hideWhatsAppAudio', title: 'Hide WhatsApp audio', detail: 'Exclude scanned audio inside WhatsApp folders.' },
];

export default function LibrarySettingsScreen() {
  const insets = useSafeAreaInsets();
  const { settings, updateSettings, folders, isHydrated, isScanning, scanDeviceMusic } = useLibrary();
  const toggleFolder = (key: 'includedFolders' | 'excludedFolders', path: string) => {
    updateSettings({ [key]: settings[key].includes(path) ? settings[key].filter((value) => value !== path) : [...settings[key], path] });
  };
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.heading}>
        <Pressable onPress={() => router.back()} accessibilityLabel="Back" style={styles.back}><Ionicons name="chevron-back" size={25} color={Colors.textPrimary} /></Pressable>
        <Text style={styles.title}>Library settings</Text>
      </View>
      <FlatList data={folders} keyExtractor={(folder) => folder.path} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={<>
          <RiffSettings />
          {toggles.map(({ key, title, detail }) => <View key={key} style={styles.setting}>
            <View style={styles.text}><Text style={styles.label}>{title}</Text><Text style={styles.detail}>{detail}</Text></View>
            <Switch disabled={!isHydrated} value={settings[key]} onValueChange={(value) => updateSettings({ [key]: value })} trackColor={{ true: Colors.accent }} accessibilityLabel={title} />
          </View>)}
          <ScanStatus />
          <View style={styles.section}>
            <Text style={styles.title}>Music folders</Text>
            <Text style={styles.detail}>Scan to discover folders. With no selection, all folders are included. Select folders to limit your library; exclusions also apply to subfolders. Imported files remain available.</Text>
            <View style={styles.actions}>
              <Pressable disabled={isScanning || !isHydrated} onPress={scanDeviceMusic} style={styles.button}><Text style={styles.link}>{isScanning ? 'Scanning…' : 'Scan folders'}</Text></Pressable>
              <Pressable onPress={() => updateSettings({ includedFolders: [], excludedFolders: [] })} style={styles.button}><Text style={styles.link}>Reset folder filters</Text></Pressable>
            </View>
            {folders.length === 0 && <Text style={styles.detail}>No folders discovered yet.</Text>}
          </View>
        </>}
        renderItem={({ item }) => <View style={styles.folder}>
          <Pressable onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: `folder:${encodeURIComponent(item.path)}` } })}>
            <Text style={styles.label}>{item.path}</Text><Text style={styles.detail}>{item.count} audio files · Tap to browse</Text>
          </Pressable>
          <View style={styles.actions}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: settings.includedFolders.includes(item.path) }} onPress={() => toggleFolder('includedFolders', item.path)} style={styles.button}>
              <Text style={styles.link}>{settings.includedFolders.includes(item.path) ? '✓ Selected folder' : 'Select folder'}</Text>
            </Pressable>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: settings.excludedFolders.includes(item.path) }} onPress={() => toggleFolder('excludedFolders', item.path)} style={styles.button}>
              <Text style={styles.link}>{settings.excludedFolders.includes(item.path) ? '✓ Excluded' : 'Exclude'}</Text>
            </Pressable>
          </View>
        </View>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  heading: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { color: Colors.textPrimary, fontSize: 21, fontWeight: '700' },
  setting: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, paddingVertical: 16, gap: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  text: { flex: 1, gap: 5 },
  label: { color: Colors.textPrimary, fontSize: 15, fontWeight: '600' },
  detail: { color: Colors.textSecondary, fontSize: 13, lineHeight: 19 },
  section: { padding: 20, gap: 12 },
  folder: { marginHorizontal: 20, padding: 16, marginBottom: 10, borderRadius: 14, backgroundColor: Colors.surfaceElevated, gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  button: { minHeight: 44, justifyContent: 'center' },
  link: { color: Colors.accent, fontWeight: '600' },
});
