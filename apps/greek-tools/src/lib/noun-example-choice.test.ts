import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadNounExampleChoice,
  NO_CHOICE,
  NOUN_EXAMPLE_KEY,
  normalizeNounExampleChoice,
  saveNounExampleChoice,
  useNounExampleChoice,
  withNounExample,
} from './noun-example-choice';

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('reading a stored choice', () => {
  it('is no choice when nothing is stored', () => {
    expect(loadNounExampleChoice()).toEqual(NO_CHOICE);
  });

  it('round-trips through storage', () => {
    saveNounExampleChoice({ '1f-eta': 'γραφή' });
    expect(localStorage.getItem(NOUN_EXAMPLE_KEY)).toBe('{"1f-eta":"γραφή"}');
    expect(loadNounExampleChoice()).toEqual({ '1f-eta': 'γραφή' });
  });

  it('drops entries for unknown patterns, unknown words, and the pattern’s own word', () => {
    expect(
      normalizeNounExampleChoice({
        '1f-eta': 'ψυχή',
        '2m-os': 'λόγος',
        '3-mute': 'σάλπιγξ',
        'no-such': 'κύριος',
        '2n-on': 7,
      }),
    ).toEqual({ '1f-eta': 'ψυχή' });
  });

  it('reads anything that is not an object as no choice', () => {
    for (const raw of [null, 'γραφή', 3, ['1f-eta']]) {
      expect(normalizeNounExampleChoice(raw)).toEqual(NO_CHOICE);
    }
  });

  it('reads unparseable storage as no choice', () => {
    localStorage.setItem(NOUN_EXAMPLE_KEY, '{not json');
    expect(loadNounExampleChoice()).toEqual(NO_CHOICE);
  });

  it('swallows a storage that refuses writes', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => saveNounExampleChoice({ '1f-eta': 'γραφή' })).not.toThrow();
  });
});

describe('picking a word', () => {
  it('sets one pattern and leaves the others', () => {
    expect(withNounExample({ '2m-os': 'κύριος' }, '1f-eta', 'ἀρχή')).toEqual({
      '2m-os': 'κύριος',
      '1f-eta': 'ἀρχή',
    });
  });

  it('removes the entry when the pattern’s own word is picked', () => {
    expect(withNounExample({ '1f-eta': 'ἀρχή' }, '1f-eta', 'φωνή')).toEqual({});
  });

  it('saves through the hook, so the next visit reads it', () => {
    const { result } = renderHook(() => useNounExampleChoice());
    act(() => result.current[1]('3-s-stem', 'ἔθνος'));
    expect(result.current[0]).toEqual({ '3-s-stem': 'ἔθνος' });
    expect(loadNounExampleChoice()).toEqual({ '3-s-stem': 'ἔθνος' });
  });
});
