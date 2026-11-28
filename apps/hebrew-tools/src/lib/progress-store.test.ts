// @vitest-environment node
//
// Runs against real SQLite with the real migrations, via @tools/db/test-utils.
// The database is shared with greek-tools, so several of these tests exist
// specifically to prove hebrew writes never touch greek rows.

import {
  attempts as attemptsTable,
  customDecks as customDecksTable,
  focusPassages as focusPassagesTable,
  ladderProgress as ladderProgressTable,
  readerSettings as readerSettingsTable,
  srsCards,
  studyStats as studyStatsTable,
  syncState,
  users,
} from '@tools/db/schema';
import { createTestDb, createTestDbAt } from '@tools/db/test-utils';
import { type Attempt, MAX_ATTEMPTS } from '@tools/shared/attempt-log';
import { type CustomDeck, TOMBSTONE_TTL_DAYS } from '@tools/shared/custom-decks';
import type { FocusPassage } from '@tools/shared/focus-passages';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SRSCard, StudyStats } from '../data/srs';
import {
  ATTEMPT_INSERT_CHUNK,
  appendAttempts,
  deleteProgress,
  getAttempts,
  getProgress,
  type ProgressDb,
  putProgress,
} from './progress-store';
import { type ReaderPrefs, readerSettings } from './reader-settings';

const USER = 'user-1';
const OTHER_USER = 'user-2';

let db: ProgressDb;

function card(overrides: Partial<SRSCard> = {}): SRSCard {
  return {
    key: 'מֶלֶךְ',
    interval: 6,
    repetition: 2,
    easeFactor: 2.5,
    dueDate: '2026-08-14',
    lastReviewed: '2026-08-08',
    ...overrides,
  };
}

function stats(overrides: Partial<StudyStats> = {}): StudyStats {
  return {
    streak: 3,
    lastStreakDate: '2026-08-08',
    cardsStudiedToday: 7,
    lastStudyDate: '2026-08-08',
    totalReviewed: 42,
    totalCorrect: 35,
    ...overrides,
  };
}

beforeEach(() => {
  db = createTestDb() as unknown as ProgressDb;
  for (const id of [USER, OTHER_USER]) {
    (db as never as ReturnType<typeof createTestDb>)
      .insert(users)
      .values({ id, email: `${id}@example.com`, createdAt: new Date() })
      .run();
  }
});

