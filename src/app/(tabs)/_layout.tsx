import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';

import { NamePrompt } from '@/components/name-prompt';
import { Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Name = keyof typeof Ionicons.glyphMap;
const icon = (name: Name) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} size={size} color={color} />;
  };

export default function TabsLayout() {
  const theme = useTheme();
  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.text,
          tabBarInactiveTintColor: theme.textSecondary,
          tabBarLabelStyle: { fontFamily: Type.sansMedium },
          tabBarStyle: { backgroundColor: theme.background, borderTopColor: theme.border },
        }}>
        <Tabs.Screen name="index" options={{ title: 'Library', tabBarIcon: icon('library-outline') }} />
        <Tabs.Screen name="feeds" options={{ title: 'Feeds', tabBarIcon: icon('newspaper-outline') }} />
        <Tabs.Screen name="shelves" options={{ title: 'Shelves', tabBarIcon: icon('albums-outline') }} />
        <Tabs.Screen name="vault" options={{ title: 'Vault', tabBarIcon: icon('bookmarks-outline') }} />
        <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('ellipsis-horizontal-circle-outline') }} />
      </Tabs>
      <NamePrompt />
    </>
  );
}
