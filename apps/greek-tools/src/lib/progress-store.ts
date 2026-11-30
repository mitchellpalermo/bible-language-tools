// Server-side persistence for /api/progress.
//
// All functions take a Drizzle SQLite database so they run against both the
// production D1 binding and better-sqlite3 in tests. Writes are issued as a
// single db.batch() where the driver supports it (D1 batches are atomic —
// D1 has no interactive transactions); the better-sqlite3 test driver has no
// batch, so statements run sequentially there.

import type * as schema from '@tools/db/schema';
import {
  customDecks as customDecksTable,
  focusParseHistory as focusParseHistoryTable,
  focusPassages as focusPassagesTable,
  type Language,
  ladderProgress as ladderProgressTable,
  readerSettings as readerSettingsTable,
  srsCards as srsCardsTable,
  studyStats as studyStatsTable,
  syncState as syncStateTable,
} from '@tools/db/schema';
import {
  type CustomDeck,
  deckFromRow,
  mergeCustomDecks,
  parseDeck,
  rowFromDeck,
} from '@tools/shared/custom-decks';
import type { LadderProgress } from '@tools/shared/ladder';
import { mergeReaderSettings, syncableReaderSettings } from '@tools/shared/reader-settings';
import {
  emptyStudyStreak,
  mergeStudyStreak,
  type StudyStreakData,
} from '@tools/shared/study-streak';
import { mergeLadderProgress } from '@tools/shared/sync-merge';
import { and, eq } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type { FocusPassage, ParseHistory } from '../data/focusPassages';
import type { SRSCard, StudyStats } from '../data/srs';
import { type GreekReaderSettings, readerSettings } from './reader-settings';
import type { ProgressPayload } from './sync-types';

export type ProgressDb = BaseSQLiteDatabase<'sync' | 'async', unknown, typeof schema>;

const LANGUAGE: Language = 'greek';

// D1 allows at most 100 bound parameters per statement, so bulk inserts are
// chunked by column count: srs_cards (8 cols → 12/stmt), custom_decks (9 cols → 11/stmt),
// focus_passages (9 cols → 11/stmt), focus_parse_history (4 cols → 25/stmt),
// ladder_progress (4 cols → 25/stmt).
const SRS_CHUNK = 12;
const DECK_CHUNK = 11;
const PASSAGE_CHUNK = 11;
const PARSE_HISTORY_CHUNK = 25;
const LADDER_CHUNK = 25;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function runAtomic(db: ProgressDb, statements: unknown[]): Promise<void> {
  const batch = (db as unknown as { batch?: (stmts: unknown[]) => Promise<unknown> }).batch;
  if (typeof batch === 'function') {
    await batch.call(db, statements);
    return;
  }
  for (const stmt of statements) await stmt;
}

const emptyStats = (): StudyStats => ({
  streak: 0,
  lastStreakDate: '',
  cardsStudiedToday: 0,
  lastStudyDate: '',
  totalReviewed: 0,
  totalCorrect: 0,
});

/** The account's clean writes per ladder rung (#199). */
async function readLadderProgress(db: ProgressDb, userId: string): Promise<LadderProgress> {
  const rows = await db
    .select()
    .from(ladderProgressTable)
    .where(and(eq(ladderProgressTable.userId, userId), eq(ladderProgressTable.language, LANGUAGE)));
  const progress: LadderProgress = {};
  for (const row of rows) progress[row.rungId] = row.cleanWrites;
  return progress;
}

/**
 * Read the user's full progress. Returns null when the user has never synced
 * (no sync_state row), which the client renders as "no server-side progress".
 */
