// Server-side persistence for /api/progress.
//
// All functions take a Drizzle SQLite database so they run against both the
// production D1 binding and better-sqlite3 in tests. Writes are issued as a
// single db.batch() where the driver supports it (D1 batches are atomic — D1
// has no interactive transactions); the better-sqlite3 test driver has no
// batch, so statements run sequentially there.
//
// EVERY statement is scoped by LANGUAGE. The database is shared with
// greek-tools, so an unscoped delete or select reaches into the other app's
// rows for the same user. src/lib/db.test.ts pins that invariant.

import type * as schema from '@tools/db/schema';
import {
  attempts as attemptsTable,
  customDecks as customDecksTable,
  focusPassages as focusPassagesTable,
  ladderProgress as ladderProgressTable,
  readerSettings as readerSettingsTable,
  srsCards as srsCardsTable,
  studyStats as studyStatsTable,
  syncState as syncStateTable,
} from '@tools/db/schema';
import { type Attempt, MAX_ATTEMPTS } from '@tools/shared/attempt-log';
import {
  type CustomDeck,
  deckFromRow,
  mergeCustomDecks,
  parseDeck,
  rowFromDeck,
} from '@tools/shared/custom-decks';
import { type FocusPassage, mergeFocusPassages, parsePassage } from '@tools/shared/focus-passages';
import type { LadderProgress } from '@tools/shared/ladder';
import { mergeReaderSettings, syncableReaderSettings } from '@tools/shared/reader-settings';
import { emptyStudyStreak, type StudyStreakData } from '@tools/shared/study-streak';
import { and, desc, eq, notInArray, sql } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type { SRSCard, StudyStats } from '../data/srs';
import { LANGUAGE } from './db';
import { type ReaderPrefs, readerSettings } from './reader-settings';
import { mergeProgress } from './sync-merge';
import type { ProgressPayload } from './sync-types';

export type ProgressDb = BaseSQLiteDatabase<'sync' | 'async', unknown, typeof schema>;

// D1 allows at most 100 bound parameters per statement, so bulk inserts are
// chunked by column count: srs_cards has 8 columns → 12 rows per statement.
// Recompute this if the table gains or loses a column.
const SRS_CHUNK = 12;
// ladder_progress has 4 columns → 25 rows per statement.
const LADDER_CHUNK = 25;
// custom_decks has 9 columns → 11 rows per statement.
const DECK_CHUNK = 11;
// focus_passages has 12 columns → 8 rows per statement.
const PASSAGE_CHUNK = 8;
// Attempts go in as one JSON parameter per statement (see appendAttempts), so
// the parameter limit does not bind. 250 keeps a statement under D1's 100 KB
// limit even if the parameter counts toward it and every attempt is as long as
// parseAttempt allows (~330 bytes); a real one is ~130.
export const ATTEMPT_INSERT_CHUNK = 250;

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

/**
 * Read the user's full Hebrew progress. Returns null when the user has never
 * synced (no sync_state row), which the client renders as "no server-side
 * progress" and uses to route new vs. returning users after sign-in.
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

  const rungRows = await db
    .select()
    .from(ladderProgressTable)
    .where(and(eq(ladderProgressTable.userId, userId), eq(ladderProgressTable.language, LANGUAGE)));
  const ladderProgress: LadderProgress = {};
  for (const row of rungRows) ladderProgress[row.rungId] = row.cleanWrites;

  // Tombstones come back too: the client's merge needs them to keep a deleted
  // deck deleted. Rows that do not parse are skipped rather than failing a sync.
  const customDecks = await readCustomDecks(db, userId);
  const focusPassages = await readFocusPassages(db, userId);
  const readerSettings = await readReaderSettings(db, userId);

  return {
    srsStore,
    studyStats,
    studyStreak,
    ladderProgress,
    customDecks,
    focusPassages,
    ...(readerSettings ? { readerSettings } : {}),
    syncedAt: state.syncedAt,
  };
}

/**
 * The user's Hebrew reader settings (#290), or undefined if none were ever
 * sent. A row that no longer parses is read as none rather than failing a sync.
 * Scoped by language: greek.tools keeps its own row in the same table.
 */
