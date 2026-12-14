/**
 * Haushaltsmitglieder: Farbe je Person für den Farbpunkt „wer hat’s hinzugefügt“ (B9).
 * Reine Funktionen, ohne Datenbank.
 */

export type MemberInfo = { userId: string; color: string | null; createdAt: string };

/**
 * Ordnet jeder Person eine Farbe zu. Eine selbst gewählte Farbe (`household_member.color`) gilt;
 * sonst die Farbe aus der Palette in Beitrittsreihenfolge. So zeigen beide Handys für dieselbe
 * Person dieselbe Farbe.
 */
export function memberColors(
  members: MemberInfo[],
  palette: readonly string[],
): Record<string, string> {
  const ordered = [...members].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.userId.localeCompare(b.userId),
  );
  const colors: Record<string, string> = {};
  ordered.forEach((m, index) => {
    colors[m.userId] = m.color ?? palette[index % palette.length];
  });
  return colors;
}
