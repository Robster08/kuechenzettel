/** Sync-Engine auf einer echten SQLite-Datenbank gegen einen nachgebauten Server. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { db } from '@/db/client';
import { category, item, outbox, pantryItem, purchase, recipe, shoppingItem } from '@/db/schema';
import { addItemToList, addTextToList, checkOff, setShoppingNote } from '@/db/shopping';
import { perItemId } from '@/domain/ids';
import { FakeServer } from '@/testing/fakeServer';
import {
  HH,
  actor,
  clearDb,
  givenGroup,
  givenItem,
  listId,
  outboxEntries,
  rowOf,
  rowsOf,
  setUpDb,
  stockId,
} from '@/testing/localDb';

import { enqueueSync, resetCursors } from '../engine';
import { PULL_PAGE_SIZE, PUSH_BATCH_SIZE } from '../logic';

jest.mock('expo-sqlite', () => jest.requireActual('@/testing/expoSqlite'));
jest.mock('expo-crypto', () => jest.requireActual('node:crypto'));

let mockServer: FakeServer;
jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: [string, never]) => mockServer.client().rpc(...args),
    from: (table: string) => mockServer.client().from(table),
  },
}));

beforeAll(setUpDb);
beforeEach(() => {
  clearDb();
  mockServer = new FakeServer(HH);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

const SERVER_ITEM = '99999999-9999-4999-8999-999999999999';
/** Das andere Gerät hat einen Artikel angelegt und auf die Liste gesetzt. */
function otherDeviceAdds(name: string, note: string | null, id = SERVER_ITEM) {
  mockServer.write('item', {
    id,
    household_id: HH,
    name,
    name_normalized: name.toLowerCase(),
    track_in_pantry: true,
    auto_add_to_list: true,
  });
  mockServer.write('shopping_item', {
    id: perItemId('shopping_item', HH, id),
    household_id: HH,
    item_id: id,
    state: 'open',
    note,
    source: 'manual',
  });
}

/** Führt `action` einmal aus, kurz bevor die Engine diese Tabelle abholt (Tippen während des Syncs). */
function beforePullOf(name: string, action: () => void) {
  const original = mockServer.client.bind(mockServer);
  let done = false;
  mockServer.client = () => {
    const client = original();
    const from = (table: string) => {
      if (table === name && !done) {
        done = true;
        action();
      }
      return client.from(table);
    };
    return { ...client, from };
  };
}

describe('Senden', () => {
  it('bringt lokale Änderungen zum Server und leert die Outbox', async () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, '1 l');
    checkOff(actor, listId(milk));
    await enqueueSync(HH, 'push');
    expect(outboxEntries()).toEqual([]);
    expect(mockServer.table('shopping_item').get(listId(milk))).toMatchObject({
      state: 'done',
      note: '1 l',
    });
    expect(mockServer.table('purchase').size).toBe(1);
    expect(mockServer.pulls).toEqual([]);
  });

  it('teilt große Mengen in Pakete, Reihenfolge bleibt', async () => {
    const ids = Array.from({ length: PUSH_BATCH_SIZE + 5 }, (_, i) => givenItem(`Artikel ${i}`));
    await enqueueSync(HH, 'push');
    expect(mockServer.pushes.map((p) => p.length)).toEqual([PUSH_BATCH_SIZE, 5]);
    expect(mockServer.pushes.flat().map((p) => p.fields.id)).toEqual(ids);
  });

  it('behält ohne Netz alles und sendet es beim nächsten Mal', async () => {
    givenItem('Milch');
    mockServer.offline = true;
    await expect(enqueueSync(HH, 'full')).rejects.toThrow('Network request failed');
    expect(outboxEntries()).toMatchObject([{ error: null }]);
    mockServer.offline = false;
    await enqueueSync(HH, 'full'); // der Fehler davor blockiert die Warteschlange nicht
    expect(mockServer.table('item').size).toBe(1);
    expect(outboxEntries()).toEqual([]);
  });

  it('sendet gleichzeitig angestoßene Läufe nicht doppelt', async () => {
    givenItem('Milch');
    await Promise.all([enqueueSync(HH, 'push'), enqueueSync(HH, 'full'), enqueueSync(HH, 'push')]);
    expect(mockServer.pushes).toHaveLength(1);
  });

  it('merkt sich Abgelehntes mit Grund, sendet den Rest und hängt nicht fest', async () => {
    const bad = givenItem('Milch');
    const good = givenItem('Reis');
    mockServer.rejectWith = ({ fields }) =>
      fields.id === bad ? { code: '23514', message: 'ungültig' } : null;
    await enqueueSync(HH, 'push');
    expect(outboxEntries()).toMatchObject([{ rowId: bad, error: '23514: ungültig' }]);
    expect([...mockServer.table('item').keys()]).toEqual([good]);
    await enqueueSync(HH, 'push');
    expect(mockServer.pushes).toHaveLength(1);
  });
});

