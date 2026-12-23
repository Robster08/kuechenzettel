import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Stack } from 'expo-router';
import * as Updates from 'expo-updates';
import { Text } from 'react-native';

import { de } from '@/lib/de';

import { CrashScreen } from '../CrashScreen';

jest.mock('expo-updates', () => ({ reloadAsync: jest.fn() }));
const reloadAsync = jest.mocked(Updates.reloadAsync);

let broken = true;

function Screen() {
  if (broken) throw new Error('kaputt');
  return <Text>Einkaufsliste</Text>;
}

describe('Fehlerseite', () => {
  beforeEach(async () => {
    broken = true;
    reloadAsync.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => undefined); // React meldet den Absturz
    await renderRouter({
      _layout: { default: () => <Stack />, ErrorBoundary: CrashScreen },
      index: Screen,
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('erscheint statt eines leeren Bildschirms, wenn ein Screen abstürzt', () => {
    expect(screen.getByText(de.crash.title)).toBeTruthy();
    expect(screen.getByText('kaputt')).toBeTruthy();
  });

  it('startet die App neu', async () => {
    reloadAsync.mockResolvedValue(undefined);
    await fireEvent.press(screen.getByText(de.crash.reload));
    expect(reloadAsync).toHaveBeenCalledTimes(1);
  });

  it('zeichnet neu, wenn ein Neustart nicht geht', async () => {
    reloadAsync.mockRejectedValue(new Error('nicht in der Entwicklung'));
    broken = false;
    await fireEvent.press(screen.getByText(de.crash.reload));
    await waitFor(() => expect(screen.getByText('Einkaufsliste')).toBeTruthy());
  });
});
