import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';

import PantryScreen from '@/app/(tabs)/pantry';
import { changePantryStatus, setAutoAddToList, undoPantryChange } from '@/db/pantry';
import { de } from '@/lib/de';

// Nur der Ablauf des Screens: Die Datenbank ist ersetzt (eigene Tests in db).
const mockEntry = {
  id: 'p1',
  itemId: 'filet',
  itemName: 'Rinderfilet',
  status: 'available',
  bestBefore: null as string | null,
  locationId: null,
  autoAddToList: true,
  onListId: null as string | null,
};
let mockEntries = [mockEntry];
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/db/pantry', () => ({
  usePantryItems: () => mockEntries,
  useStorageLocations: () => [],
  changePantryStatus: jest.fn(),
  setAutoAddToList: jest.fn(),
  undoPantryChange: jest.fn(),
}));
jest.mock('@/db/recipes', () => ({ useRecipes: () => [] }));
jest.mock('@/db/receipts', () => ({ useLastPurchase: () => null }));
jest.mock('@/db/shopping', () => ({ useSearchableItems: () => [] }));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } } }) }));
jest.mock('@/lib/household', () => ({ useHousehold: () => ({ household: { id: 'h1' } }) }));
jest.mock('@/lib/preferences', () => ({
  useExpiryDays: () => [3],
  usePantryGrouping: () => ['location', () => undefined],
}));
jest.mock('@/sync/SyncProvider', () => ({ useSync: () => ({ syncNow: jest.fn() }) }));
jest.mock('@/ui/PantryRow', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    PantryRow: ({ name, onSwipeEmpty }: { name: string; onSwipeEmpty: () => void }) => (
      <Text onPress={onSwipeEmpty}>{name}</Text>
    ),
  };
});

const actor = { householdId: 'h1', userId: 'u1' };
const show = () =>
  render(
    <PaperProvider settings={{ icon: () => null }}>
      <PantryScreen />
    </PaperProvider>,
  );
const change = (kind: 'add' | 'none') => ({
  pantryItemId: 'p1',
  itemId: 'filet',
  itemName: 'Rinderfilet',
  previousStatus: 'available' as const,
  shoppingItemId: 's1',
  list: kind === 'add' ? { kind, previous: null } : { kind },
});

describe('Vorrat: Nicht nachkaufen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEntries = [mockEntry];
  });

  it('bietet es an, sobald etwas auf die Liste kommt, und lässt es zurücknehmen', async () => {
    jest.mocked(changePantryStatus).mockReturnValue(change('add'));
    await show();
    await fireEvent.press(screen.getByText('Rinderfilet'));
    expect(screen.getByText(de.pantry.putOnList('Rinderfilet'))).toBeTruthy();

    await fireEvent.press(screen.getByText(de.pantry.dontRestock));
    expect(setAutoAddToList).toHaveBeenLastCalledWith(actor, 'filet', false);
    expect(screen.getByText(de.pantry.notRestocked('Rinderfilet'))).toBeTruthy();

    await fireEvent.press(screen.getByText(de.pantry.undo));
    expect(setAutoAddToList).toHaveBeenLastCalledWith(actor, 'filet', true);
  });

  it('bietet es auch an, wenn der Artikel schon bei „knapp“ auf die Liste kam', async () => {
    mockEntries = [{ ...mockEntry, status: 'low', onListId: 's1' }];
    jest.mocked(changePantryStatus).mockReturnValue(change('none'));
    await show();
    await fireEvent.press(screen.getByText('Rinderfilet'));
    expect(screen.getByText(de.pantry.dontRestock)).toBeTruthy();
  });

  it('meldet Aufgebrauchtes mit Rückgängig und zeigt es danach nur noch in der Suche', async () => {
    mockEntries = [{ ...mockEntry, autoAddToList: false }];
    jest.mocked(changePantryStatus).mockReturnValue(change('none'));
    const view = await show();
    await fireEvent.press(screen.getByText('Rinderfilet'));
    expect(screen.getByText(de.pantry.usedUp('Rinderfilet'))).toBeTruthy();
    expect(screen.queryByText(de.pantry.dontRestock)).toBeNull();
    await fireEvent.press(screen.getByText(de.pantry.undo));
    expect(undoPantryChange).toHaveBeenCalledTimes(1);
    await view.unmount();

    mockEntries = [{ ...mockEntry, autoAddToList: false, status: 'empty' }];
    await show();
    expect(screen.queryByText('Rinderfilet')).toBeNull();
    await fireEvent.press(screen.getByLabelText(de.pantry.search));
    await fireEvent.changeText(screen.getByPlaceholderText(de.pantry.searchPlaceholder), 'filet');
    expect(screen.getByText('Rinderfilet')).toBeTruthy();
  });
});

describe('Vorrat: Filtern über die Kennzahlen', () => {
  const names = () => ['Mehl', 'Reis', 'Sahne'].filter((n) => screen.queryAllByText(n).length > 0);
  const tap = (key: 'tracked' | 'expiring' | 'short') =>
    fireEvent.press(screen.getByText(de.pantry.counts[key]));

  beforeEach(() => {
    mockEntries = [
      { ...mockEntry, id: 'p1', itemName: 'Mehl' },
      { ...mockEntry, id: 'p2', itemName: 'Reis', status: 'low' },
      { ...mockEntry, id: 'p3', itemName: 'Sahne', bestBefore: '2020-01-01' },
    ];
  });

  it('zeigt nur die Artikel der angetippten Kachel und danach wieder alle', async () => {
    await show();
    expect(names()).toEqual(['Mehl', 'Reis', 'Sahne']);
    await tap('short');
    expect(names()).toEqual(['Reis']);
    expect(screen.queryByText(de.pantry.expiringTitle)).toBeNull();
    await tap('expiring');
    expect(names()).toEqual(['Sahne']);
    await tap('expiring'); // nochmal tippen hebt auf
    expect(names()).toEqual(['Mehl', 'Reis', 'Sahne']);
    await tap('short');
    await tap('tracked');
    expect(names()).toEqual(['Mehl', 'Reis', 'Sahne']);
  });

  it('sagt, wenn nichts dahintersteht, und behält die Kacheln', async () => {
    mockEntries = [{ ...mockEntry, itemName: 'Mehl' }];
    await show();
    await tap('short');
    expect(screen.getByText(de.pantry.noneOfCount.short)).toBeTruthy();
    await tap('tracked');
    expect(names()).toEqual(['Mehl']);
  });
});