async function readReaderSettings(
  db: ProgressDb,
  userId: string,
): Promise<ReaderPrefs | undefined> {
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

/** Every deck stored for the user, tombstones included. Rows that are not decks are skipped. */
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

function rowOf(userLang: { userId: string; language: typeof LANGUAGE }, deck: CustomDeck) {
  return { ...userLang, ...rowFromDeck(deck) };
}

/**
 * Every Hebrew focus passage stored for the user, tombstones included. The
 * table is shared with greek.tools, which keeps its own rows in it: the
 * `language` condition is what keeps the two apart, and a query without it
 * would hand a student's Greek passages to hebrew.tools (and then erase them).
 */
async function readFocusPassages(db: ProgressDb, userId: string): Promise<FocusPassage[]> {
  const rows = await db
    .select()
    .from(focusPassagesTable)
    .where(and(eq(focusPassagesTable.userId, userId), eq(focusPassagesTable.language, LANGUAGE)));
  return rows.flatMap((row) => {
    const passage = parsePassage({
      id: row.id,
      label: row.label,
      book: row.book,
      startChapter: row.startChapter,
      startVerse: row.startVerse,
      endChapter: row.endChapter,
      endVerse: row.endVerse,
      createdAt: row.createdAt,
      // The column defaults to '' for a row written before it existed.
      updatedAt: row.updatedAt || undefined,
      deletedAt: row.deletedAt ?? undefined,
    });
    return passage ? [passage] : [];
  });
}

function rowFromPassage(
  userLang: { userId: string; language: typeof LANGUAGE },
  passage: FocusPassage,
) {
  return {
    ...userLang,
    id: passage.id,
    label: passage.label ?? null,
    book: passage.book,
    startChapter: passage.startChapter,
    startVerse: passage.startVerse,
    endChapter: passage.endChapter,
    endVerse: passage.endVerse,
    createdAt: passage.createdAt,
    updatedAt: passage.updatedAt ?? '',
    deletedAt: passage.deletedAt ?? null,
  };
}

/**
 * Merge the given payload into the user's stored Hebrew progress.
 * Returns the server-assigned syncedAt timestamp.
 *
 * MERGES, does not replace. This is the guard that makes a stale client
 * harmless: the session-end push (see registerSessionEndPush) is a one-shot
 * keepalive request that cannot pull first, so a device carrying week-old
 * localStorage will happily PUT it. Merging server-side means such a push can
 * only ever add or hold — never regress another device's work.
 *
 * A client-side fix could not close this: it would only protect clients that
 * behave. The server is the one place the rule holds unconditionally.
 *
 * Deliberate consequence: PUT can never remove a card. Intentional destruction
 * goes through deleteProgress() instead — that is what "Reset SRS" and the
 * "Start fresh" import option call.
 *
 * Custom decks are the exception that proves the rule: they ARE deleted through
 * PUT, as tombstones (a deck with `deletedAt`), which the merge treats as the
 * newest edit. Tombstones older than TOMBSTONE_TTL_DAYS are dropped here.
 * Focus passages (#226) follow the same rule.
 *
 * sync_state is written last: its presence is what marks the account as having
 * synced, so it must not appear before the data it describes.
 */
export async function putProgress(
  db: ProgressDb,
  userId: string,
  payload: Pick<
    ProgressPayload,
    | 'srsStore'
    | 'studyStats'
    | 'studyStreak'
    | 'ladderProgress'
    | 'customDecks'
    | 'focusPassages'
    | 'readerSettings'
  >,
): Promise<string> {
  const syncedAt = new Date().toISOString();
  const userLang = { userId, language: LANGUAGE };

  const existing = await getProgress(db, userId);
  // mergeProgress is symmetric, so argument order carries no meaning here.
  const merged = existing ? mergeProgress(existing, payload) : payload;
  const studyStreak = merged.studyStreak ?? emptyStudyStreak();
  const rungRows = Object.entries(merged.ladderProgress ?? {}).map(([rungId, cleanWrites]) => ({
    ...userLang,
    rungId,
    cleanWrites,
  }));

  // Decks merge against their own table, not `existing`: `existing` is null
  // for an account whose sync record was deleted (the reset), and decks outlive
  // that. This is also where tombstones past their TTL are dropped.
  const decks = mergeCustomDecks(await readCustomDecks(db, userId), payload.customDecks ?? []);
  const deckRows = decks.map((deck) => rowOf(userLang, deck));
  // Passages the same way, and for the same reason.
  const passages = mergeFocusPassages(
    await readFocusPassages(db, userId),
    payload.focusPassages ?? [],
  );
  const passageRows = passages.map((passage) => rowFromPassage(userLang, passage));
  // Reader settings the same way: against their own row, which outlives the
  // reset. Written only once there is something to keep (a stamped choice or a
  // notice seen), so an account never holds an unstamped copy of the defaults.
  const settings = syncableReaderSettings(
    mergeReaderSettings(await readReaderSettings(db, userId), payload.readerSettings) ??
      readerSettings.defaults,
  );

  const cardRows = Object.entries(merged.srsStore).map(([wordKey, card]) => ({
    ...userLang,
    wordKey,
    interval: card.interval,
    repetition: card.repetition,
    easeFactor: card.easeFactor,
    dueDate: card.dueDate,
    lastReviewed: card.lastReviewed,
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
      ...merged.studyStats,
      studyStreak: studyStreak.streak,
      lastSessionDate: studyStreak.lastSessionDate,
    }),
    db
      .delete(ladderProgressTable)
      .where(
        and(eq(ladderProgressTable.userId, userId), eq(ladderProgressTable.language, LANGUAGE)),
      ),
    ...chunk(rungRows, LADDER_CHUNK).map((rows) => db.insert(ladderProgressTable).values(rows)),
    db
      .delete(customDecksTable)
      .where(and(eq(customDecksTable.userId, userId), eq(customDecksTable.language, LANGUAGE))),
    ...chunk(deckRows, DECK_CHUNK).map((rows) => db.insert(customDecksTable).values(rows)),
    db
      .delete(focusPassagesTable)
      .where(and(eq(focusPassagesTable.userId, userId), eq(focusPassagesTable.language, LANGUAGE))),
    ...chunk(passageRows, PASSAGE_CHUNK).map((rows) => db.insert(focusPassagesTable).values(rows)),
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
 * Delete the user's Hebrew progress: the account page's reset and the "Start
 * fresh" import option. Everything synced goes, the attempt log and the ladder
 * included — a merge cannot express a deletion, so anything left here would
 * come back on the next pull. The reset then pushes back what it keeps.
 *
 * Custom decks, focus passages and reader settings are NOT deleted: they are
 * the student's own work or choices, not progress, and the account page says
 * the reset keeps them.
 */
export async function deleteProgress(db: ProgressDb, userId: string): Promise<void> {
  await runAtomic(db, [
    db
      .delete(attemptsTable)
      .where(and(eq(attemptsTable.userId, userId), eq(attemptsTable.language, LANGUAGE))),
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
      .delete(syncStateTable)
      .where(and(eq(syncStateTable.userId, userId), eq(syncStateTable.language, LANGUAGE))),
  ]);
}

// ─── The attempt log ─────────────────────────────────────────────────────────
//
// Not part of the progress payload: a full log is several hundred kilobytes,
// past both the PUT's body limit and the 64 KB a keepalive push may carry. It
// is append-only on the server too, so it needs no read-merge-replace: an
// insert that ignores an id already present is the union merge.

/** The user's newest `MAX_ATTEMPTS` attempts, oldest first. */
export async function getAttempts(db: ProgressDb, userId: string): Promise<Attempt[]> {
  const rows = await db
    .select()
    .from(attemptsTable)
    .where(and(eq(attemptsTable.userId, userId), eq(attemptsTable.language, LANGUAGE)))
    .orderBy(desc(attemptsTable.at), desc(attemptsTable.id))
    .limit(MAX_ATTEMPTS);
  return rows.reverse().map((row) => {
    const attempt: Attempt = { id: row.id, concept: row.concept, correct: row.correct, at: row.at };
    if (row.ms !== null) attempt.ms = row.ms;
    if (row.confidence !== null) attempt.confidence = row.confidence as Attempt['confidence'];
    return attempt;
  });
}

/**
 * Add attempts the account does not have yet, then keep only the newest
 * `MAX_ATTEMPTS` — the same window, in the same order, as `mergeAttempts`, so
 * the server never holds history no device will be sent.
 *
 * An id already stored is ignored, so a push may safely send an attempt twice.
 * Each chunk is a single statement over `json_each`, one bound parameter, rather
 * than a multi-row VALUES list at 12 rows a statement: a 1,000-attempt push
 * would otherwise be some 84 statements against D1's per-request query budget.
 *
 * On better-sqlite3 `db.run` executes when it is built, unlike the query
 * builders, so the statements are built in the order they must run.
 */
export async function appendAttempts(
  db: ProgressDb,
  userId: string,
  attempts: readonly Attempt[],
): Promise<void> {
  if (attempts.length === 0) return;
  const inserts = chunk([...attempts], ATTEMPT_INSERT_CHUNK).map((rows) =>
    db.run(sql`
      INSERT OR IGNORE INTO attempts (user_id, language, id, concept, correct, ms, confidence, at)
      SELECT ${userId}, ${LANGUAGE},
        json_extract(value, '$.id'), json_extract(value, '$.concept'),
        json_extract(value, '$.correct'), json_extract(value, '$.ms'),
        json_extract(value, '$.confidence'), json_extract(value, '$.at')
      FROM json_each(${JSON.stringify(rows)})`),
  );
  const userLang = and(eq(attemptsTable.userId, userId), eq(attemptsTable.language, LANGUAGE));
  const prune = db
    .delete(attemptsTable)
    .where(
      and(
        userLang,
        notInArray(
          attemptsTable.id,
          db
            .select({ id: attemptsTable.id })
            .from(attemptsTable)
            .where(userLang)
            .orderBy(desc(attemptsTable.at), desc(attemptsTable.id))
            .limit(MAX_ATTEMPTS),
        ),
      ),
    );
  await runAtomic(db, [...inserts, prune]);
}
