// hebrew.tools' reader settings (#290): the shared popup switches plus the
// three text switches the reader has always had, under the key those three
// were always stored in, so a student's choices carry over. Choices made before
// #290 have no `updatedAt`, so they stay on this browser until the student next
// flips a switch; see `@tools/shared/reader-settings`.
//
// Pure, because the server's progress store reads it too. The React hook is
// `use-reader-settings.ts`.

import {
  createReaderSettings,
  type PopupSettings,
  type ReaderSettings,
} from '@tools/shared/reader-settings';

export const READER_PREFS_KEY = 'hebrew-tools-reader-prefs';

export interface ReaderTextSwitches {
  /** Show the te'amim. Off strips them for display only — the text is untouched. */
  cantillation: boolean;
  /** Underline words the student has studied in Flashcards. */
  studied: boolean;
  /**
   * Show a gloss line under every word. Off by default: a verse is for reading
   * first, and a line of English under it is an answer key to the whole thing.
   */
  glosses: boolean;
}

/** How the reader is set to display the text and the word popup. */
export type ReaderPrefs = ReaderSettings<ReaderTextSwitches>;

/**
 * Accented and underlined, every popup line shown.
 *
 * The WLC is an accented text and this reader shows what the manuscript says
 * until asked not to; a student who has never met te'amim is better served
 * meeting them and turning them off than never learning they were there.
 */
export const readerSettings = createReaderSettings<ReaderTextSwitches>(READER_PREFS_KEY, {
  cantillation: true,
  studied: true,
  glosses: false,
});

export const DEFAULT_READER_PREFS: ReaderPrefs = readerSettings.defaults;
export const loadReaderPrefs = (): ReaderPrefs => readerSettings.load();
export const saveReaderPrefs = (prefs: ReaderPrefs): void => readerSettings.save(prefs);

export type ReaderPrefKey = keyof ReaderTextSwitches | keyof PopupSettings;

/**
 * The tip that points returning readers at the panel (#290). Shown to a
 * browser that had visited the reader or saved a reader setting before the
 * panel shipped; see `noticeVisit` for when it counts as seen.
 */
export const SETTINGS_MOVED_NOTICE = 'settings-moved';
export const SETTINGS_MOVED_TEXT =
  'Cantillation, Studied words and Glosses are in Reader settings now, beside new switches for the word popup.';

/** Read before the reader records this visit. */
export function isReturningReader(): boolean {
  try {
    return (
      localStorage.getItem(READER_PREFS_KEY) !== null ||
      localStorage.getItem('hebrew-tools-reader-last') !== null
    );
  } catch {
    return false;
  }
}

/** The popup's three switches, picked out of the settings. */
export function popupSettingsOf(prefs: ReaderPrefs): PopupSettings {
  return {
    popupParsing: prefs.popupParsing,
    popupGloss: prefs.popupGloss,
    popupFrequency: prefs.popupFrequency,
  };
}