describe('Abholen', () => {
  it('übernimmt Zeilen mit allen Spaltentypen', async () => {
    otherDeviceAdds('Milch', '1 l');
    mockServer.write('recipe', { id: 'r1', household_id: HH, title: 'Lasagne', tags: ['pasta'] });
    await enqueueSync(HH, 'full');
    expect(rowOf(item, SERVER_ITEM)).toMatchObject({ name: 'Milch', trackInPantry: true });
    expect(rowOf(shoppingItem, listId(SERVER_ITEM))).toMatchObject({ state: 'open', note: '1 l' });
    expect(rowOf(recipe, 'r1')?.tags).toEqual(['pasta']);
    expect(outboxEntries()).toEqual([]); // Abgeholtes darf nicht zurückgesendet werden
  });

  it('fragt danach nur Neues ab, mit 5 s Überlappung', async () => {
    otherDeviceAdds('Milch', null);
    await enqueueSync(HH, 'full');
    mockServer.pulls = [];
    mockServer.write('item', { id: SERVER_ITEM, name: 'Vollmilch' });
    await enqueueSync(HH, 'full');
    const [pull] = mockServer.pulls.filter((p) => p.table === 'item');
    expect(pull.since).toBe('2026-12-10T11:59:56.000Z'); // letzter Stand 12:00:01.000123
    expect(rowOf(item, SERVER_ITEM)?.name).toBe('Vollmilch');
  });

  it('holt nach dem Vergessen der Cursor wieder alles', async () => {
    otherDeviceAdds('Milch', null);
    await enqueueSync(HH, 'full');
    resetCursors(HH);
    mockServer.pulls = [];
    await enqueueSync(HH, 'full');
    expect(mockServer.pulls.every((p) => p.since === null)).toBe(true);
  });

  it('blättert vollständig, auch wenn viele Zeilen denselben Zeitstempel haben', async () => {
    const same = '2026-12-10T12:00:00.000001+00:00';
    const total = PULL_PAGE_SIZE + 7;
    for (let i = 0; i < total; i++) {
      const id = `c-${String(i).padStart(5, '0')}`;
      mockServer.write('category', { id, household_id: HH, name: id, sort_order: i }, same);
    }
    await enqueueSync(HH, 'full');
    expect(rowsOf(category)).toHaveLength(total);
    expect(mockServer.pulls.filter((p) => p.table === 'category').map((p) => p.rows)).toEqual([
      PULL_PAGE_SIZE,
      7,
    ]);
  });

  it('übernimmt Löschungen des anderen Geräts', async () => {
    const shelf = givenGroup(category, 'Obst');
    await enqueueSync(HH, 'full');
    mockServer.write('category', { id: shelf, deleted_at: '2026-12-11T08:00:00Z' });
    await enqueueSync(HH, 'full');
    expect(rowOf(category, shelf)?.deletedAt).toBe('2026-12-11T08:00:00Z');
  });

  it('überschreibt eigene Änderungen nicht, die während des Abholens entstehen', async () => {
    otherDeviceAdds('Milch', '1 l');
    await enqueueSync(HH, 'full');
    mockServer.write('shopping_item', { id: listId(SERVER_ITEM), note: '2 l', state: 'done' });
    // Genau zwischen Senden und Abholen tippt die Person eine andere Menge ein.
    beforePullOf('shopping_item', () => setShoppingNote(listId(SERVER_ITEM), '5 l'));
    await enqueueSync(HH, 'full');
    expect(rowOf(shoppingItem, listId(SERVER_ITEM))).toMatchObject({ note: '5 l', state: 'done' });
    await enqueueSync(HH, 'push');
    expect(mockServer.table('shopping_item').get(listId(SERVER_ITEM))?.note).toBe('5 l');
  });
});

