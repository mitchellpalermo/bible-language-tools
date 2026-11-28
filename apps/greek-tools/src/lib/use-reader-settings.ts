import { useReaderSettings } from '@tools/shared/use-reader-settings';
import posthog from 'posthog-js';
import { readerSettings } from './reader-settings';

/**
 * greek.tools' reader settings as state, saved on each flip. Only the reader's
 * panel reports a flip; Daily Verse and focus passages share the setting
 * without sending the event.
 */
export function useGreekReaderSettings({ report = false }: { report?: boolean } = {}) {
  return useReaderSettings(
    readerSettings,
    report
      ? (key, on) => {
          posthog.capture('gnt_reader_pref_toggled', { pref: key, on });
        }
      : undefined,
  );
}