describe('getProgress', () => {
  it('returns null before the user has ever synced', async () => {
    expect(await getProgress(db, USER)).toBeNull();
  });

  it('returns the payload after a write', async () => {
    await putProgress(db, USER, { srsStore: { מֶלֶךְ: card() }, studyStats: stats() });

    const payload = await getProgress(db, USER);
    expect(payload?.srsStore.מֶלֶךְ.repetition).toBe(2);
    expect(payload?.studyStats.totalReviewed).toBe(42);
    expect(payload?.syncedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('falls back to empty stats when only cards were written', async () => {
    await putProgress(db, USER, { srsStore: { מֶלֶךְ: card() }, studyStats: stats() });
    // Simulate a stats row lost independently of sync_state.
    await db.delete(studyStatsTable).where(eq(studyStatsTable.userId, USER));

    const payload = await getProgress(db, USER);
    expect(payload?.studyStats).toEqual({
      streak: 0,
      lastStreakDate: '',
      cardsStudiedToday: 0,
      lastStudyDate: '',
      totalReviewed: 0,
      totalCorrect: 0,
    });
  });

  it('does not leak another user’s progress', async () => {
    await putProgress(db, OTHER_USER, { srsStore: { מֶלֶךְ: card() }, studyStats: stats() });

    expect(await getProgress(db, USER)).toBeNull();
  });
});

describe('putProgress', () => {
  it('merges with what is already stored rather than replacing it', async () => {
    await putProgress(db, USER, {
      srsStore: { מֶלֶךְ: card(), דָּבָר: card({ key: 'דָּבָר' }) },
      studyStats: stats(),
    });
    await putProgress(db, USER, { srsStore: { אֵשׁ: card({ key: 'אֵשׁ' }) }, studyStats: stats() });

    const payload = await getProgress(db, USER);
    expect(Object.keys(payload?.srsStore ?? {}).sort()).toEqual(['אֵשׁ', 'דָּבָר', 'מֶלֶךְ'].sort());
  });

  it('round-trips a store larger than one insert chunk', async () => {
    // srs_cards is chunked at 12 rows per statement for D1's 100-parameter cap.
    const srsStore: Record<string, SRSCard> = {};
    for (let i = 0; i < 40; i++) {
      srsStore[`word-${i}`] = card({ key: `word-${i}`, repetition: i });
    }

    await putProgress(db, USER, { srsStore, studyStats: stats() });

    const payload = await getProgress(db, USER);
    expect(Object.keys(payload?.srsStore ?? {})).toHaveLength(40);
    expect(payload?.srsStore['word-39'].repetition).toBe(39);
  });

  it('handles an empty store', async () => {
    await putProgress(db, USER, { srsStore: {}, studyStats: stats() });

    const payload = await getProgress(db, USER);
    expect(payload?.srsStore).toEqual({});
    expect(payload?.studyStats.totalReviewed).toBe(42);
  });

  it('returns a fresh syncedAt on every write', async () => {
    const first = await putProgress(db, USER, { srsStore: {}, studyStats: stats() });
    const second = await putProgress(db, USER, { srsStore: {}, studyStats: stats() });

    expect(new Date(second).getTime()).toBeGreaterThanOrEqual(new Date(first).getTime());
  });

  it('preserves easeFactor as a real, not an integer', async () => {
    await putProgress(db, USER, {
      srsStore: { מֶלֶךְ: card({ easeFactor: 2.36 }) },
      studyStats: stats(),
    });

    expect((await getProgress(db, USER))?.srsStore.מֶלֶךְ.easeFactor).toBeCloseTo(2.36);
  });
});

describe('a stale client cannot regress stored progress', () => {
  // The session-end push is a one-shot keepalive PUT that cannot pull first, so
  // a device carrying week-old localStorage will send exactly that. These are
  // the tests that say such a push is harmless.

  it('does not drop cards the stale client has never seen', async () => {
    await putProgress(db, USER, {
      srsStore: { מֶלֶךְ: card(), דָּבָר: card({ key: 'דָּבָר' }), אֵשׁ: card({ key: 'אֵשׁ' }) },
      studyStats: stats({ totalReviewed: 200 }),
    });

    // Stale device knows about one card and nothing else.
    await putProgress(db, USER, {
      srsStore: { מֶלֶךְ: card({ repetition: 1 }) },
      studyStats: stats({ totalReviewed: 5, streak: 0, lastStreakDate: '' }),
    });

    const payload = await getProgress(db, USER);
    expect(Object.keys(payload?.srsStore ?? {})).toHaveLength(3);
  });

  it('does not roll a card back when its review is no newer', async () => {
    await putProgress(db, USER, {
      srsStore: { מֶלֶךְ: card({ repetition: 8 }) },
      studyStats: stats(),
    });
    // Same lastReviewed, so this is a stale copy of the same review rather than
    // a newer one — the repetition tiebreak holds it off.
    await putProgress(db, USER, {
      srsStore: { מֶלֶךְ: card({ repetition: 1 }) },
      studyStats: stats(),
    });

    expect((await getProgress(db, USER))?.srsStore.מֶלֶךְ.repetition).toBe(8);
  });

  it('accepts a newer failed review, which is not a regression', async () => {
    // The server half of the lapse bug: putProgress merges with the same rule
    // the client does, so before the fix there was NO path by which a failed
    // review could reach the database. A word you kept failing kept coming back
    // mature. This is the test that says a lapse now actually lands in D1.
    await putProgress(db, USER, {
      srsStore: {
        מֶלֶךְ: card({
          repetition: 8,
          interval: 95,
          dueDate: '2026-11-11',
          lastReviewed: '2026-08-08',
        }),
      },
      studyStats: stats(),
    });
    await putProgress(db, USER, {
      srsStore: {
        מֶלֶךְ: card({
          repetition: 0,
          interval: 1,
          easeFactor: 1.96,
          dueDate: '2026-09-06',
          lastReviewed: '2026-09-05',
        }),
      },
      studyStats: stats(),
    });

    const stored = (await getProgress(db, USER))?.srsStore.מֶלֶךְ;
    expect(stored?.repetition).toBe(0);
    expect(stored?.interval).toBe(1);
    expect(stored?.easeFactor).toBeCloseTo(1.96);
    expect(stored?.dueDate).toBe('2026-09-06');
  });

  it('does not roll cumulative stats backwards', async () => {
    await putProgress(db, USER, {
      srsStore: {},
      studyStats: stats({ totalReviewed: 500, totalCorrect: 400, streak: 12 }),
    });
    await putProgress(db, USER, {
      srsStore: {},
      studyStats: stats({ totalReviewed: 3, totalCorrect: 2, streak: 1 }),
    });

    const merged = (await getProgress(db, USER))?.studyStats;
    expect(merged?.totalReviewed).toBe(500);
    expect(merged?.totalCorrect).toBe(400);
    expect(merged?.streak).toBe(12);
  });

  it('still accepts genuinely new progress from that client', async () => {
    await putProgress(db, USER, {
      srsStore: { מֶלֶךְ: card({ repetition: 2 }) },
      studyStats: stats(),
    });
    await putProgress(db, USER, {
      srsStore: { מֶלֶךְ: card({ repetition: 6 }), צֹאן: card({ key: 'צֹאן' }) },
      studyStats: stats(),
    });

    const payload = await getProgress(db, USER);
    expect(payload?.srsStore.מֶלֶךְ.repetition).toBe(6);
    expect(payload?.srsStore.צֹאן).toBeDefined();
  });

  it('leaves deleteProgress as the only way to remove anything', async () => {
    await putProgress(db, USER, { srsStore: { מֶלֶךְ: card() }, studyStats: stats() });

    // An empty PUT cannot clear the account...
    await putProgress(db, USER, { srsStore: {}, studyStats: stats() });
    expect(Object.keys((await getProgress(db, USER))?.srsStore ?? {})).toHaveLength(1);

    // ...but DELETE can.
    await deleteProgress(db, USER);
    expect(await getProgress(db, USER)).toBeNull();
  });
});

describe('greek-tools isolation', () => {
  // The shared database is the single most damaging thing to get wrong here.
  function seedGreekRow() {
    return (db as never as ReturnType<typeof createTestDb>)
      .insert(srsCards)
      .values({
        userId: USER,
        language: 'greek',
        wordKey: 'λόγος',
        interval: 10,
        repetition: 7,
        easeFactor: 2.8,
        dueDate: '2026-09-01',
        lastReviewed: '2026-08-01',
      })
      .run();
  }

  it('writes only hebrew rows', async () => {
    seedGreekRow();
    await putProgress(db, USER, { srsStore: { מֶלֶךְ: card() }, studyStats: stats() });

    const all = await db.select().from(srsCards);
    const greek = all.filter((r) => r.language === 'greek');
    expect(greek).toHaveLength(1);
    expect(greek[0].wordKey).toBe('λόγος');
    expect(greek[0].repetition).toBe(7);
  });

  it('reads back only hebrew rows', async () => {
    seedGreekRow();
    await putProgress(db, USER, { srsStore: { מֶלֶךְ: card() }, studyStats: stats() });

    const payload = await getProgress(db, USER);
    expect(Object.keys(payload?.srsStore ?? {})).toEqual(['מֶלֶךְ']);
  });

  it('leaves greek untouched when hebrew progress is deleted', async () => {
    seedGreekRow();
    await putProgress(db, USER, { srsStore: { מֶלֶךְ: card() }, studyStats: stats() });

    await deleteProgress(db, USER);

    const all = await db.select().from(srsCards);
    expect(all).toHaveLength(1);
    expect(all[0].language).toBe('greek');
  });
});

describe('deleteProgress', () => {
  it('clears the attempt log and the ladder too, or the next pull would bring them back', async () => {
    await putProgress(db, USER, {
      srsStore: {},
      studyStats: stats(),
      ladderProgress: { r1: 2 },
    });
    await appendAttempts(db, USER, [attempt('a', 1)]);

    await deleteProgress(db, USER);

    expect(await getAttempts(db, USER)).toEqual([]);
    expect(await db.select().from(ladderProgressTable)).toEqual([]);
  });

  it('clears cards, stats, and sync state', async () => {
    await putProgress(db, USER, { srsStore: { מֶלֶךְ: card() }, studyStats: stats() });

    await deleteProgress(db, USER);

    expect(await getProgress(db, USER)).toBeNull();
    expect(await db.select().from(srsCards).where(eq(srsCards.userId, USER))).toHaveLength(0);
    expect(
      await db.select().from(studyStatsTable).where(eq(studyStatsTable.userId, USER)),
    ).toHaveLength(0);
    expect(await db.select().from(syncState).where(eq(syncState.userId, USER))).toHaveLength(0);
  });

  it('is safe to call when nothing has been synced', async () => {
    await expect(deleteProgress(db, USER)).resolves.toBeUndefined();
  });

  it('does not touch another user', async () => {
    await putProgress(db, OTHER_USER, { srsStore: { מֶלֶךְ: card() }, studyStats: stats() });

    await deleteProgress(db, USER);

    expect(await getProgress(db, OTHER_USER)).not.toBeNull();
  });
});

describe('the Today study streak', () => {
  it('reads back empty when it was never sent', async () => {
    await putProgress(db, USER, { srsStore: {}, studyStats: stats() });
    expect((await getProgress(db, USER))?.studyStreak).toEqual({ streak: 0, lastSessionDate: '' });
  });

  it('round-trips through the stats row', async () => {
    const studyStreak = { streak: 5, lastSessionDate: '2026-11-02' };
    await putProgress(db, USER, { srsStore: {}, studyStats: stats(), studyStreak });
    expect((await getProgress(db, USER))?.studyStreak).toEqual(studyStreak);
  });

  it('is not rolled back by a stale client', async () => {
    const recent = { streak: 5, lastSessionDate: '2026-11-02' };
    await putProgress(db, USER, { srsStore: {}, studyStats: stats(), studyStreak: recent });
    // A device that last studied in September, and one from before the streak existed.
    await putProgress(db, USER, {
      srsStore: {},
      studyStats: stats(),
      studyStreak: { streak: 40, lastSessionDate: '2026-09-01' },
    });
    await putProgress(db, USER, { srsStore: {}, studyStats: stats() });
    expect((await getProgress(db, USER))?.studyStreak).toEqual(recent);
  });
});

describe('an account synced before migration 0003', () => {
  // Rows written by the code before the study streak existed, with plain SQL
  // against the old schema, then migrated: the path every current user takes.
  function migratedAccount() {
    const { sqlite, db: oldDb, migrateRest } = createTestDbAt('0002');
    sqlite
      .prepare("INSERT INTO users (id, email, created_at) VALUES ('u', 'u@example.com', 0)")
      .run();
    const card = sqlite.prepare(
      'INSERT INTO srs_cards (user_id, language, word_key, interval, repetition, ease_factor, due_date, last_reviewed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    card.run('u', 'hebrew', 'מֶלֶךְ', 6, 2, 2.36, '2026-11-08', '2026-11-02');
    card.run('u', 'hebrew', 'paradigm:qal-qatal-strong:3ms', 1, 0, 1.3, '2026-11-03', '2026-11-02');
    card.run('u', 'greek', 'λόγος', 15, 4, 2.5, '2026-11-20', '2026-11-01');
    const stats = sqlite.prepare(
      'INSERT INTO study_stats (user_id, language, streak, last_streak_date, cards_studied_today, last_study_date, total_reviewed, total_correct) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    stats.run('u', 'hebrew', 4, '2026-11-02', 10, '2026-11-02', 380, 301);
    stats.run('u', 'greek', 12, '2026-11-01', 31, '2026-11-01', 4210, 3650);
    const synced = sqlite.prepare(
      'INSERT INTO sync_state (user_id, language, synced_at) VALUES (?, ?, ?)',
    );
    synced.run('u', 'hebrew', '2026-11-02T09:00:00.000Z');
    synced.run('u', 'greek', '2026-11-01T20:00:00.000Z');
    const greekBefore = sqlite.prepare("SELECT * FROM study_stats WHERE language = 'greek'").get();
    migrateRest();
    return { db: oldDb as unknown as ProgressDb, sqlite, greekBefore };
  }

  const oldStats = {
    streak: 4,
    lastStreakDate: '2026-11-02',
    cardsStudiedToday: 10,
    lastStudyDate: '2026-11-02',
    totalReviewed: 380,
    totalCorrect: 301,
  };

  it('reads back every card and stat, with an empty study streak', async () => {
    const { db } = migratedAccount();
    const progress = await getProgress(db, 'u');
    expect(Object.keys(progress?.srsStore ?? {}).sort()).toEqual(
      ['paradigm:qal-qatal-strong:3ms', 'מֶלֶךְ'].sort(),
    );
    expect(progress?.srsStore['מֶלֶךְ']).toMatchObject({ interval: 6, easeFactor: 2.36 });
    expect(progress?.studyStats).toEqual(oldStats);
    expect(progress?.studyStreak).toEqual({ streak: 0, lastSessionDate: '' });
  });

  it('loses nothing to a push from a page loaded before the update', async () => {
    const { db } = migratedAccount();
    // An old cached page: no study streak, an emptier store, older stats.
    await putProgress(db, 'u', {
      srsStore: {},
      studyStats: { ...oldStats, totalReviewed: 100, totalCorrect: 80 },
    });
    const progress = await getProgress(db, 'u');
    expect(Object.keys(progress?.srsStore ?? {})).toHaveLength(2);
    expect(progress?.studyStats).toEqual(oldStats);
  });

  it('adds the study streak on the first new push and keeps everything else', async () => {
    const { db } = migratedAccount();
    const studyStreak = { streak: 1, lastSessionDate: '2026-11-02' };
    await putProgress(db, 'u', { srsStore: {}, studyStats: oldStats, studyStreak });
    const progress = await getProgress(db, 'u');
    expect(progress?.studyStreak).toEqual(studyStreak);
    expect(Object.keys(progress?.srsStore ?? {})).toHaveLength(2);
    expect(progress?.studyStats).toEqual(oldStats);
  });

  it('never touches the same person’s greek.tools rows', async () => {
    const { db, sqlite, greekBefore } = migratedAccount();
    await putProgress(db, 'u', {
      srsStore: {},
      studyStats: oldStats,
      studyStreak: { streak: 1, lastSessionDate: '2026-11-02' },
    });
    expect(sqlite.prepare("SELECT * FROM study_stats WHERE language = 'greek'").get()).toEqual({
      ...(greekBefore as object),
      study_streak: 0,
      last_session_date: '',
    });
    expect(
      sqlite.prepare("SELECT word_key, interval FROM srs_cards WHERE language = 'greek'").all(),
    ).toEqual([{ word_key: 'λόγος', interval: 15 }]);
  });
});

function attempt(id: string, at: number, overrides: Partial<Attempt> = {}): Attempt {
  return { id, concept: 'paradigm/qal-qatal-strong:3ms', correct: true, at, ...overrides };
}

describe('ladder progress', () => {
  it('reads back empty when it was never sent', async () => {
    await putProgress(db, USER, { srsStore: {}, studyStats: stats() });
    expect((await getProgress(db, USER))?.ladderProgress).toEqual({});
  });

  it('round-trips, one row per rung', async () => {
    const ladderProgress = { 'suffix-bare-type1': 2, 'suffix-prep-le': 1 };
    await putProgress(db, USER, { srsStore: {}, studyStats: stats(), ladderProgress });
    expect((await getProgress(db, USER))?.ladderProgress).toEqual(ladderProgress);
    expect(await db.select().from(ladderProgressTable)).toHaveLength(2);
  });

  it('round-trips more rungs than one insert chunk', async () => {
    const ladderProgress = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`r${i}`, i]));
    await putProgress(db, USER, { srsStore: {}, studyStats: stats(), ladderProgress });
    expect((await getProgress(db, USER))?.ladderProgress).toEqual(ladderProgress);
  });

  it('is not rolled back by a stale client, and never closes a rung', async () => {
    await putProgress(db, USER, {
      srsStore: {},
      studyStats: stats(),
      ladderProgress: { r1: 3, r2: 2 },
    });
    // A device that saw less, and one from before the ladder synced.
    await putProgress(db, USER, {
      srsStore: {},
      studyStats: stats(),
      ladderProgress: { r1: 1, r3: 1 },
    });
    await putProgress(db, USER, { srsStore: {}, studyStats: stats() });
    expect((await getProgress(db, USER))?.ladderProgress).toEqual({ r1: 3, r2: 2, r3: 1 });
  });

  it('keeps each user’s and each app’s rungs apart', async () => {
    (db as never as ReturnType<typeof createTestDb>)
      .insert(ladderProgressTable)
      .values({ userId: USER, language: 'greek', rungId: 'r1', cleanWrites: 9 })
      .run();
    await putProgress(db, OTHER_USER, {
      srsStore: {},
      studyStats: stats(),
      ladderProgress: { r1: 5 },
    });
    await putProgress(db, USER, { srsStore: {}, studyStats: stats(), ladderProgress: { r1: 1 } });
    await deleteProgress(db, USER);

    expect(await getProgress(db, OTHER_USER)).toMatchObject({ ladderProgress: { r1: 5 } });
    expect(
      await db.select().from(ladderProgressTable).where(eq(ladderProgressTable.language, 'greek')),
    ).toEqual([{ userId: USER, language: 'greek', rungId: 'r1', cleanWrites: 9 }]);
  });
});

describe('the attempt log', () => {
  it('is empty for an account that has none', async () => {
    expect(await getAttempts(db, USER)).toEqual([]);
  });

  it('round-trips every field, and leaves absent ones absent', async () => {
    const full = attempt('a', 1, { correct: false, ms: 1840, confidence: 2 });
    const bare = attempt('b', 2);
    await appendAttempts(db, USER, [full, bare]);
    expect(await getAttempts(db, USER)).toEqual([full, bare]);
  });

  it('reads back oldest first, by time and then id', async () => {
    await appendAttempts(db, USER, [attempt('c', 5), attempt('a', 9), attempt('b', 5)]);
    expect((await getAttempts(db, USER)).map((a) => a.id)).toEqual(['b', 'c', 'a']);
  });

  it('ignores an id it already has, so a push may send one twice', async () => {
    await appendAttempts(db, USER, [attempt('a', 1)]);
    await appendAttempts(db, USER, [attempt('a', 1, { correct: false }), attempt('b', 2)]);
    expect(await getAttempts(db, USER)).toEqual([attempt('a', 1), attempt('b', 2)]);
  });

  it('writes more than one insert chunk in a request', async () => {
    const many = Array.from({ length: ATTEMPT_INSERT_CHUNK * 2 + 1 }, (_, i) =>
      attempt(`a${i}`, i),
    );
    await appendAttempts(db, USER, many);
    expect(await getAttempts(db, USER)).toHaveLength(many.length);
  });

  it('keeps only the newest MAX_ATTEMPTS, the window every device keeps', async () => {
    const many = Array.from({ length: MAX_ATTEMPTS }, (_, i) => attempt(`a${i}`, 100 + i));
    await appendAttempts(db, USER, many);
    await appendAttempts(db, USER, [attempt('older', 1), attempt('newer', 1e9)]);

    const kept = await getAttempts(db, USER);
    expect(kept).toHaveLength(MAX_ATTEMPTS);
    expect(kept[0].id).toBe('a1');
    expect(kept.at(-1)?.id).toBe('newer');
    expect(kept.some((a) => a.id === 'older')).toBe(false);
  });

  it('does nothing for an empty request', async () => {
    await expect(appendAttempts(db, USER, [])).resolves.toBeUndefined();
  });

  it('never prunes, reads or writes another user’s or greek.tools’ attempts', async () => {
    (db as never as ReturnType<typeof createTestDb>)
      .insert(attemptsTable)
      .values({ userId: USER, language: 'greek', id: 'g', concept: 'g', correct: true, at: 0 })
      .run();
    await appendAttempts(db, OTHER_USER, [attempt('theirs', 0)]);
    const many = Array.from({ length: MAX_ATTEMPTS + 1 }, (_, i) => attempt(`a${i}`, 100 + i));
    await appendAttempts(db, USER, many);

    expect(await getAttempts(db, OTHER_USER)).toEqual([attempt('theirs', 0)]);
    expect((await getAttempts(db, USER)).some((a) => a.id === 'g')).toBe(false);
    const greek = await db.select().from(attemptsTable).where(eq(attemptsTable.language, 'greek'));
    expect(greek).toHaveLength(1);

    await deleteProgress(db, USER);
    expect(await db.select().from(attemptsTable)).toHaveLength(2);
  });

  it('is not part of the progress payload', async () => {
    await appendAttempts(db, USER, [attempt('a', 1)]);
    await putProgress(db, USER, { srsStore: {}, studyStats: stats() });
    expect(await getProgress(db, USER)).not.toHaveProperty('attempts');
    expect(await getAttempts(db, USER)).toHaveLength(1);
  });
});

describe('an account synced before migration 0004', () => {
  function migratedAccount() {
    const { sqlite, db: oldDb, migrateRest } = createTestDbAt('0003');
    sqlite
      .prepare("INSERT INTO users (id, email, created_at) VALUES ('u', 'u@example.com', 0)")
      .run();
    sqlite
      .prepare(
        "INSERT INTO srs_cards (user_id, language, word_key, interval, repetition, ease_factor, due_date, last_reviewed) VALUES ('u', 'hebrew', 'מֶלֶךְ', 6, 2, 2.36, '2026-11-08', '2026-11-02')",
      )
      .run();
    sqlite
      .prepare(
        "INSERT INTO study_stats (user_id, language, streak, last_streak_date, cards_studied_today, last_study_date, total_reviewed, total_correct, study_streak, last_session_date) VALUES ('u', 'hebrew', 4, '2026-11-02', 10, '2026-11-02', 380, 301, 3, '2026-11-02')",
      )
      .run();
    sqlite
      .prepare(
        "INSERT INTO sync_state (user_id, language, synced_at) VALUES ('u', 'hebrew', '2026-11-02T09:00:00.000Z')",
      )
      .run();
    migrateRest();
    return oldDb as unknown as ProgressDb;
  }

  it('reads back with an empty ladder and an empty attempt log', async () => {
    const migrated = migratedAccount();
    const progress = await getProgress(migrated, 'u');
    expect(progress?.ladderProgress).toEqual({});
    expect(progress?.studyStreak).toEqual({ streak: 3, lastSessionDate: '2026-11-02' });
    expect(Object.keys(progress?.srsStore ?? {})).toEqual(['מֶלֶךְ']);
    expect(await getAttempts(migrated, 'u')).toEqual([]);
  });

  it('takes the first ladder and attempts and keeps everything else', async () => {
    const migrated = migratedAccount();
    await putProgress(migrated, 'u', {
      srsStore: {},
      studyStats: stats({ totalReviewed: 1 }),
      ladderProgress: { r1: 2 },
    });
    await appendAttempts(migrated, 'u', [attempt('a', 1)]);
    const progress = await getProgress(migrated, 'u');
    expect(progress?.ladderProgress).toEqual({ r1: 2 });
    expect(progress?.studyStats.totalReviewed).toBe(380);
    expect(progress?.studyStreak).toEqual({ streak: 3, lastSessionDate: '2026-11-02' });
    expect(Object.keys(progress?.srsStore ?? {})).toEqual(['מֶלֶךְ']);
    expect(await getAttempts(migrated, 'u')).toEqual([attempt('a', 1)]);
  });
});

describe('custom decks', () => {
  const deck = (over: Partial<CustomDeck> = {}): CustomDeck => ({
    id: 'deck-1',
    name: 'Genesis 1',
    wordKeys: ['אֵם', 'אָב'],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...over,
  });
  const base = { srsStore: {}, studyStats: stats() };
  const tombstone = (over: Partial<CustomDeck> = {}) =>
    deck({
      wordKeys: [],
      updatedAt: '2026-11-03T00:00:00.000Z',
      deletedAt: '2026-11-03T00:00:00.000Z',
      ...over,
    });
  const recent = () => new Date(Date.now() - 86_400_000).toISOString();
  const raw = () => db as never as ReturnType<typeof createTestDb>;

  it('reads back empty when none were sent', async () => {
    await putProgress(db, USER, base);
    expect((await getProgress(db, USER))?.customDecks).toEqual([]);
  });

  it('round-trips a deck with its words, stamps and tombstone', async () => {
    const live = deck();
    const gone = tombstone({ id: 'deck-2', name: 'Old', deletedAt: recent(), updatedAt: recent() });
    await putProgress(db, USER, { ...base, customDecks: [live, gone] });
    expect((await getProgress(db, USER))?.customDecks).toEqual([live, gone]);
  });

  it('round-trips where a deck came from, as JSON in its own column (#270)', async () => {
    const source = { book: 'GEN', startChapter: 1, startVerse: 1, endChapter: 50, endVerse: 26 };
    await putProgress(db, USER, { ...base, customDecks: [deck({ source })] });
    expect((await getProgress(db, USER))?.customDecks?.[0].source).toEqual(source);
    const [row] = raw().select().from(customDecksTable).all();
    expect(JSON.parse(row.source as string)).toEqual(source);
  });

  it('keeps a deck’s source when a page from before it pushes the deck without one', async () => {
    const source = { book: 'GEN', startChapter: 1, startVerse: 1, endChapter: 2, endVerse: 3 };
    await putProgress(db, USER, { ...base, customDecks: [deck({ source })] });
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    expect((await getProgress(db, USER))?.customDecks?.[0].source).toEqual(source);
  });

  it('stores the words as JSON in the existing column', async () => {
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    const [row] = raw().select().from(customDecksTable).all();
    expect(JSON.parse(row.wordKeys)).toEqual(['אֵם', 'אָב']);
    expect(row).toMatchObject({ language: 'hebrew', userId: USER, deletedAt: null });
  });

  it('round-trips more decks than one insert chunk', async () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      deck({ id: `d${String(i).padStart(2, '0')}`, name: `Deck ${i}` }),
    );
    await putProgress(db, USER, { ...base, customDecks: many });
    expect((await getProgress(db, USER))?.customDecks).toHaveLength(30);
  });

  it('merges with what is stored: a deck from another device is not lost', async () => {
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    await putProgress(db, USER, { ...base, customDecks: [deck({ id: 'deck-2', name: 'Two' })] });
    const ids = (await getProgress(db, USER))?.customDecks?.map((d) => d.id).sort();
    expect(ids).toEqual(['deck-1', 'deck-2']);
  });

  it('keeps a deck deleted when a stale client pushes it back', async () => {
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    await putProgress(db, USER, {
      ...base,
      customDecks: [tombstone({ deletedAt: recent(), updatedAt: recent() })],
    });
    // A device that was offline holds the deck as it was.
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    const [only] = (await getProgress(db, USER))?.customDecks ?? [];
    expect(only.deletedAt).toBeDefined();
    expect(only.wordKeys).toEqual([]);
  });

  it('accepts a newer edit and ignores an older one', async () => {
    await putProgress(db, USER, {
      ...base,
      customDecks: [deck({ name: 'New', updatedAt: '2026-11-04T00:00:00.000Z' })],
    });
    await putProgress(db, USER, { ...base, customDecks: [deck({ name: 'Old' })] });
    expect((await getProgress(db, USER))?.customDecks?.[0].name).toBe('New');
  });

  it('keeps decks when a page from before decks synced pushes without them', async () => {
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    await putProgress(db, USER, base);
    expect((await getProgress(db, USER))?.customDecks).toHaveLength(1);
  });

  it('drops a tombstone older than the TTL', async () => {
    const old = new Date(Date.now() - (TOMBSTONE_TTL_DAYS + 1) * 86_400_000).toISOString();
    await putProgress(db, USER, {
      ...base,
      customDecks: [tombstone({ deletedAt: old, updatedAt: old }), deck({ id: 'live' })],
    });
    expect((await getProgress(db, USER))?.customDecks?.map((d) => d.id)).toEqual(['live']);
  });

  it('survives deleteProgress: decks are the student’s own work, not progress', async () => {
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    await deleteProgress(db, USER);
    await putProgress(db, USER, base);
    expect((await getProgress(db, USER))?.customDecks).toHaveLength(1);
  });

  it('keeps each user’s decks apart', async () => {
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    await putProgress(db, OTHER_USER, base);
    expect((await getProgress(db, OTHER_USER))?.customDecks).toEqual([]);
  });

  it('never reads or writes greek.tools’ decks', async () => {
    raw()
      .insert(customDecksTable)
      .values({
        id: 'greek-deck',
        userId: USER,
        language: 'greek',
        name: 'John 1',
        wordKeys: '["λόγος"]',
        createdAt: '2026-09-01T00:00:00.000Z',
      })
      .run();
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    expect((await getProgress(db, USER))?.customDecks?.map((d) => d.id)).toEqual(['deck-1']);
    const greek = raw()
      .select()
      .from(customDecksTable)
      .all()
      .filter((r) => r.language === 'greek');
    expect(greek).toEqual([
      expect.objectContaining({ id: 'greek-deck', name: 'John 1', updatedAt: '', deletedAt: null }),
    ]);
  });

  it('skips a stored row that is not a deck instead of failing the sync', async () => {
    await putProgress(db, USER, { ...base, customDecks: [deck()] });
    raw()
      .insert(customDecksTable)
      .values({
        id: 'broken',
        userId: USER,
        language: 'hebrew',
        name: 'x'.repeat(200),
        wordKeys: '[]',
        createdAt: '2026-09-01T00:00:00.000Z',
      })
      .run();
    expect((await getProgress(db, USER))?.customDecks?.map((d) => d.id)).toEqual(['deck-1']);
  });

  it('reads a bad word list as no words', async () => {
    await putProgress(db, USER, base);
    raw()
      .insert(customDecksTable)
      .values({
        id: 'bad-json',
        userId: USER,
        language: 'hebrew',
        name: 'Bad JSON',
        wordKeys: '{not json',
        createdAt: '2026-09-01T00:00:00.000Z',
      })
      .run();
    expect((await getProgress(db, USER))?.customDecks).toMatchObject([
      { id: 'bad-json', wordKeys: [] },
    ]);
  });
});