describe('Derselbe neue Artikel auf beiden Geräten', () => {
  it('führt Artikel, Listeneintrag und Kauf auf die ID des Servers zusammen', async () => {
    otherDeviceAdds('kokosmilch', '1 Dose');
    const { itemId } = addTextToList(actor, 'Kokosmilch')!;
    const { purchaseId } = checkOff(actor, listId(itemId))!;
    await enqueueSync(HH, 'full');

    expect(rowsOf(item).map((i) => i.id)).toEqual([SERVER_ITEM]);
    expect(rowsOf(shoppingItem)).toMatchObject([
      { id: listId(SERVER_ITEM), itemId: SERVER_ITEM, state: 'done', note: '1 Dose' },
    ]);
    expect(rowOf(purchase, purchaseId)?.itemId).toBe(SERVER_ITEM);
    expect(outboxEntries()).toEqual([]);
    expect(mockServer.table('purchase').get(purchaseId)?.item_id).toBe(SERVER_ITEM);
  });

  it('holt den beim Abholen übersprungenen Artikel danach vollständig nach', async () => {
    const coconut = {
      id: SERVER_ITEM,
      household_id: HH,
      name: 'kokosmilch',
      name_normalized: 'kokosmilch',
      track_in_pantry: false,
      auto_add_to_list: true,
    };
    mockServer.write('item', coconut, '2026-12-10T12:00:00.000001+00:00');
    // Eine viel neuere Zeile schiebt den Cursor weiter als die Überlappung von 5 s.
    const rice = { ...coconut, id: 'reis', name: 'Reis', name_normalized: 'reis' };
    mockServer.write('item', rice, '2026-12-10T13:00:00.000001+00:00');
    beforePullOf('item', () => addTextToList(actor, 'Kokosmilch'));
    await enqueueSync(HH, 'full'); // eigener Artikel gleichen Namens: Zeile vom Server passt nicht
    expect(rowOf(item, SERVER_ITEM)).toBeUndefined();
    await enqueueSync(HH, 'push');
    expect(rowOf(item, SERVER_ITEM)).toMatchObject({ name: 'kokosmilch', trackInPantry: false });
    expect(outboxEntries()).toEqual([]);
  });

  it('hängt nicht fest, wenn der Artikel während des Abholens entsteht', async () => {
    otherDeviceAdds('kokosmilch', '1 Dose');
    mockServer.write('pantry_item', {
      id: stockId(SERVER_ITEM),
      household_id: HH,
      item_id: SERVER_ITEM,
      status: 'low',
    });
    let purchaseId = '';
    beforePullOf('item', () => {
      const { itemId } = addTextToList(actor, 'Kokosmilch 2 Dosen')!;
      purchaseId = checkOff(actor, listId(itemId))!.purchaseId;
    });
    // Danach liegen Listen- und Vorratseintrag lokal doppelt vor: eigene und die des anderen Geräts.
    await enqueueSync(HH, 'full');
    expect(rowsOf(shoppingItem)).toHaveLength(2);
    expect(rowsOf(pantryItem)).toHaveLength(2);

    await enqueueSync(HH, 'full');
    expect(outboxEntries()).toEqual([]);
    expect(rowsOf(item).map((r) => r.id)).toEqual([SERVER_ITEM]);
    // Die eigenen Änderungen haben den Zusammenschluss überstanden, lokal wie auf dem Server.
    const listed = { id: listId(SERVER_ITEM), state: 'done', note: '1 Dose; 2 Dosen' };
    const stocked = { id: stockId(SERVER_ITEM), status: 'available' };
    expect(rowsOf(shoppingItem)).toMatchObject([{ ...listed, itemId: SERVER_ITEM }]);
    expect(rowsOf(pantryItem)).toMatchObject([{ ...stocked, itemId: SERVER_ITEM }]);
    expect([...mockServer.table('shopping_item').values()]).toMatchObject([listed]);
    expect([...mockServer.table('pantry_item').values()]).toMatchObject([stocked]);
    expect(rowOf(purchase, purchaseId)?.itemId).toBe(SERVER_ITEM);
  });
});

