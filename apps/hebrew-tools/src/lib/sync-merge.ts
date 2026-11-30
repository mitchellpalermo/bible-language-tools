// Merge rules for cross-device sync. Pure functions — no side effects.
//
// The merge is symmetric: mergeProgress(a, b) and mergeProgress(b, a) pick the
// same winners. That matters because both sides of a sync run the same merge —
// the client merges local with server, and the result is what gets written
// back. An asymmetric rule would let two devices ping-pong different answers.
//
// "More progress wins" is the guiding rule throughout. Never lose a review.
//
// The card and stats rules are identical in greek-tools, so they live in
// @tools/shared/sync-merge and are re-exported here.

import { type CustomDeck, mergeCustomDecks } from '@tools/shared/custom-decks';
import { type FocusPassage, mergeFocusPassages } from '@tools/shared/focus-passages';
import type { LadderProgress } from '@tools/shared/ladder';
import { mergeReaderSettings } from '@tools/shared/reader-settings';
import type { SRSCard, StudyStats } from '@tools/shared/srs';
import {
  emptyStudyStreak,
  mergeStudyStreak,
  type StudyStreakData,
} from '@tools/shared/study-streak';
import {
  mergeAttempts,
  mergeLadderProgress,
  mergeSRSStores,
  mergeStudyStats,
} from '@tools/shared/sync-merge';
import type { ReaderPrefs } from './reader-settings';

export {
  mergeAttempts,
  mergeCustomDecks,
  mergeFocusPassages,
  mergeLadderProgress,
  mergeReaderSettings,
  mergeSRSStores,
  mergeStudyStats,
};

export interface ProgressSnapshot {
  srsStore: Record<string, SRSCard>;
  studyStats: StudyStats;
  /** Absent from a snapshot taken before the Today session shipped. */
  studyStreak?: StudyStreakData;
  /** Absent from a snapshot taken before the ladder synced. */
  ladderProgress?: LadderProgress;
  /** Absent from a snapshot taken before decks synced. Tombstones included. */
  customDecks?: CustomDeck[];
  /** Absent from a snapshot taken before passages synced. Tombstones included. */
  focusPassages?: FocusPassage[];
  /** Absent until a reader switch is flipped or a notice seen (#290). */
  readerSettings?: ReaderPrefs;
}

// The attempt log is not part of the snapshot: it syncs on its own endpoint,
// merged with `mergeAttempts` (see sync-manager.ts).

export function mergeProgress(a: ProgressSnapshot, b: ProgressSnapshot): ProgressSnapshot {
  return {
    srsStore: mergeSRSStores(a.srsStore, b.srsStore),
    studyStats: mergeStudyStats(a.studyStats, b.studyStats),
    // An absent streak is "never studied", which loses to any real one.
    studyStreak: mergeStudyStreak(
      a.studyStreak ?? emptyStudyStreak(),
      b.studyStreak ?? emptyStudyStreak(),
    ),
    // An absent ladder is a fresh one, which every real count beats.
    ladderProgress: mergeLadderProgress(a.ladderProgress ?? {}, b.ladderProgress ?? {}),
    // Absent decks are "none yet", which every real deck beats; a tombstone
    // beats the deck it replaces. See mergeCustomDecks.
    customDecks: mergeCustomDecks(a.customDecks ?? [], b.customDecks ?? []),
    // The same for focus passages, by the same rules.
    focusPassages: mergeFocusPassages(a.focusPassages ?? [], b.focusPassages ?? []),
    // The later edit wins, whole; notices seen on either side are kept. Pass
    // this device's side first: between two copies nobody ever chose, the
    // first keeps its switches (see mergeReaderSettings). Every other case is
    // symmetric.
    readerSettings: mergeReaderSettings(a.readerSettings, b.readerSettings),
  };
}