describe('an account with a greek deck written before migration 0005', () => {
  it('reads hebrew decks as empty and never alters the greek row', async () => {
    const { sqlite, db: oldDb, migrateRest } = createTestDbAt('0004');
    sqlite
      .prepare("INSERT INTO users (id, email, created_at) VALUES ('u', 'u@example.com', 0)")
      .run();
    sqlite
      .prepare(
        "INSERT INTO custom_decks (id, user_id, language, name, word_keys, created_at) VALUES ('g', 'u', 'greek', 'John 1', '[\"λόγος\"]', '2026-09-01')",
      )
      .run();
    sqlite
      .prepare(
        "INSERT INTO sync_state (user_id, language, synced_at) VALUES ('u', 'hebrew', '2026-11-02T09:00:00.000Z')",
      )
      .run();
    migrateRest();
    const migrated = oldDb as unknown as ProgressDb;
    expect((await getProgress(migrated, 'u'))?.customDecks).toEqual([]);
    await putProgress(migrated, 'u', {
      srsStore: {},
      studyStats: stats(),
      customDecks: [
        {
          id: 'h',
          name: 'Mine',
          wordKeys: ['אָב'],
          createdAt: '2026-11-01T00:00:00.000Z',
          updatedAt: '2026-11-01T00:00:00.000Z',
        },
      ],
    });
    expect(sqlite.prepare("SELECT * FROM custom_decks WHERE language = 'greek'").all()).toEqual([
      {
        id: 'g',
        user_id: 'u',
        language: 'greek',
        name: 'John 1',
        word_keys: '["λόγος"]',
        created_at: '2026-09-01',
        updated_at: '',
        deleted_at: null,
        source: null,
      },
    ]);
  });
});

