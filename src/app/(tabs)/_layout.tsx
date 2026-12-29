import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { BottomTabBar } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';

import { NamePrompt } from '@/components/name-prompt';
import { PendingInvite } from '@/components/shelves/pending-invite';
import { MiniPlayer } from '@/components/player/mini-player';
import { useAutoOrganize } from '@/hooks/use-ai';
import { useTheme } from '@/hooks/use-theme';

type Name = keyof typeof Ionicons.glyphMap;
const icon = (name: Name) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} size={size} color={color} />;
  };

export default function TabsLayout() {
  const theme = useTheme();
  useAutoOrganize();
  return (
    <>
      <Tabs
        tabBar={(props) => (
          <>
            <MiniPlayer />
            <BottomTabBar {...props} />
          </>
        )}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.accent,
          tabBarInactiveTintColor: theme.textSecondary,
          tabBarStyle: { backgroundColor: theme.background, borderTopColor: theme.border },
        }}>
        <Tabs.Screen name="index" options={{ title: 'Library', tabBarIcon: icon('library-outline') }} />
        <Tabs.Screen name="compass" options={{ title: 'Compass', tabBarIcon: icon('compass-outline') }} />
        <Tabs.Screen name="shelves" options={{ title: 'Shelves', tabBarIcon: icon('albums-outline') }} />
        <Tabs.Screen name="vault" options={{ title: 'Vault', tabBarIcon: icon('bookmarks-outline') }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('settings-outline') }} />
      </Tabs>
      <NamePrompt />
      <PendingInvite />
    </>
  );
}
