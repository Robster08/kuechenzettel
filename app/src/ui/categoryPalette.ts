/**
 * Kachelfarben je Ladenbereich („Bunt nach Bereich“): Die Farbe hängt an der Position der
 * Kategorie in der Ladenreihenfolge, damit sie stabil bleibt, auch wenn ein Bereich gerade
 * leer ist. Ab der neunten Kategorie wiederholen sich die Farben.
 * `bg` = Kachel, `fg` = Bereichsüberschrift und Menge (lesbar auf `bg` und auf dem Hintergrund).
 */
export type CategoryTint = { bg: string; fg: string };

const PALETTE: { light: CategoryTint; dark: CategoryTint }[] = [
  { light: { bg: '#DDEFD3', fg: '#2F5A1E' }, dark: { bg: '#24361C', fg: '#BFE3A8' } }, // Grün
  { light: { bg: '#D6E6F7', fg: '#1B4A7A' }, dark: { bg: '#1B2C40', fg: '#A9CCF2' } }, // Blau
  { light: { bg: '#F7E7C6', fg: '#7A4E0A' }, dark: { bg: '#3A2E14', fg: '#F2D08F' } }, // Gelb
  { light: { bg: '#F6D9E3', fg: '#7A2546' }, dark: { bg: '#3A1F2A', fg: '#F2B3C9' } }, // Rosa
  { light: { bg: '#D2EEEA', fg: '#12564F' }, dark: { bg: '#17332F', fg: '#9EDDD3' } }, // Türkis
  { light: { bg: '#E5DDF6', fg: '#47307A' }, dark: { bg: '#2A2340', fg: '#CDBDF2' } }, // Violett
  { light: { bg: '#FBDDCB', fg: '#7A3410' }, dark: { bg: '#3D2417', fg: '#F5BC98' } }, // Orange
  { light: { bg: '#E8ECCB', fg: '#4E5516' }, dark: { bg: '#2F3217', fg: '#D6DD9A' } }, // Oliv
];

/** Farbe für die Kategorie an Position `index` (0 = erster Bereich im Laden); `null` = ohne Bereich. */
export function categoryTint(index: number | null, dark: boolean): CategoryTint | null {
  if (index === null || index < 0) return null;
  const entry = PALETTE[index % PALETTE.length];
  return dark ? entry.dark : entry.light;
}
