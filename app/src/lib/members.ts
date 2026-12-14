/**
 * Mitglieder des Haushalts für den Farbpunkt (B9). Sie liegen nicht in der lokalen Datenbank:
 * Die App fragt sie beim Server ab und merkt sie sich – offline gilt der letzte Stand.
 */
import { useEffect, useMemo, useState } from 'react';

import { memberColors, type MemberInfo } from '@/domain/members';
import { MEMBER_PALETTE } from '@/ui/memberPalette';

import { supabase } from './supabase';

const cacheKey = (householdId: string) => `kuechenzettel.members.${householdId}`;

function readCache(householdId: string): MemberInfo[] {
  try {
    const raw = localStorage.getItem(cacheKey(householdId));
    return raw ? (JSON.parse(raw) as MemberInfo[]) : [];
  } catch {
    return [];
  }
}

async function fetchMembers(householdId: string): Promise<MemberInfo[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('household_member')
    .select('user_id, color, created_at')
    .eq('household_id', householdId)
    .is('deleted_at', null);
  if (error || !data) return null;
  return (data as { user_id: string; color: string | null; created_at: string }[]).map((m) => ({
    userId: m.user_id,
    color: m.color,
    createdAt: m.created_at,
  }));
}

/**
 * Farbe je Person (userId → Farbe). Fragt neu beim Server nach, wenn eine unbekannte Person
 * auftaucht (z. B. gerade beigetreten).
 */
export function useMemberColors(householdId: string, userIds: string[]): Record<string, string> {
  const [members, setMembers] = useState<MemberInfo[]>(() => readCache(householdId));
  const colors = useMemo(() => memberColors(members, MEMBER_PALETTE), [members]);
  const unknown = userIds.filter((id) => !(id in colors)).join(',');

  useEffect(() => {
    if (!householdId) return;
    let cancelled = false;
    void fetchMembers(householdId).then((fresh) => {
      if (cancelled || !fresh) return;
      localStorage.setItem(cacheKey(householdId), JSON.stringify(fresh));
      setMembers(fresh);
    });
    return () => {
      cancelled = true;
    };
  }, [householdId, unknown]);

  return colors;
}
