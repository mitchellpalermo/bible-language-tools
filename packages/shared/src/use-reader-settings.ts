/**
 * The reader settings (#290) as React state, through `useStoredState`.
 *
 * The first render is the defaults on the server and during hydration, and the
 * stored settings before first paint, so a reader that shows the gloss line
 * from storage cannot hydrate a mismatch. Every flip is saved by the setter
 * itself, never by an effect that would write the defaults over storage on
 * mount.
 */

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  noticeVisit,
  type PopupSettings,
  parseNoticeVisits,
  type ReaderSettingsStore,
  type ReaderSwitches,
} from './reader-settings';
import { useStoredState } from './use-stored-state';

export function useReaderSettings<T extends ReaderSwitches<T>>(
  store: ReaderSettingsStore<T>,
  /** Called once per flip, with the switch and its new state: the app's analytics. */
  onToggle?: (key: keyof T | keyof PopupSettings, on: boolean) => void,
) {
  const [settings, setSettings, loaded] = useStoredState(store.load, store.defaults, store.save);
  const current = useRef(settings);
  current.current = settings;
  const report = useRef(onToggle);
  report.current = onToggle;

  const toggle = useCallback(
    (key: keyof T | keyof PopupSettings) => {
      // Reported outside the updater, which Strict Mode runs twice.
      report.current?.(key, !current.current[key as keyof typeof settings]);
      setSettings((s) => store.toggle(s, key));
    },
    [store, setSettings],
  );

  const markNotice = useCallback(
    (id: string) => setSettings((s) => store.markNotice(s, id)),
    [store, setSettings],
  );

  return { settings, toggle, markNotice, loaded };
}

/**
 * A one-time notice: whether to show it on this visit, and how to dismiss it.
 *
 * Decided once per mount, in a layout effect, so it reads storage before the
 * page's own effects record this visit (the reader saves the passage it opened
 * in a passive effect, and `isReturning` usually asks whether one was saved).
 * Hidden on the first render, so it cannot break hydration.
 */
export function useOneTimeNotice<T extends ReaderSwitches<T>>({
  store,
  id,
  isReturning,
  markNotice,
}: {
  store: ReaderSettingsStore<T>;
  id: string;
  /** Read once, on the first visit after the notice shipped. */
  isReturning: () => boolean;
  markNotice: (id: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  const decided = useRef(false);
  const io = useRef({ isReturning, markNotice });
  io.current = { isReturning, markNotice };
  const visitsKey = `${store.storageKey}-notice-${id}`;

  useLayoutEffect(() => {
    if (decided.current) return;
    decided.current = true;
    if (store.load().notices?.[id]) return;
    let prev = null;
    try {
      prev = parseNoticeVisits(localStorage.getItem(visitsKey));
    } catch {
      // Storage unavailable: decided as a first visit, and not remembered.
    }
    const { record, show, markSeen } = noticeVisit(prev, prev ? false : io.current.isReturning());
    try {
      localStorage.setItem(visitsKey, JSON.stringify(record));
    } catch {
      // See above.
    }
    if (show) setVisible(true);
    if (markSeen) io.current.markNotice(id);
  }, [store, id, visitsKey]);

  const dismiss = useCallback(() => {
    setVisible(false);
    io.current.markNotice(id);
  }, [id]);

  return { visible, dismiss };
}
