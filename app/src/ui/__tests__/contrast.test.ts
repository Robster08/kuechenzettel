import { describe, expect, it } from '@jest/globals';

import { categoryTints } from '../categoryPalette';
import { contrastRatio } from '../contrast';
import { STATUS_COLORS } from '../PantryStatusChip';
import { darkTheme, lightTheme } from '../theme';

const MIN = 4.5;

describe('contrastRatio', () => {
  it('rechnet wie WCAG', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});

describe.each([
  ['hell', lightTheme, false],
  ['dunkel', darkTheme, true],
] as const)('Kontraste %s', (_name, theme, dark) => {
  const c = theme.colors;
  const grounds = {
    background: c.background,
    surface: c.surface,
    level1: c.elevation.level1,
    level2: c.elevation.level2,
    level3: c.elevation.level3,
  };

  it.each([
    ['onPrimary/primary', c.onPrimary, c.primary],
    ['onPrimaryContainer/primaryContainer', c.onPrimaryContainer, c.primaryContainer],
    ['onSecondaryContainer/secondaryContainer', c.onSecondaryContainer, c.secondaryContainer],
    ['onTertiaryContainer/tertiaryContainer', c.onTertiaryContainer, c.tertiaryContainer],
    ['onErrorContainer/errorContainer', c.onErrorContainer, c.errorContainer],
    ['onSurfaceVariant/surfaceVariant', c.onSurfaceVariant, c.surfaceVariant],
    ['inverseOnSurface/inverseSurface', c.inverseOnSurface, c.inverseSurface],
    ['inversePrimary/inverseSurface', c.inversePrimary, c.inverseSurface],
  ])('%s', (_pair, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(MIN);
  });

  it('Texte auf allen Flächen', () => {
    for (const [ground, bg] of Object.entries(grounds)) {
      for (const [role, fg] of Object.entries({
        onSurface: c.onSurface,
        onSurfaceVariant: c.onSurfaceVariant,
        primary: c.primary,
        tertiary: c.tertiary,
        error: c.error,
      })) {
        expect([role, ground, contrastRatio(fg, bg) >= MIN]).toEqual([role, ground, true]);
      }
    }
  });

  it('Kategoriefarben: Text auf Kachel und Bereichstitel auf dem Grund', () => {
    for (const tint of categoryTints(dark)) {
      expect([tint.fg, contrastRatio(tint.fg, tint.bg) >= MIN]).toEqual([tint.fg, true]);
      expect([tint.fg, contrastRatio(tint.fg, c.background) >= MIN]).toEqual([tint.fg, true]);
    }
  });

  it('Statuschips', () => {
    for (const [status, s] of Object.entries(STATUS_COLORS[dark ? 'dark' : 'light'])) {
      expect([status, contrastRatio(s.fg, s.bg) >= MIN]).toEqual([status, true]);
    }
  });
});
