import { describe, expect, it } from '@jest/globals';

import {
  cleanProfileText,
  countProfileAnswers,
  EMPTY_PROFILE,
  PROFILE_FIELD_COUNT,
  PROFILE_TEXT_MAX,
} from '../profile';

describe('cleanProfileText', () => {
  it('fasst Leerraum zusammen und entfernt ihn am Rand', () => {
    expect(cleanProfileText('  Laktose,\n  Nüsse  ')).toBe('Laktose, Nüsse');
  });

  it('macht aus leerem Text null', () => {
    expect(cleanProfileText('')).toBeNull();
    expect(cleanProfileText('   \n ')).toBeNull();
  });

  it('kürzt auf die Höchstlänge', () => {
    const cleaned = cleanProfileText('a'.repeat(PROFILE_TEXT_MAX + 50));
    expect(cleaned).toHaveLength(PROFILE_TEXT_MAX);
  });
});

describe('countProfileAnswers', () => {
  it('zählt ausgefüllte Angaben, auch „nein“ bei Resten', () => {
    expect(countProfileAnswers(EMPTY_PROFILE)).toBe(0);
    expect(
      countProfileAnswers({
        ...EMPTY_PROFILE,
        diet: 'vegetarian',
        dislikes: 'Rosenkohl',
        leftoversWanted: false,
      }),
    ).toBe(3);
  });

  it('kennt alle sieben Angaben', () => {
    expect(PROFILE_FIELD_COUNT).toBe(7);
  });
});