describe('focus passages', () => {
  const passage = (over: Partial<FocusPassage> = {}): FocusPassage => ({
    id: 'p-1',
    book: 'GEN',
    startChapter: 1,
    startVerse: 1,
    endChapter: 1,
    endVerse: 5,
    label: 'Creation',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...over,
  });
  const base = { srsStore: {}, studyStats: stats() };
  const { label: _label, ...unnamed } = passage();
  const tombstone = (over: Partial<FocusPassage> = {}): FocusPassage => ({
    ...unnamed,
    updatedAt: '2026-11-03T00:00:00.000Z',
    deletedAt: '2026-11-03T00:00:00.000Z',
    ...over,
  });
  const recent = () => new Date(Date.now() - 86_400_000).toISOString();
  const raw = () => db as never as ReturnType<typeof createTestDb>;

  it('reads back empty when none were sent', async () => {
    await putProgress(db, USER, base);
    expect((await getProgress(db, USER))?.focusPassages).toEqual([]);
  });

  it('round-trips a passage with its range, name, stamps and tombstone', async () => {
    const live = passage();
    const gone = tombstone({ id: 'p-2', deletedAt: recent(), updatedAt: recent() });
    await putProgress(db, USER, { ...base, focusPassages: [live, gone] });
    expect((await getProgress(db, USER))?.focusPassages).toEqual([live, gone]);
  });

  it('stores a passage in the shared table as hebrew', async () => {
    await putProgress(db, USER, { ...base, focusPassages: [passage()] });
    const [row] = raw().select().from(focusPassagesTable).all();
    expect(row).toMatchObject({
      language: 'hebrew',
      userId: USER,
      book: 'GEN',
      startChapter: 1,
      endVerse: 5,
      label: 'Creation',
      deletedAt: null,
    });
  });

  it('keeps a passage with no name as having none', async () => {
    await putProgress(db, USER, { ...base, focusPassages: [unnamed] });
    expect((await getProgress(db, USER))?.focusPassages?.[0].label).toBeUndefined();
  });

  it('round-trips more passages than one insert chunk', async () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      passage({ id: `p${String(i).padStart(2, '0')}` }),
    );
    await putProgress(db, USER, { ...base, focusPassages: many });
    expect((await getProgress(db, USER))?.focusPassages).toHaveLength(30);
  });

  it('merges with what is stored: a passage from another device is not lost', async () => {
    await putProgress(db, USER, { ...base, focusPassages: [passage()] });
    await putProgress(db, USER, { ...base, focusPassages: [passage({ id: 'p-2' })] });
    const ids = (await getProgress(db, USER))?.focusPassages?.map((p) => p.id).sort();
    expect(ids).toEqual(['p-1', 'p-2']);
  });

  it('keeps a passage deleted when a stale client pushes it back', async () => {
    await putProgress(db, USER, { ...base, focusPassages: [passage()] });
    await putProgress(db, USER, {
      ...base,
      focusPassages: [tombstone({ deletedAt: recent(), updatedAt: recent() })],
    });
    await putProgress(db, USER, { ...base, focusPassages: [passage()] });
    const [only] = (await getProgress(db, USER))?.focusPassages ?? [];
    expect(only.deletedAt).toBeDefined();
    expect(only.label).toBeUndefined();
  });

  it('accepts a newer rename and ignores an older one', async () => {
    await putProgress(db, USER, {
      ...base,
      focusPassages: [passage({ label: 'New', updatedAt: '2026-11-04T00:00:00.000Z' })],
    });
    await putProgress(db, USER, { ...base, focusPassages: [passage({ label: 'Old' })] });
    expect((await getProgress(db, USER))?.focusPassages?.[0].label).toBe('New');
  });

  it('keeps passages when a page from before passages synced pushes without them', async () => {
    await putProgress(db, USER, { ...base, focusPassages: [passage()] });
    await putProgress(db, USER, base);
    expect((await getProgress(db, USER))?.focusPassages).toHaveLength(1);
  });

  it('drops a tombstone older than the TTL', async () => {
    const old = new Date(Date.now() - (TOMBSTONE_TTL_DAYS + 1) * 86_400_000).toISOString();
    await putProgress(db, USER, {
      ...base,
      focusPassages: [tombstone({ deletedAt: old, updatedAt: old }), passage({ id: 'live' })],
    });
    expect((await getProgress(db, USER))?.focusPassages?.map((p) => p.id)).toEqual(['live']);
  });

  it('survives deleteProgress: passages are the student’s own choice, not progress', async () => {
    await putProgress(db, USER, { ...base, focusPassages: [passage()] });
    await deleteProgress(db, USER);
    await putProgress(db, USER, base);
    expect((await getProgress(db, USER))?.focusPassages).toHaveLength(1);
  });

  it('keeps each user’s passages apart', async () => {
    await putProgress(db, USER, { ...base, focusPassages: [passage()] });
    await putProgress(db, OTHER_USER, base);
    expect((await getProgress(db, OTHER_USER))?.focusPassages).toEqual([]);
  });

  it('never reads or writes greek.tools’ passages, which share the table', async () => {
    raw()
      .insert(focusPassagesTable)
      .values({
        id: 'greek-passage',
        userId: USER,
        book: 'REV',
        startChapter: 1,
        startVerse: 1,
        endChapter: 1,
        endVerse: 11,
        createdAt: '2026-09-01T00:00:00.000Z',
      })
      .run();
    await putProgress(db, USER, { ...base, focusPassages: [passage()] });
    expect((await getProgress(db, USER))?.focusPassages?.map((p) => p.id)).toEqual(['p-1']);
    await deleteProgress(db, USER);
    const greek = raw()
      .select()
      .from(focusPassagesTable)
      .all()
      .filter((r) => r.language === 'greek');
    expect(greek).toEqual([
      expect.objectContaining({ id: 'greek-passage', book: 'REV', updatedAt: '', deletedAt: null }),
    ]);
  });

  it('skips a stored row that is not a passage instead of failing the sync', async () => {
    await putProgress(db, USER, { ...base, focusPassages: [passage()] });
    raw()
      .insert(focusPassagesTable)
      .values({
        id: 'broken',
        userId: USER,
        language: 'hebrew',
        book: 'GEN',
        startChapter: 9,
        startVerse: 1,
        endChapter: 1,
        endVerse: 1,
        createdAt: '2026-09-01T00:00:00.000Z',
      })
      .run();
    expect((await getProgress(db, USER))?.focusPassages?.map((p) => p.id)).toEqual(['p-1']);
  });
});

