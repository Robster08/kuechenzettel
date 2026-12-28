import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';

import ReceiptScreen from '@/app/receipt';
import { boughtAround, knownReceiptNames, saveReceipt } from '@/db/receipts';
import type { Receipt } from '@/domain/receipt';
import { de } from '@/lib/de';
import { readReceipt } from '@/lib/receiptFile';

// Nur der Ablauf des Screens: Datenbank, PDF und KI sind ersetzt (eigene Tests in db/domain).
jest.mock('expo-router', () => ({ router: { dismissTo: jest.fn() } }));
jest.mock('@/db/receipts', () => ({
  boughtAround: jest.fn(),
  knownReceiptNames: jest.fn(),
  saveReceipt: jest.fn(),
}));
const mockCatalog = { catalog: [], loaded: true };
jest.mock('@/db/shopping', () => ({ useSearchableItemsLoaded: () => mockCatalog }));
jest.mock('@/lib/ai', () => ({
  matchReceiptWithAi: () => Promise.resolve({ guesses: new Map(), complete: true }),
}));
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ session: { user: { id: 'u1' } } }) }));
jest.mock('@/lib/household', () => ({ useHousehold: () => ({ household: { id: 'h1' } }) }));
jest.mock('@/lib/pendingShare', () => ({
  takePendingShare: () => ({ pdfUri: 'file:///bon.pdf' }),
}));
jest.mock('@/lib/receiptFile', () => ({ readReceipt: jest.fn() }));

const receipt = {
  purchasedAt: '2026-01-01T10:00:00.000Z',
  lines: [{ receiptName: 'REIS', quantity: '', priceCents: 199 }],
  totalCents: 199,
  complete: true,
} as unknown as Receipt;

const show = () =>
  render(
    <PaperProvider settings={{ icon: () => null }}>
      <ReceiptScreen />
    </PaperProvider>,
  );

describe('Kassenbon-Abgleich', () => {
  let warn: jest.SpiedFunction<typeof console.warn>;
  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.mocked(readReceipt).mockResolvedValue(receipt);
    jest.mocked(knownReceiptNames).mockReturnValue(new Map());
    jest.mocked(boughtAround).mockReturnValue([]);
    jest.mocked(saveReceipt).mockReset();
  });
  afterEach(() => warn.mockRestore());

  it('meldet einen unlesbaren Bon', async () => {
    jest.mocked(readReceipt).mockResolvedValue(null);
    await show();
    expect(await screen.findByText(de.receipt.failed)).toBeTruthy();
  });

  it('meldet einen unerwarteten Fehler, statt ewig zu laden', async () => {
    jest.mocked(knownReceiptNames).mockImplementation(() => {
      throw new Error('REIS 1,99');
    });
    await show();
    expect(await screen.findByText(de.receipt.error)).toBeTruthy();
    // Meldungen können Bon-Inhalte enthalten: nur die Fehlerart ins Log.
    expect(JSON.stringify(warn.mock.calls)).not.toContain('REIS');
  });

  it('behält die Prüfliste, wenn das Speichern scheitert, und lässt es erneut versuchen', async () => {
    jest.mocked(saveReceipt).mockImplementationOnce(() => {
      throw new Error('database is locked');
    });
    await show();
    await fireEvent.press((await screen.findAllByText(/reis/i))[0]!); // unbekannt: erst anhaken
    await fireEvent.press(screen.getByText(de.receipt.confirm(1)));
    expect(screen.getByText(de.receipt.saveFailed)).toBeTruthy();
    await fireEvent.press(screen.getByText(de.receipt.confirm(1)));
    expect(screen.getByText(de.receipt.saved(1))).toBeTruthy();
  });
});