describe('Mengen gleichzeitig ergänzen', () => {
  /** „Milch“ kennen beide Geräte schon; das andere setzt sie mit `note` auf die Liste. */
  async function givenSharedMilk() {
    const milk = givenItem('Milch');
    await enqueueSync(HH, 'full');
    return milk;
  }
  const otherAdds = (milk: string, note: string | null) =>
    mockServer.write('shopping_item', {
      id: listId(milk),
      household_id: HH,
      item_id: milk,
      state: 'open',
      note,
      source: 'manual',
    });
  const notes = (milk: string) => [
    rowOf(shoppingItem, listId(milk))?.note,
    mockServer.table('shopping_item').get(listId(milk))?.note,
  ];

  it('behält beide, wenn beide den Artikel neu auf die Liste setzen', async () => {
    const milk = await givenSharedMilk();
    otherAdds(milk, '1 l');
    addItemToList(actor, milk, '2 l');
    await enqueueSync(HH, 'full');
    expect(notes(milk)).toEqual(['1 l; 2 l', '1 l; 2 l']);
  });

  it('behält beide, wenn beide einen offenen Eintrag ergänzen', async () => {
    const milk = await givenSharedMilk();
    addItemToList(actor, milk, '1 l');
    await enqueueSync(HH, 'full');
    otherAdds(milk, '1 l; 2 l');
    addItemToList(actor, milk, '3 l');
    await enqueueSync(HH, 'full');
    expect(notes(milk)).toEqual(['1 l; 2 l; 3 l', '1 l; 2 l; 3 l']);
  });

  it('löscht die Menge des anderen nicht durch Hinzufügen ohne Menge', async () => {
    const milk = await givenSharedMilk();
    otherAdds(milk, '1 l');
    addItemToList(actor, milk, null);
    await enqueueSync(HH, 'full');
    expect(notes(milk)).toEqual(['1 l', '1 l']);
  });

  it('nimmt nach dem Abhaken nur die neue Menge', async () => {
    const milk = await givenSharedMilk();
    addItemToList(actor, milk, '1 l');
    checkOff(actor, listId(milk));
    addItemToList(actor, milk, '2 l');
    await enqueueSync(HH, 'full');
    expect(notes(milk)).toEqual(['2 l', '2 l']);
  });

  it('überschreibt weiterhin, wenn jemand die Menge von Hand ändert', async () => {
    const milk = await givenSharedMilk();
    addItemToList(actor, milk, '1 l');
    setShoppingNote(listId(milk), '5 l');
    await enqueueSync(HH, 'full');
    expect(notes(milk)).toEqual(['5 l', '5 l']);
  });

  it('zeigt eine noch nicht gesendete Ergänzung auch nach dem Abholen', async () => {
    const milk = await givenSharedMilk();
    otherAdds(milk, '1 l');
    beforePullOf('shopping_item', () => addItemToList(actor, milk, '2 l'));
    await enqueueSync(HH, 'full');
    expect(outboxEntries()).toHaveLength(1);
    expect(rowOf(shoppingItem, listId(milk))?.note).toBe('1 l; 2 l');
  });
});

describe('Nichts geht verloren', () => {
  it('sendet nach einem vorübergehenden Serverfehler alles erneut', async () => {
    const milk = givenItem('Milch');
    addItemToList(actor, milk, '1 l');
    mockServer.transientError = { code: '40P01', message: 'deadlock detected' };
    await expect(enqueueSync(HH, 'push')).rejects.toMatchObject({ code: '40P01' });
    expect(outboxEntries()).toMatchObject([{ error: null }, { error: null }]);
    mockServer.transientError = null;
    await enqueueSync(HH, 'push');
    expect(mockServer.table('shopping_item').size).toBe(1);
    expect(outboxEntries()).toEqual([]);
  });

  it('hält Änderungen zurück, solange ein anderer Haushalt angemeldet ist', async () => {
    const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const milk = givenItem('Milch');
    addItemToList(actor, milk, null);
    checkOff(actor, listId(milk));
    const own = outboxEntries().length;
    expect(outboxEntries().every((e) => e.householdId === HH)).toBe(true);

    mockServer.household = other;
    const theirs = givenItem('Reis', { householdId: other });
    await enqueueSync(other, 'push');
    expect([...mockServer.table('item').keys()]).toEqual([theirs]);
    expect(outboxEntries()).toHaveLength(own);

    mockServer.household = HH;
    await enqueueSync(HH, 'push');
    expect([...mockServer.table('item').keys()]).toEqual([theirs, milk]);
    expect(outboxEntries()).toEqual([]);
  });

  it('sendet auch Einträge, die eine ältere App ohne Haushalt geschrieben hat', async () => {
    const milk = givenItem('Milch');
    db.update(outbox).set({ householdId: null }).run();
    await enqueueSync(HH, 'push');
    expect([...mockServer.table('item').keys()]).toEqual([milk]);
  });
});
