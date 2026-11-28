import { useReaderSettings } from '@tools/shared/use-reader-settings';
import posthog from 'posthog-js';
import { readerSettings } from './reader-settings';

/**
 * hebrew.tools' reader settings as state, saved on each flip. The event is the
 * reader's old one, so the dashboards that count toggles keep counting; the
 * popup switches report under the same name with their own `pref`.
 */
export function useHebrewReaderSettings() {
  return useReaderSettings(readerSettings, (key, on) => {
    posthog.capture('hebrew_reader_pref_toggled', { pref: key, on });
  });
}
