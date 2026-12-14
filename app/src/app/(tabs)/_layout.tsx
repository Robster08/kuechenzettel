import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { Alert, type ColorValue } from 'react-native';
import { IconButton, useTheme } from 'react-native-paper';

import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';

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
  const { signOut } = useAuth();

  // Vorläufig oben rechts; wandert später in die Einstellungen.
  function confirmSignOut() {
    Alert.alert(de.auth.signOutConfirmTitle, de.auth.signOutConfirmText, [
      { text: de.auth.cancel, style: 'cancel' },
      { text: de.auth.signOut, style: 'destructive', onPress: () => void signOut() },
    ]);
  }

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
          <IconButton icon="logout" accessibilityLabel={de.auth.signOut} onPress={confirmSignOut} />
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
    </Tabs>
  );
}
