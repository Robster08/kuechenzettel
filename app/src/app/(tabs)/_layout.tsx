import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import { View, type ColorValue } from 'react-native';
import { IconButton, useTheme } from 'react-native-paper';

import { de } from '@/lib/de';
import { SyncIndicator } from '@/ui/SyncIndicator';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

function tabIcon(name: IconName) {
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <MaterialCommunityIcons name={name} color={color as string} size={size} />;
  }
  return TabIcon;
}

/** Untere Tab-Leiste. Die App startet auf der Einkaufsliste (index). */
export default function TabsLayout() {
  const theme = useTheme();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: theme.colors.primary,
        // Ohne eigene Farbe greift das Grau aus dem hellen Navigation-Theme – im Dunkelmodus unsichtbar.
        tabBarInactiveTintColor: theme.colors.onSurfaceVariant,
        tabBarStyle: { backgroundColor: theme.colors.surface },
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTintColor: theme.colors.onSurface,
        headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <SyncIndicator />
            <IconButton
              icon="cog-outline"
              accessibilityLabel={de.settings.open}
              onPress={() => router.push('/settings')}
            />
          </View>
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: de.tabs.shoppingList, tabBarIcon: tabIcon('cart-outline') }}
      />
      <Tabs.Screen
        name="pantry"
        options={{ title: de.tabs.pantry, tabBarIcon: tabIcon('fridge-outline') }}
      />
      <Tabs.Screen
        name="recipes"
        options={{ title: de.tabs.recipes, tabBarIcon: tabIcon('book-open-variant') }}
      />
      <Tabs.Screen
        name="plan"
        options={{ title: de.tabs.plan, tabBarIcon: tabIcon('calendar-week') }}
      />
    </Tabs>
  );
}
