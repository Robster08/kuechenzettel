import { MD3DarkTheme, MD3LightTheme, type MD3Theme } from 'react-native-paper';

/**
 * Farbschema „Bunt nach Bereich“: neutrales Grau als Grundton, Orange als Akzent; Farbe kommt
 * über die Ladenbereiche (`categoryPalette.ts`) in die Liste. Nur die Farben weichen von
 * Material 3 ab, Schrift und Formen bleiben Standard.
 */
export const lightTheme: MD3Theme = {
  ...MD3LightTheme,
  colors: {
    ...MD3LightTheme.colors,
    primary: '#2B2B2B',
    onPrimary: '#FFFFFF',
    primaryContainer: '#E4E4E4',
    onPrimaryContainer: '#1F1F1F',
    secondary: '#5E5E5E',
    onSecondary: '#FFFFFF',
    secondaryContainer: '#E8E8E8',
    onSecondaryContainer: '#1F1F1F',
    tertiary: '#C4461E',
    onTertiary: '#FFFFFF',
    tertiaryContainer: '#FFDBCF',
    onTertiaryContainer: '#3A0B00',
    background: '#FAFAFA',
    onBackground: '#1F1F1F',
    surface: '#FAFAFA',
    onSurface: '#1F1F1F',
    surfaceVariant: '#EEEEEE',
    onSurfaceVariant: '#555555',
    outline: '#8A8A8A',
    outlineVariant: '#D6D6D6',
    inverseSurface: '#2F2F2F',
    inverseOnSurface: '#F2F2F2',
    // Aktion im Hinweis unten („Rückgängig“) in Orange.
    inversePrimary: '#FFB59A',
    elevation: {
      level0: 'transparent',
      level1: '#F3F3F3',
      level2: '#EEEEEE',
      level3: '#E9E9E9',
      level4: '#E7E7E7',
      level5: '#E3E3E3',
    },
  },
};

export const darkTheme: MD3Theme = {
  ...MD3DarkTheme,
  colors: {
    ...MD3DarkTheme.colors,
    primary: '#EDEDED',
    onPrimary: '#1A1A1A',
    primaryContainer: '#3A3A3A',
    onPrimaryContainer: '#EDEDED',
    secondary: '#BDBDBD',
    onSecondary: '#1A1A1A',
    secondaryContainer: '#333333',
    onSecondaryContainer: '#E6E6E6',
    tertiary: '#FF8A65',
    onTertiary: '#4A1300',
    tertiaryContainer: '#6B2A12',
    onTertiaryContainer: '#FFDBCF',
    background: '#121212',
    onBackground: '#EDEDED',
    surface: '#121212',
    onSurface: '#EDEDED',
    surfaceVariant: '#2A2A2A',
    onSurfaceVariant: '#B5B5B5',
    outline: '#8A8A8A',
    outlineVariant: '#3D3D3D',
    inverseSurface: '#E6E6E6',
    inverseOnSurface: '#2A2A2A',
    inversePrimary: '#C4461E',
    elevation: {
      level0: 'transparent',
      level1: '#1B1B1B',
      level2: '#212121',
      level3: '#262626',
      level4: '#282828',
      level5: '#2C2C2C',
    },
  },
};
