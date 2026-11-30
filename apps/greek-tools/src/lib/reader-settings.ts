// greek.tools' reader settings (#290): the shared popup switches plus the gloss
// line under each word and the studied-word underline, the same text switches
// hebrew.tools has apart from Cantillation, which Greek has no counterpart for.
// The gloss line was not stored before; it was off on every visit. It is now
// remembered, and off until the student turns it on. The underline was always
// drawn and had no switch; it stays on until the student turns it off.
//
// Pure, because the server's progress store reads it too. The React hook is
// `use-reader-settings.ts`. The rules (merge, sync, stamps) are
// `@tools/shared/reader-settings`.

import {
  createReaderSettings,
  type PopupSettings,
  type ReaderSettings,
} from '@tools/shared/reader-settings';

export const READER_SETTINGS_KEY = 'greek-tools-reader-settings-v1';

export interface ReaderTextSwitches {
  /**
   * A gloss under every word. Off by default: a passage is for reading first,
   * and a line of English under it is an answer key to the whole thing.
   */
  glosses: boolean;
  /** Underline words the student has studied in Flashcards. */
  studied: boolean;
}

export type GreekReaderSettings = ReaderSettings<ReaderTextSwitches>;
export type ReaderSettingKey = keyof ReaderTextSwitches | keyof PopupSettings;

export const readerSettings = createReaderSettings<ReaderTextSwitches>(READER_SETTINGS_KEY, {
  glosses: false,
  studied: true,
});

/**
 * The tip that points returning readers at the panel (#290). Shown to a
 * browser that had opened the reader before the panel shipped; see
 * `noticeVisit` for when it counts as seen.
 */
export const SETTINGS_MOVED_NOTICE = 'settings-moved';
export const SETTINGS_MOVED_TEXT =
  'Show glosses is in Reader settings now, beside new switches for studied words and the word popup.';

/** The reader's last-passage key, which every earlier visit wrote. Read before this visit writes it. */
export function isReturningReader(): boolean {
  try {
    return (
      localStorage.getItem('greek-tools-reader-last') !== null ||
      localStorage.getItem(READER_SETTINGS_KEY) !== null
    );
  } catch {
    return false;
  }
}

/** The popup's three switches, picked out of the settings. */
export function popupSettingsOf(settings: GreekReaderSettings): PopupSettings {
  return {
    popupParsing: settings.popupParsing,
    popupGloss: settings.popupGloss,
    popupFrequency: settings.popupFrequency,
  };
}