describe('an account with a greek passage written before migration 0006', () => {
  it('reads hebrew passages as empty and never alters the greek row', async () => {
    const { sqlite, db: oldDb, migrateRest } = createTestDbAt('0005');
    sqlite
      .prepare("INSERT INTO users (id, email, created_at) VALUES ('u', 'u@example.com', 0)")
      .run();
    sqlite
      .prepare(
        "INSERT INTO focus_passages (user_id, id, label, book, start_chapter, start_verse, end_chapter, end_verse, created_at) VALUES ('u', 'g', 'Prologue', 'JHN', 1, 1, 1, 18, '2026-09-02')",
      )
      .run();
    sqlite
      .prepare(
        "INSERT INTO sync_state (user_id, language, synced_at) VALUES ('u', 'hebrew', '2026-11-02T09:00:00.000Z')",
      )
      .run();
    migrateRest();
    const migrated = oldDb as unknown as ProgressDb;
    expect((await getProgress(migrated, 'u'))?.focusPassages).toEqual([]);
    await putProgress(migrated, 'u', {
      srsStore: {},
      studyStats: stats(),
      focusPassages: [
        {
          id: 'h',
          book: 'GEN',
          startChapter: 1,
          startVerse: 1,
          endChapter: 1,
          endVerse: 5,
          createdAt: '2026-11-01T00:00:00.000Z',
          updatedAt: '2026-11-01T00:00:00.000Z',
        },
      ],
    });
    expect(sqlite.prepare("SELECT * FROM focus_passages WHERE language = 'greek'").all()).toEqual([
      {
        user_id: 'u',
        id: 'g',
        label: 'Prologue',
        book: 'JHN',
        start_chapter: 1,
        start_verse: 1,
        end_chapter: 1,
        end_verse: 18,
        created_at: '2026-09-02',
        language: 'greek',
        updated_at: '',
        deleted_at: null,
      },
    ]);
  });
});

