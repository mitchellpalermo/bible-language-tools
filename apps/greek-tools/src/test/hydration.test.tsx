/**
 * Every island hydrates cleanly over its own server HTML for a returning
 * student — ADR 006, and the guard for issue #167.
 *
 * Production prerenders each `client:load` island on a server with no
 * storage, then hydrates it in a browser holding the student's progress. A
 * component whose first render reads that progress throws React #418, or —
 * where only an attribute differs — silently keeps the server's attribute.
 *
 * The page scan at the bottom is what keeps this honest: a new island on any
 * page fails the suite until it has a case here.
 */

import ReaderSettingsPanel from '@tools/shared/components/ReaderSettingsPanel';
import { emptyStats, localDateStr, normalizeKey } from '@tools/shared/srs';
import { hydrationErrors } from '@tools/shared/test/hydration';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DailyVerse from '../components/DailyVerse';
import Flashcards from '../components/Flashcards';
import FocusPassageHub from '../components/FocusPassageHub';
import FocusPassageList from '../components/FocusPassageList';
import FocusPassageNew from '../components/FocusPassageNew';
import FocusPassageVocab from '../components/FocusPassageVocab';
import GNTParseChallenge from '../components/GNTParseChallenge';
import GNTReader from '../components/GNTReader';
import GrammarReference from '../components/GrammarReference';
import GreekInputHub from '../components/GreekInputHub';
import ParadigmQuiz from '../components/ParadigmQuiz';
import ResetProgress from '../components/ResetProgress';
import SyncControls from '../components/SyncControls';
import TodaySession from '../components/TodaySession';
import TranslationPDFExport from '../components/TranslationPDFExport';
import VerbParseChallenge from '../components/VerbParseChallenge';
import { saveCustomDecks } from '../data/customDecks';
import { markReadToday } from '../data/dailyVerses';
import { recordParseResults, saveFocusPassages } from '../data/focusPassages';
import { newCard, nextSRS, recordReview, saveSRSStore, saveStats } from '../data/srs';
import { vocabulary } from '../data/vocabulary';
import { deckChapterMemory } from '../lib/deck-chapters';
import { DEFAULT_SELECTION, saveSelection } from '../lib/deck-selection';
import { saveFlashcardSettings } from '../lib/flashcard-settings';
import { saveNounExampleChoice } from '../lib/noun-example-choice';
import { saveLadderProgress } from '../lib/paradigm-ladder';
import { saveQuizSettings } from '../lib/quiz-settings';
import { type ReaderSettingKey, readerSettings } from '../lib/reader-settings';
import { saveStudyStreak } from '../lib/study-streak';
import { setLastSyncedAt } from '../lib/sync-manager';
import { saveBudget } from '../lib/today';
import { useGreekReaderSettings } from '../lib/use-reader-settings';

vi.mock('posthog-js', () => ({
  default: { capture: vi.fn(), captureException: vi.fn() },
}));

const PASSAGE_ID = 'returning-student-passage';

/** A student who has been at it a while: every stored value off its default. */
function seedReturningStudent() {
  const keys = vocabulary.slice(0, 30).map((w) => normalizeKey(w.greek));
  const store = Object.fromEntries(
    keys.map((k, i) => [k, i % 2 ? nextSRS(newCard(k), 4) : newCard(k)]),
  );
  saveSRSStore(store);

  let stats = emptyStats();
  for (let i = 0; i < 25; i++) stats = recordReview(stats, i % 3 !== 0);
  saveStats(stats);

  saveQuizSettings({ accentStrict: true, density: 'hard' });
  saveFlashcardSettings({ showPartOfSpeech: true, showVerse: false });
  // The gloss line on and the popup's parse off, so the reader's text and its
  // settings panel both differ from the server's defaults (#290).
  readerSettings.save({
    ...readerSettings.defaults,
    glosses: true,
    popupParsing: false,
    updatedAt: '2026-11-28T00:00:00.000Z',
  });
  // Textbook chapter decks (#228): a stored textbook and chapters. Flashcards
  // reads them through `useStoredState`, so its first render deals none of them.
  saveSelection({ ...DEFAULT_SELECTION, deck: 'beginning-with-nt-greek', chapters: [1, 2] });
  // A deck built from a book (#267, #270), and chapters chosen for it. The
  // picker and the verse wait on a fetched book, so neither is in a first render.
  saveCustomDecks([
    {
      id: 'deck-1',
      name: 'Romans',
      wordKeys: keys.slice(0, 10),
      createdAt: '2026-10-01',
      source: { book: 'ROM', startChapter: 1, startVerse: 1, endChapter: 16, endVerse: 27 },
    },
  ]);
  deckChapterMemory.save({ 'deck-1': [8] });
  saveFocusPassages([
    {
      id: PASSAGE_ID,
      label: 'Prologue',
      book: 'JHN',
      startChapter: 1,
      startVerse: 1,
      endChapter: 1,
      endVerse: 18,
      createdAt: '2026-10-01T00:00:00.000Z',
    },
  ]);
  // Parse history and the attempt log it now feeds (#209): stored values no
  // island may let leak into its first render.
  recordParseResults(PASSAGE_ID, [true, false, true, true]);
  // Paradigm ladder (#199): which rungs are open. Read through `useStoredState`,
  // so the Ladder tab must draw every rung locked until hydration has finished.
  saveLadderProgress({ article: 2, 'noun-2m-os': 2, 'noun-2n-on': 1 });
  // Noun example words: the Grammar page and the paradigm quiz show κύριος and
  // ψυχή for these patterns, read through `useStoredState`, so the first render
  // is the patterns' own words (λόγος, φωνή) on both sides.
  saveNounExampleChoice({ '2m-os': 'κύριος', '1f-eta': 'ψυχή' });
  // Today (#197): a stored budget and a streak, both read after hydration.
  saveBudget(90);
  saveStudyStreak({ streak: 6, lastSessionDate: localDateStr(new Date()) });
  setLastSyncedAt(new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());
  markReadToday();
}

