/**
 * Normalisiert einen Artikelnamen für Eindeutigkeit und Suche
 * (entspricht `item.name_normalized` in der Datenbank, siehe docs/datenmodell.md).
 *
 * Kleinschreibung, Umlaute und ß vereinheitlicht, Mehrfach-Leerzeichen zusammengefasst.
 * Singular/Plural wird bewusst NICHT angeglichen.
 */
export function normalizeItemName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/\s+/g, ' ');
}

/** Zeigt einen Artikelnamen sauber an: getrimmt, erster Buchstabe groß. */
export function displayItemName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}
