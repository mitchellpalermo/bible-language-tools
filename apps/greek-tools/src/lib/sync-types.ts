import type { LadderProgress } from '@tools/shared/ladder';
import type { StudyStreakData } from '@tools/shared/study-streak';
import type { CustomDeck } from '../data/customDecks';
import type { FocusPassage, ParseHistory } from '../data/focusPassages';
import type { SRSCard, StudyStats } from '../data/srs';
import type { GreekReaderSettings } from './reader-settings';

// The full study-progress snapshot exchanged with /api/progress.
// Maps 1:1 to the existing localStorage shapes — no client-side conversion.
export interface ProgressPayload {
  srsStore: Record<string, SRSCard>;
  studyStats: StudyStats;
  /**
   * The Today session streak (#197). Optional on the way in, so a page loaded
   * before it shipped can still push; the server always sends it back.
   */
  studyStreak?: StudyStreakData;
  customDecks: CustomDeck[];
  focusPassages: FocusPassage[];
  parseHistory: Record<string, ParseHistory>;
  /**
   * Clean writes per paradigm-ladder rung (#199). Optional on the way in, so a
   * page loaded before the ladder shipped can still push; the server keeps the
   * account's rungs when it is absent. Always present on the way out.
   */
  ladderProgress?: LadderProgress;
  /**
   * What the reader shows (#290): the gloss line, the word popup's lines, and
   * the one-time notices already seen. Sent only once a switch has been flipped
   * or a notice seen (`syncableReaderSettings`), and absent from the server's
   * answer until then. Not progress: DELETE leaves it alone.
   */
  readerSettings?: GreekReaderSettings;
  /** ISO timestamp, server-assigned on write. Client-provided values are ignored. */
  syncedAt: string;
}
