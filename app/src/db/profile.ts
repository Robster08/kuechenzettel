/**
 * Haushaltsprofil auf der lokalen Datenbank: Lesen (reaktiv) und Ändern (Transaktion + Outbox).
 * Eine Zeile je Haushalt mit `id = household_id`; sie entsteht bei der ersten Angabe.
 */
import { eq } from 'drizzle-orm';
import { useMemo } from 'react';

import { EMPTY_PROFILE, type ProfileFields } from '@/domain/profile';

import { db } from './client';
import { useLiveRows } from './live';
import { insertWithOutbox, updateWithOutbox } from './outbox';
import { householdProfile } from './schema';
import type { Actor } from './shopping';

/** Profil des Haushalts; ohne Zeile das leere Profil. */
export function useHouseholdProfile(householdId: string): ProfileFields {
  const rows = useLiveRows(
    db
      .select({
        diet: householdProfile.diet,
        intolerances: householdProfile.intolerances,
        dislikes: householdProfile.dislikes,
        favorites: householdProfile.favorites,
        cookingTimeWeekdayMin: householdProfile.cookingTimeWeekdayMin,
        cookingTimeWeekendMin: householdProfile.cookingTimeWeekendMin,
        leftoversWanted: householdProfile.leftoversWanted,
      })
      .from(householdProfile)
      .where(eq(householdProfile.id, householdId)),
    [householdProfile],
    householdId,
  );
  const row = rows[0];
  return useMemo(() => row ?? EMPTY_PROFILE, [row]);
}

/**
 * Ändert einzelne Angaben. Gibt es noch keine Zeile, wird sie angelegt – der Patch trägt dann nur
 * die geänderten Angaben, damit ein gleichzeitiges Anlegen auf dem anderen Gerät nichts überschreibt.
 */
export function updateHouseholdProfile(actor: Actor, changes: Partial<ProfileFields>): void {
  const id = actor.householdId;
  db.transaction((tx) => {
    const now = new Date().toISOString();
    const exists = tx
      .select({ id: householdProfile.id })
      .from(householdProfile)
      .where(eq(householdProfile.id, id))
      .get();
    if (exists) {
      updateWithOutbox(tx, householdProfile, id, changes, now);
    } else {
      insertWithOutbox(
        tx,
        householdProfile,
        [
          {
            id,
            householdId: actor.householdId,
            ...changes,
            createdAt: now,
            updatedAt: now,
            updatedBy: actor.userId,
          },
        ],
        now,
      );
    }
  });
}