describe('reader settings (#290)', () => {
  const at = (stamp: string, over: Partial<ReaderPrefs> = {}): ReaderPrefs => ({
    ...readerSettings.defaults,
    ...over,
    updatedAt: stamp,
  });
  const base = { srsStore: {}, studyStats: stats() };

  it('reads back absent when none were sent, and writes no row for them', async () => {
    await putProgress(db, USER, base);
    expect((await getProgress(db, USER))?.readerSettings).toBeUndefined();
    expect(await db.select().from(readerSettingsTable)).toEqual([]);
  });

  it('round-trips the switches and the notices seen', async () => {
    const sent = {
      ...at('2026-11-28T10:00:00.000Z', { cantillation: false, popupFrequency: false }),
      notices: { 'settings-moved': '2026-11-28T09:00:00.000Z' },
    };
    await putProgress(db, USER, { ...base, readerSettings: sent });
    expect((await getProgress(db, USER))?.readerSettings).toEqual(sent);
  });

  it('keeps the later edit when a stale device pushes an older one', async () => {
    const newer = at('2026-11-28T10:00:00.000Z', { glosses: true });
    await putProgress(db, USER, { ...base, readerSettings: newer });
    await putProgress(db, USER, {
      ...base,
      readerSettings: at('2026-11-20T00:00:00.000Z', { popupGloss: false }),
    });
    expect((await getProgress(db, USER))?.readerSettings).toEqual(newer);
  });

  it('keeps a notice seen elsewhere when a push carries only switches, and the reverse', async () => {
    const seen = readerSettings.markNotice(
      readerSettings.defaults,
      'settings-moved',
      new Date('2026-11-27T00:00:00.000Z'),
    );
    await putProgress(db, USER, { ...base, readerSettings: seen });
    const chosen = at('2026-11-28T00:00:00.000Z', { studied: false });
    await putProgress(db, USER, { ...base, readerSettings: chosen });
    expect((await getProgress(db, USER))?.readerSettings).toEqual({
      ...chosen,
      notices: { 'settings-moved': '2026-11-27T00:00:00.000Z' },
    });
  });

  it('survives the account reset, which is not about settings', async () => {
    const chosen = at('2026-11-28T00:00:00.000Z', { cantillation: false });
    await putProgress(db, USER, { ...base, readerSettings: chosen });
    await deleteProgress(db, USER);
    expect(await getProgress(db, USER)).toBeNull();
    // The reset's own push brings the sync record back, and the settings with it.
    await putProgress(db, USER, base);
    expect((await getProgress(db, USER))?.readerSettings).toEqual(chosen);
  });

  it('keeps hebrew.tools’ row apart from greek.tools’ in the same table', async () => {
    (db as never as ReturnType<typeof createTestDb>)
      .insert(readerSettingsTable)
      .values({
        userId: USER,
        language: 'greek',
        settings: JSON.stringify({ glosses: true, updatedAt: '2026-11-01T00:00:00.000Z' }),
        updatedAt: '2026-11-01T00:00:00.000Z',
      })
      .run();
    await putProgress(db, USER, {
      ...base,
      readerSettings: at('2026-11-28T00:00:00.000Z', { glosses: false }),
    });
    await deleteProgress(db, USER);
    const rows = await db.select().from(readerSettingsTable);
    expect(rows.map((r) => r.language).sort()).toEqual(['greek', 'hebrew']);
    expect(rows.find((r) => r.language === 'greek')?.settings).toContain('"glosses":true');
  });

  it('reads a row that no longer parses as none, without failing the sync', async () => {
    await putProgress(db, USER, base);
    (db as never as ReturnType<typeof createTestDb>)
      .insert(readerSettingsTable)
      .values({ userId: USER, language: 'hebrew', settings: '{not json', updatedAt: '' })
      .run();
    expect((await getProgress(db, USER))?.readerSettings).toBeUndefined();
  });
});