export async function getProgress(db: ProgressDb, userId: string): Promise<ProgressPayload | null> {
  const [state] = await db
    .select()
    .from(syncStateTable)
    .where(and(eq(syncStateTable.userId, userId), eq(syncStateTable.language, LANGUAGE)));
  if (!state) return null;

  const cardRows = await db
    .select()
    .from(srsCardsTable)
    .where(and(eq(srsCardsTable.userId, userId), eq(srsCardsTable.language, LANGUAGE)));
  const [statsRow] = await db
    .select()
    .from(studyStatsTable)
    .where(and(eq(studyStatsTable.userId, userId), eq(studyStatsTable.language, LANGUAGE)));
  const customDecks = await readCustomDecks(db, userId);
  const passageRows = await db
    .select()
    .from(focusPassagesTable)
    .where(and(eq(focusPassagesTable.userId, userId), eq(focusPassagesTable.language, LANGUAGE)));
  const parseHistoryRows = await db
    .select()
    .from(focusParseHistoryTable)
    .where(eq(focusParseHistoryTable.userId, userId));

  const ladderProgress = await readLadderProgress(db, userId);

  const srsStore: Record<string, SRSCard> = {};
  for (const row of cardRows) {
    srsStore[row.wordKey] = {
      key: row.wordKey,
      interval: row.interval,
      repetition: row.repetition,
      easeFactor: row.easeFactor,
      dueDate: row.dueDate,
      lastReviewed: row.lastReviewed,
    };
  }

  const studyStats: StudyStats = statsRow
    ? {
        streak: statsRow.streak,
        lastStreakDate: statsRow.lastStreakDate,
        cardsStudiedToday: statsRow.cardsStudiedToday,
        lastStudyDate: statsRow.lastStudyDate,
        totalReviewed: statsRow.totalReviewed,
        totalCorrect: statsRow.totalCorrect,
      }
    : emptyStats();

  // The Today streak shares the stats row; see the columns in packages/db.
  const studyStreak: StudyStreakData = statsRow
    ? { streak: statsRow.studyStreak, lastSessionDate: statsRow.lastSessionDate }
    : emptyStudyStreak();

  const focusPassages: FocusPassage[] = passageRows.map((row) => ({
    id: row.id,
    ...(row.label !== null ? { label: row.label } : {}),
    book: row.book,
    startChapter: row.startChapter,
    startVerse: row.startVerse,
    endChapter: row.endChapter,
    endVerse: row.endVerse,
    createdAt: row.createdAt,
  }));

  const parseHistory: Record<string, ParseHistory> = {};
  for (const row of parseHistoryRows) {
    parseHistory[row.passageId] = { correct: row.correct, total: row.total };
  }

  const settings = await readReaderSettings(db, userId);

  return {
    srsStore,
    studyStats,
    studyStreak,
    customDecks,
    focusPassages,
    parseHistory,
    ladderProgress,
    ...(settings ? { readerSettings: settings } : {}),
    syncedAt: state.syncedAt,
  };
}

/**
 * The user's Greek reader settings (#290), or undefined if none were ever
 * sent. A row that no longer parses is read as none rather than failing a sync.
 * Scoped by language: hebrew.tools keeps its own row in the same table.
 */
