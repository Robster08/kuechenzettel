import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { IconButton, Text, useTheme, type MD3Theme } from 'react-native-paper';

import { de } from '@/lib/de';
import { SyncIndicator } from '@/ui/SyncIndicator';
import { TabHeaderTitle } from '@/ui/TabHeaderTitle';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Tab-Symbol; der aktive Tab bekommt eine Pille in `primaryContainer` (redesign.md, R1). */
function tabIcon(name: IconName, theme: MD3Theme) {
  function TabIcon({ focused }: { focused: boolean }) {
    return (
      <View
        style={[styles.pill, focused ? { backgroundColor: theme.colors.primaryContainer } : null]}
      >
        <MaterialCommunityIcons
          name={name}
          size={24}
          color={focused ? theme.colors.onPrimaryContainer : theme.colors.onSurfaceVariant}
        />
      </View>
    );
  }
  return TabIcon;
}

function tabLabel(title: string, theme: MD3Theme) {
  function TabLabel({ focused }: { focused: boolean }) {
    return (
      <Text
        variant="labelMedium"
        style={{
          marginTop: 4,
          color: focused ? theme.colors.onSurface : theme.colors.onSurfaceVariant,
          fontWeight: focused ? '700' : '400',
        }}
      >
        {title}
      </Text>
    );
  }
  return TabLabel;
}

/** Untere Tab-Leiste. Die App startet auf der Einkaufsliste (index). */
export default function TabsLayout() {
  const theme = useTheme();

  function options(title: string, icon: IconName) {
    return {
      title,
      headerTitle: () => <TabHeaderTitle title={title} />,
      tabBarIcon: tabIcon(icon, theme),
      tabBarLabel: tabLabel(title, theme),
    };
  }

  return (
    <Tabs
      screenOptions={{
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.outlineVariant,
          height: 84,
          paddingTop: 8,
        },
        headerStyle: { backgroundColor: theme.colors.surface },
        headerTintColor: theme.colors.onSurface,
        headerTitleAlign: 'left',
        headerShadowVisible: false,
        headerRight: () => (
          <View style={styles.headerRight}>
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
      <Tabs.Screen name="index" options={options(de.tabs.shoppingList, 'cart-outline')} />
      <Tabs.Screen name="pantry" options={options(de.tabs.pantry, 'fridge-outline')} />
      <Tabs.Screen name="recipes" options={options(de.tabs.recipes, 'book-open-variant')} />
      <Tabs.Screen name="plan" options={options(de.tabs.plan, 'calendar-week')} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  pill: {
    width: 64,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
});
