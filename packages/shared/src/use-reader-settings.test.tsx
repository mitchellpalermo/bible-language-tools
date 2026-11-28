import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createReaderSettings } from './reader-settings';
import { useOneTimeNotice, useReaderSettings } from './use-reader-settings';

const store = createReaderSettings('test-reader-settings', { glosses: false });

beforeEach(() => localStorage.clear());

describe('useReaderSettings', () => {
  it('reads stored settings on a mount after hydration', () => {
    store.save({ ...store.defaults, popupGloss: false });
    const { result } = renderHook(() => useReaderSettings(store));
    expect(result.current.settings.popupGloss).toBe(false);
    expect(result.current.loaded).toBe(true);
  });

  it('saves each flip with a stamp, and reports it once', () => {
    const onToggle = vi.fn();
    const { result } = renderHook(() => useReaderSettings(store, onToggle));
    act(() => result.current.toggle('glosses'));
    expect(result.current.settings.glosses).toBe(true);
    expect(store.load()).toMatchObject({ glosses: true, updatedAt: expect.any(String) });
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith('glosses', true);

    act(() => result.current.toggle('glosses'));
    expect(onToggle).toHaveBeenLastCalledWith('glosses', false);
    expect(store.load().glosses).toBe(false);
  });
});

describe('useOneTimeNotice', () => {
  const RETURNING_KEY = 'test-last-visit';
  function useNotice() {
    const { settings, markNotice } = useReaderSettings(store);
    const notice = useOneTimeNotice({
      store,
      id: 'moved',
      isReturning: () => localStorage.getItem(RETURNING_KEY) !== null,
      markNotice,
    });
    return { settings, ...notice };
  }

  it('shows a returning reader the notice until it is dismissed, then never again', () => {
    localStorage.setItem(RETURNING_KEY, 'JHN.1');
    const first = renderHook(useNotice);
    expect(first.result.current.visible).toBe(true);
    act(() => first.result.current.dismiss());
    expect(first.result.current.visible).toBe(false);
    expect(store.load().notices?.moved).toEqual(expect.any(String));
    first.unmount();
    expect(renderHook(useNotice).result.current.visible).toBe(false);
  });

  it('stops after three visits by itself, and marks it seen', () => {
    localStorage.setItem(RETURNING_KEY, 'JHN.1');
    const visits = [1, 2, 3, 4].map(() => {
      const visit = renderHook(useNotice);
      const shown = visit.result.current.visible;
      visit.unmount();
      return shown;
    });
    expect(visits).toEqual([true, true, true, false]);
    expect(store.load().notices?.moved).toEqual(expect.any(String));
  });

  it('never shows a first-time reader, even once they have visited', () => {
    expect(renderHook(useNotice).result.current.visible).toBe(false);
    localStorage.setItem(RETURNING_KEY, 'JHN.1');
    expect(renderHook(useNotice).result.current.visible).toBe(false);
  });

  it('stays hidden where another device already saw it', () => {
    localStorage.setItem(RETURNING_KEY, 'JHN.1');
    store.save(store.markNotice(store.defaults, 'moved'));
    expect(renderHook(useNotice).result.current.visible).toBe(false);
  });
});
