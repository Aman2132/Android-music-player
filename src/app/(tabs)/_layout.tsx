import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Tabs } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MiniPlayer } from '@/components/MiniPlayer';
import { Colors, TAB_BAR_HEIGHT } from '@/theme/tokens';

type TabRouteName = 'index' | 'search' | 'liked' | 'library';

const TAB_META: Record<
  TabRouteName,
  {
    label: string;
    activeIcon: keyof typeof Ionicons.glyphMap;
    inactiveIcon: keyof typeof Ionicons.glyphMap;
  }
> = {
  index: { label: 'Home', activeIcon: 'home', inactiveIcon: 'home-outline' },
  search: { label: 'Search', activeIcon: 'search', inactiveIcon: 'search-outline' },
  liked: { label: 'Liked', activeIcon: 'heart', inactiveIcon: 'heart-outline' },
  library: {
    label: 'Your Library',
    activeIcon: 'library',
    inactiveIcon: 'library-outline',
  },
};

type TabsRenderBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

function CustomTabBarWithMiniPlayer({
  state,
  emitter,
  navigateToTab,
}: TabsRenderBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.dockWrapper}>
      <LinearGradient
        colors={['rgba(10,10,13,0)', 'rgba(10,10,13,0.92)', '#0A0A0D']}
        style={styles.fadeBackdrop}
        pointerEvents="none"
      />
      <MiniPlayer />
      <View
        style={[
          styles.tabBarFrame,
          { paddingBottom: Math.max(insets.bottom, 6) },
        ]}
      >
        {state.routes.map((route, idx) => {
          const meta = TAB_META[route.name as TabRouteName];
          if (!meta) return null;
          const focused = state.index === idx;
          const color = focused ? Colors.textPrimary : Colors.textMuted;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              style={styles.tabItem}
              accessibilityRole="button"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={meta.label}
            >
              <Ionicons
                name={focused ? meta.activeIcon : meta.inactiveIcon}
                size={22}
                color={color}
              />
              <Text style={[styles.tabLabel, { color }]}>{meta.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <CustomTabBarWithMiniPlayer {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="search" options={{ title: 'Search' }} />
      <Tabs.Screen name="liked" options={{ title: 'Liked Songs' }} />
      <Tabs.Screen name="library" options={{ title: 'Your Library' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dockWrapper: {
    position: 'relative',
    backgroundColor: Colors.bg,
  },
  fadeBackdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -28,
    height: 28,
  },
  tabBarFrame: {
    flexDirection: 'row',
    backgroundColor: 'rgba(10, 10, 13, 0.98)',
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    minHeight: TAB_BAR_HEIGHT,
    paddingTop: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
});