async function readReaderSettings(
  db: ProgressDb,
  userId: string,
): Promise<GreekReaderSettings | undefined> {
  const [row] = await db
    .select()
    .from(readerSettingsTable)
    .where(and(eq(readerSettingsTable.userId, userId), eq(readerSettingsTable.language, LANGUAGE)));
  if (!row) return undefined;
  try {
    return readerSettings.parse(JSON.parse(row.settings)) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Every greek deck stored for the user, tombstones included. Rows that are not decks are skipped. */
async function readCustomDecks(db: ProgressDb, userId: string): Promise<CustomDeck[]> {
  const rows = await db
    .select()
    .from(customDecksTable)
    .where(and(eq(customDecksTable.userId, userId), eq(customDecksTable.language, LANGUAGE)));
  return rows.flatMap((row) => {
    const deck = parseDeck(deckFromRow(row));
    return deck ? [deck] : [];
  });
}

/** The streak columns of the stats row, or "never" when there is none. */
async function readStudyStreak(db: ProgressDb, userId: string): Promise<StudyStreakData> {
  const [row] = await db
    .select()
    .from(studyStatsTable)
    .where(and(eq(studyStatsTable.userId, userId), eq(studyStatsTable.language, LANGUAGE)));
  return row
    ? { streak: row.studyStreak, lastSessionDate: row.lastSessionDate }
    : emptyStudyStreak();
}

/**
 * Replace the user's full progress with the given payload.
 * Returns the server-assigned syncedAt timestamp.
 */
export async function putProgress(
  db: ProgressDb,
  userId: string,
  payload: Pick<
    ProgressPayload,
    | 'srsStore'
    | 'studyStats'
    | 'studyStreak'
    | 'customDecks'
    | 'focusPassages'
    | 'parseHistory'
    | 'ladderProgress'
    | 'readerSettings'
  >,
): Promise<string> {
  const syncedAt = new Date().toISOString();
  const userLang = { userId, language: LANGUAGE };

  // This PUT is a full replace, but ladder rungs never close, so the one thing
  // here that is merged is the ladder: the larger count per rung, against what
  // the account holds. A push from a device that is behind (a session-end push
  // sends local state only) then cannot lower another device's rung, and a push
  // from a page that predates the ladder (no `ladderProgress`) leaves it alone.
  const ladder = mergeLadderProgress(
    await readLadderProgress(db, userId),
    payload.ladderProgress ?? {},
  );
  const ladderRows = Object.entries(ladder).map(([rungId, cleanWrites]) => ({
    ...userLang,
    rungId,
    cleanWrites,
  }));
  // PUT replaces the stats row, and the streak lives in it. Merged with the
  // row about to be replaced, not just written: a device that is behind must
  // not overwrite a later session, and a client that predates the streak
  // (it sends none) must not reset it to the column defaults. The merge is
  // symmetric, so argument order carries no meaning.
  const studyStreak = mergeStudyStreak(
    await readStudyStreak(db, userId),
    payload.studyStreak ?? emptyStudyStreak(),
  );

  const cardRows = Object.entries(payload.srsStore).map(([wordKey, card]) => ({
    ...userLang,
    wordKey,
    interval: card.interval,
    repetition: card.repetition,
    easeFactor: card.easeFactor,
    dueDate: card.dueDate,
    lastReviewed: card.lastReviewed,
  }));

  // Decks merge with what the account holds, as hebrew.tools' do (#242): a
  // deletion is a tombstone, and a push from a device that is behind, or from
  // a page that predates tombstones or deck sources, cannot bring a deleted
  // deck back or strip a deck's source.
  const deckRows = mergeCustomDecks(await readCustomDecks(db, userId), payload.customDecks).map(
    (deck) => ({ ...userLang, ...rowFromDeck(deck) }),
  );

  // Reader settings merge against their own row, like the ladder: this PUT is
  // a full replace, but a device that is behind (or a page from before #290,
  // which sends none) must not undo a later choice. Written only once there is
  // something to keep, so an account never holds an unstamped copy of the
  // defaults. Not progress: deleteProgress leaves the row alone.
  const settings = syncableReaderSettings(
    mergeReaderSettings(await readReaderSettings(db, userId), payload.readerSettings) ??
      readerSettings.defaults,
  );

  const passageRows = payload.focusPassages.map((p) => ({
    userId,
    id: p.id,
    label: p.label ?? null,
    book: p.book,
    startChapter: p.startChapter,
    startVerse: p.startVerse,
    endChapter: p.endChapter,
    endVerse: p.endVerse,
    createdAt: p.createdAt,
  }));

  const parseHistoryRows = Object.entries(payload.parseHistory).map(([passageId, entry]) => ({
    userId,
    passageId,
    correct: entry.correct,
    total: entry.total,
  }));

  const statements: unknown[] = [
    db
      .delete(srsCardsTable)
      .where(and(eq(srsCardsTable.userId, userId), eq(srsCardsTable.language, LANGUAGE))),
    ...chunk(cardRows, SRS_CHUNK).map((rows) => db.insert(srsCardsTable).values(rows)),
    db
      .delete(studyStatsTable)
      .where(and(eq(studyStatsTable.userId, userId), eq(studyStatsTable.language, LANGUAGE))),
    db.insert(studyStatsTable).values({
      ...userLang,
      ...payload.studyStats,
      studyStreak: studyStreak.streak,
      lastSessionDate: studyStreak.lastSessionDate,
    }),
    db
      .delete(customDecksTable)
      .where(and(eq(customDecksTable.userId, userId), eq(customDecksTable.language, LANGUAGE))),
    ...chunk(deckRows, DECK_CHUNK).map((rows) => db.insert(customDecksTable).values(rows)),
    db
      .delete(ladderProgressTable)
      .where(
        and(eq(ladderProgressTable.userId, userId), eq(ladderProgressTable.language, LANGUAGE)),
      ),
    ...chunk(ladderRows, LADDER_CHUNK).map((rows) => db.insert(ladderProgressTable).values(rows)),
    db
      .delete(focusPassagesTable)
      .where(and(eq(focusPassagesTable.userId, userId), eq(focusPassagesTable.language, LANGUAGE))),
    ...chunk(passageRows, PASSAGE_CHUNK).map((rows) => db.insert(focusPassagesTable).values(rows)),
    db.delete(focusParseHistoryTable).where(eq(focusParseHistoryTable.userId, userId)),
    ...chunk(parseHistoryRows, PARSE_HISTORY_CHUNK).map((rows) =>
      db.insert(focusParseHistoryTable).values(rows),
    ),
    ...(settings
      ? [
          db
            .delete(readerSettingsTable)
            .where(
              and(
                eq(readerSettingsTable.userId, userId),
                eq(readerSettingsTable.language, LANGUAGE),
              ),
            ),
          db.insert(readerSettingsTable).values({
            ...userLang,
            settings: JSON.stringify(settings),
            updatedAt: settings.updatedAt ?? '',
          }),
        ]
      : []),
    db
      .delete(syncStateTable)
      .where(and(eq(syncStateTable.userId, userId), eq(syncStateTable.language, LANGUAGE))),
    db.insert(syncStateTable).values({ ...userLang, syncedAt }),
  ];

  await runAtomic(db, statements);
  return syncedAt;
}

/**
 * Delete all of the user's progress (the "Start fresh" import option, and the
 * account reset, which pushes back what it keeps). Reader settings are not
 * progress and are left alone (#290).
 */
export async function deleteProgress(db: ProgressDb, userId: string): Promise<void> {
  await runAtomic(db, [
    // The ladder goes too: a merge cannot express a deletion, so a rung left
    // here would come back on the next pull.
    db
      .delete(ladderProgressTable)
      .where(
        and(eq(ladderProgressTable.userId, userId), eq(ladderProgressTable.language, LANGUAGE)),
      ),
    db
      .delete(srsCardsTable)
      .where(and(eq(srsCardsTable.userId, userId), eq(srsCardsTable.language, LANGUAGE))),
    db
      .delete(studyStatsTable)
      .where(and(eq(studyStatsTable.userId, userId), eq(studyStatsTable.language, LANGUAGE))),
    db
      .delete(customDecksTable)
      .where(and(eq(customDecksTable.userId, userId), eq(customDecksTable.language, LANGUAGE))),
    db
      .delete(focusPassagesTable)
      .where(and(eq(focusPassagesTable.userId, userId), eq(focusPassagesTable.language, LANGUAGE))),
    db.delete(focusParseHistoryTable).where(eq(focusParseHistoryTable.userId, userId)),
    db
      .delete(syncStateTable)
      .where(and(eq(syncStateTable.userId, userId), eq(syncStateTable.language, LANGUAGE))),
  ]);
}
