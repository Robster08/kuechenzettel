import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Chip, List, Switch, Text, TextInput, useTheme } from 'react-native-paper';

import { updateHouseholdProfile, useHouseholdProfile } from '@/db/profile';
import type { Actor } from '@/db/shopping';
import {
  cleanProfileText,
  COOKING_TIME_OPTIONS,
  DIETS,
  PROFILE_TEXT_MAX,
  type ProfileFields,
} from '@/domain/profile';
import { useAuth } from '@/lib/auth';
import { de } from '@/lib/de';
import { useHousehold } from '@/lib/household';
import { SettingsSection } from '@/ui/SettingsSection';

type TextField = 'intolerances' | 'dislikes' | 'favorites';
type TimeField = 'cookingTimeWeekdayMin' | 'cookingTimeWeekendMin';

/**
 * Haushaltsprofil (K1): Ernährung, Geschmack, Kochzeit, Reste – gemeinsam für den Haushalt und
 * synchronisiert. Auswahl speichert sofort, Freitext beim Verlassen des Felds bzw. der Seite.
 */
export default function ProfileScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { household } = useHousehold();
  const actor: Actor = { householdId: household?.id ?? '', userId: session?.user.id ?? '' };
  const profile = useHouseholdProfile(actor.householdId);

  /** Gewählt in der Markenfarbe statt mit Häkchen – so ändert sich die Breite nicht (R6). */
  function choiceChipProps(selected: boolean) {
    return {
      selected,
      showSelectedCheck: false,
      mode: selected ? ('flat' as const) : ('outlined' as const),
      style: selected ? { backgroundColor: theme.colors.primaryContainer } : undefined,
      textStyle: selected ? { color: theme.colors.onPrimaryContainer } : undefined,
      accessibilityState: { selected },
    };
  }

  function change(changes: Partial<ProfileFields>) {
    if (!actor.householdId) return;
    updateHouseholdProfile(actor, changes);
  }

  function timeChips(field: TimeField) {
    return (
      <View style={styles.chips}>
        {COOKING_TIME_OPTIONS.map((minutes) => {
          const selected = profile[field] === minutes;
          return (
            <Chip
              key={minutes}
              {...choiceChipProps(selected)}
              onPress={() => change({ [field]: selected ? null : minutes })}
            >
              {de.profile.cookingTime(minutes)}
            </Chip>
          );
        })}
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text variant="bodyMedium" style={[styles.intro, { color: theme.colors.onSurfaceVariant }]}>
        {de.profile.intro}
      </Text>

      <SettingsSection title={de.profile.dietSection}>
        <View style={[styles.chips, styles.block]}>
          {DIETS.map((diet) => {
            const selected = profile.diet === diet;
            return (
              <Chip
                key={diet}
                {...choiceChipProps(selected)}
                onPress={() => change({ diet: selected ? null : diet })}
              >
                {de.profile.diets[diet]}
              </Chip>
            );
          })}
        </View>
      </SettingsSection>

      <SettingsSection title={de.profile.tasteSection}>
        <View style={styles.block}>
          <ProfileTextInput
            actor={actor}
            field="intolerances"
            value={profile.intolerances}
            label={de.profile.intolerances}
            placeholder={de.profile.intolerancesPlaceholder}
          />
          <ProfileTextInput
            actor={actor}
            field="dislikes"
            value={profile.dislikes}
            label={de.profile.dislikes}
            placeholder={de.profile.dislikesPlaceholder}
          />
          <ProfileTextInput
            actor={actor}
            field="favorites"
            value={profile.favorites}
            label={de.profile.favorites}
            placeholder={de.profile.favoritesPlaceholder}
          />
        </View>
      </SettingsSection>

      <SettingsSection title={de.profile.timeSection}>
        <View style={styles.block}>
          <Text variant="labelLarge">{de.profile.weekday}</Text>
          {timeChips('cookingTimeWeekdayMin')}
          <Text variant="labelLarge">{de.profile.weekend}</Text>
          {timeChips('cookingTimeWeekendMin')}
        </View>
        <List.Item
          title={de.profile.leftovers}
          description={de.profile.leftoversHint}
          onPress={() => change({ leftoversWanted: !profile.leftoversWanted })}
          left={(props) => <List.Icon {...props} icon="silverware-fork-knife" />}
          right={() => (
            <Switch
              value={profile.leftoversWanted ?? false}
              onValueChange={(leftoversWanted) => change({ leftoversWanted })}
            />
          )}
        />
      </SettingsSection>
    </ScrollView>
  );
}

/**
 * Freitextfeld des Profils. Solange es nicht bearbeitet wird, zeigt es den gespeicherten Wert
 * (auch frisch vom anderen Gerät); gespeichert wird beim Verlassen des Felds oder der Seite.
 */
function ProfileTextInput({
  actor,
  field,
  value,
  label,
  placeholder,
}: {
  actor: Actor;
  field: TextField;
  value: string | null;
  label: string;
  placeholder: string;
}) {
  /** Text während der Bearbeitung; null = Feld wird gerade nicht bearbeitet. */
  const [draft, setDraft] = useState<string | null>(null);
  /** Dasselbe für das Speichern beim Verlassen der Seite (dort gibt es keinen Zustand mehr). */
  const editing = useRef<{ text: string; original: string | null } | null>(null);
  const { householdId, userId } = actor;

  function commit() {
    const current = editing.current;
    editing.current = null;
    setDraft(null);
    if (current) saveText({ householdId, userId }, field, current);
  }

  // Seite verlassen, während die Tastatur offen ist: trotzdem speichern.
  useEffect(
    () => () => {
      if (editing.current) saveText({ householdId, userId }, field, editing.current);
    },
    [householdId, userId, field],
  );

  return (
    <TextInput
      mode="outlined"
      label={label}
      placeholder={placeholder}
      value={draft ?? value ?? ''}
      maxLength={PROFILE_TEXT_MAX}
      onFocus={() => {
        editing.current = { text: value ?? '', original: value };
        setDraft(value ?? '');
      }}
      onChangeText={(text) => {
        if (editing.current) editing.current.text = text;
        setDraft(text);
      }}
      onBlur={commit}
      onSubmitEditing={commit}
      returnKeyType="done"
    />
  );
}

function saveText(
  actor: Actor,
  field: TextField,
  edit: { text: string; original: string | null },
): void {
  const cleaned = cleanProfileText(edit.text);
  if (cleaned === edit.original || !actor.householdId) return;
  updateHouseholdProfile(actor, { [field]: cleaned });
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  intro: { paddingTop: 16 },
  block: { paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
