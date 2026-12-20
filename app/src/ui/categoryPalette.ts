/**
 * Kachelfarben je Ladenbereich („Bunt nach Bereich“): Die Farbe hängt an der Position der
 * Kategorie in der Ladenreihenfolge, damit sie stabil bleibt, auch wenn ein Bereich gerade
 * leer ist. Ab der neunten Kategorie wiederholen sich die Farben.
 * `bg` = Kachel, `fg` = Bereichsüberschrift und Menge (lesbar auf `bg` und auf dem Hintergrund).
 */
export type CategoryTint = { bg: string; fg: string };

// Gedämpfte Töne, auf den Graphit-/Salbei-Grund abgestimmt (docs/redesign.md, E2).
const PALETTE: { light: CategoryTint; dark: CategoryTint }[] = [
  { light: { bg: '#DCEBDF', fg: '#2E5E40' }, dark: { bg: '#233128', fg: '#A8D8B9' } }, // Salbei
  { light: { bg: '#DCE6EF', fg: '#2C4F6E' }, dark: { bg: '#1F2A33', fg: '#A9C6E0' } }, // Stahlblau
  { light: { bg: '#F2E8D5', fg: '#6E4E14' }, dark: { bg: '#332C1E', fg: '#E3C68C' } }, // Sand
  { light: { bg: '#F3E0E3', fg: '#7A3346' }, dark: { bg: '#35252A', fg: '#E8B4C2' } }, // Rosé
  { light: { bg: '#D7EAE6', fg: '#1F5A52' }, dark: { bg: '#1C2F2C', fg: '#9ED3C9' } }, // Petrol
  { light: { bg: '#E5E1EF', fg: '#4A3E70' }, dark: { bg: '#2A2635', fg: '#C9BEE6' } }, // Lavendel
  { light: { bg: '#F5E0D6', fg: '#8A3F1F' }, dark: { bg: '#382720', fg: '#F0B095' } }, // Terrakotta
  { light: { bg: '#E8EAD5', fg: '#4E5520' }, dark: { bg: '#2D2F20', fg: '#D2D79E' } }, // Oliv
];

/** Farbe für die Kategorie an Position `index` (0 = erster Bereich im Laden); `null` = ohne Bereich. */
/** Alle Töne (für den Kontrasttest). */
export function categoryTints(dark: boolean): CategoryTint[] {
  return PALETTE.map((p) => (dark ? p.dark : p.light));
}

export function categoryTint(index: number | null, dark: boolean): CategoryTint | null {
  if (index === null || index < 0) return null;
  const entry = PALETTE[index % PALETTE.length];
  return dark ? entry.dark : entry.light;
}