/** One case per island. The key is the component's name as the pages use it. */
const ISLANDS: Record<string, () => ReactElement> = {
  DailyVerse: () => <DailyVerse />,
  Flashcards: () => <Flashcards />,
  FocusPassageHub: () => <FocusPassageHub passageId={PASSAGE_ID} />,
  FocusPassageList: () => <FocusPassageList />,
  FocusPassageNew: () => <FocusPassageNew />,
  GNTParseChallenge: () => <GNTParseChallenge />,
  GNTReader: () => <GNTReader />,
  GrammarReference: () => <GrammarReference />,
  GreekInputHub: () => <GreekInputHub />,
  ParadigmQuiz: () => <ParadigmQuiz />,
  ResetProgress: () => <ResetProgress signedIn />,
  SyncControls: () => <SyncControls />,
  TodaySession: () => <TodaySession />,
  TranslationPDFExport: () => <TranslationPDFExport />,
  VerbParseChallenge: () => <VerbParseChallenge />,
};

beforeEach(() => {
  localStorage.clear();
  // Data files are fetched after mount. Left pending, so nothing lands
  // mid-test and the comparison is purely first render against first render.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('hydration for a returning student', () => {
  it.each(Object.keys(ISLANDS))('%s matches its server HTML', async (name) => {
    expect(await hydrationErrors(ISLANDS[name](), { seed: seedReturningStudent })).toEqual([]);
  });
});

// The reader's own case renders the panel closed. Open, it draws a switch per
// setting, and the seed turns two of them away from the defaults (#290).
function OpenReaderSettings() {
  const { settings, toggle } = useGreekReaderSettings();
  return (
    <ReaderSettingsPanel
      groups={[
        { title: 'Text', items: [{ key: 'glosses', label: 'Gloss line', on: settings.glosses }] },
        {
          title: 'Word popup',
          items: [{ key: 'popupParsing', label: 'Parsing', on: settings.popupParsing }],
        },
      ]}
      onToggle={(key) => toggle(key as ReaderSettingKey)}
      accent="var(--color-primary, #1D4ED8)"
      defaultOpen
    />
  );
}

describe('hydration with the reader settings open', () => {
  it('matches its server HTML', async () => {
    expect(await hydrationErrors(<OpenReaderSettings />, { seed: seedReturningStudent })).toEqual(
      [],
    );
  });
});

// The hub draws its tabs only once the passage is read from storage, so its own
// case never reaches the Vocab tab. Drawn directly, the tab's first render is
// its loading line on both sides: the study controls, the Part of speech
// switch (seeded on) and the filters (#292) all wait on the passage's text.
describe('hydration on a focus passage’s Vocab tab', () => {
  it('matches its server HTML', async () => {
    const passage = {
      id: PASSAGE_ID,
      book: 'JHN',
      startChapter: 1,
      startVerse: 1,
      endChapter: 1,
      endVerse: 18,
      createdAt: '2026-10-01T00:00:00.000Z',
    };
    expect(
      await hydrationErrors(<FocusPassageVocab passage={passage} />, {
        seed: seedReturningStudent,
      }),
    ).toEqual([]);
  });
});

describe('the island list', () => {
  it('covers every client:load island on every page', () => {
    const pages = import.meta.glob('../pages/**/*.astro', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const onPages = new Set(
      Object.values(pages).flatMap((src) =>
        [...src.matchAll(/<(\w+)\s[^>]*\bclient:(?:load|idle|visible)\b/g)].map((m) => m[1]),
      ),
    );

    expect([...onPages].sort()).toEqual(Object.keys(ISLANDS).sort());
  });
});
