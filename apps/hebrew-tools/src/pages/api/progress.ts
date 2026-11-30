import { createDb } from '@tools/db';
import { parseDeckList } from '@tools/shared/custom-decks';
import { parsePassageList } from '@tools/shared/focus-passages';
import { isLadderProgress } from '@tools/shared/ladder';
import { parseStudyStreak } from '@tools/shared/study-streak';
import type { APIRoute } from 'astro';
import { deleteProgress, getProgress, putProgress } from '../../lib/progress-store';
import { readerSettings as readerSettingsStore } from '../../lib/reader-settings';
import type { ProgressPayload } from '../../lib/sync-types';

export const prerender = false;

/** Reject request bodies larger than this (decoded bytes). */
export const MAX_BODY_BYTES = 512 * 1024;

/** The ladder has a handful of rungs; these bounds only stop a hostile body. */
export const MAX_RUNGS = 200;
export const MAX_RUNG_ID_LENGTH = 100;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Same response for missing and expired sessions — do not leak which.
const unauthorized = () => json({ error: 'Unauthorized' }, 401);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const STATS_NUMBER_FIELDS = [
  'streak',
  'cardsStudiedToday',
  'totalReviewed',
  'totalCorrect',
] as const;
const STATS_STRING_FIELDS = ['lastStreakDate', 'lastStudyDate'] as const;

/**
 * Validate every field before anything reaches the database. The payload is
 * user-controlled and lands in typed columns, so a wrong type here is a 500 at
 * best. Returns null on any violation; the caller turns that into a 400.
 */
type ValidatedKey =
  | 'srsStore'
  | 'studyStats'
  | 'studyStreak'
  | 'ladderProgress'
  | 'customDecks'
  | 'focusPassages'
  | 'readerSettings';

function validatePayload(body: unknown): Pick<ProgressPayload, ValidatedKey> | null {
  if (!isRecord(body)) return null;

  const { srsStore, studyStats } = body;
  if (!isRecord(srsStore)) return null;

  // Optional: a page loaded before the Today session shipped does not send it.
  let studyStreak: ProgressPayload['studyStreak'];
  if (body.studyStreak !== undefined) {
    const parsed = parseStudyStreak(body.studyStreak);
    if (!parsed) return null;
    studyStreak = parsed;
  }

  // Optional too, for the same reason.
  const { ladderProgress } = body;
  if (ladderProgress !== undefined) {
    if (!isLadderProgress(ladderProgress)) return null;
    const rungs = Object.keys(ladderProgress);
    if (rungs.length > MAX_RUNGS) return null;
    if (rungs.some((id) => id.length === 0 || id.length > MAX_RUNG_ID_LENGTH)) return null;
  }

  // Optional too. All or nothing: one malformed deck rejects the request, so a
  // partial list is never written over the account's.
  let customDecks: ProgressPayload['customDecks'];
  if (body.customDecks !== undefined) {
    const parsed = parseDeckList(body.customDecks);
    if (!parsed) return null;
    customDecks = parsed;
  }

  // Focus passages (#226): optional, all or nothing, like decks.
  let focusPassages: ProgressPayload['focusPassages'];
  if (body.focusPassages !== undefined) {
    const parsed = parsePassageList(body.focusPassages);
    if (!parsed) return null;
    focusPassages = parsed;
  }

  // Reader settings (#290): optional. An unknown switch is dropped and a
  // missing one read as its default; a wrong-typed one rejects the request.
  let readerSettings: ProgressPayload['readerSettings'];
  if (body.readerSettings !== undefined) {
    const parsed = readerSettingsStore.parse(body.readerSettings);
    if (!parsed) return null;
    readerSettings = parsed;
  }

  if (!isRecord(studyStats)) return null;
  if (STATS_NUMBER_FIELDS.some((f) => typeof studyStats[f] !== 'number')) return null;
  if (STATS_STRING_FIELDS.some((f) => typeof studyStats[f] !== 'string')) return null;

  for (const card of Object.values(srsStore)) {
    if (!isRecord(card)) return null;
    if (
      typeof card.interval !== 'number' ||
      typeof card.repetition !== 'number' ||
      typeof card.easeFactor !== 'number' ||
      typeof card.dueDate !== 'string' ||
      typeof card.lastReviewed !== 'string'
    ) {
      return null;
    }
  }

  // Every field above has been checked at runtime; the cast is what carries
  // that knowledge into the type system. Widen through `unknown` because the
  // validated records are structurally opaque to TypeScript.
  return {
    srsStore,
    studyStats,
    studyStreak,
    ladderProgress,
    customDecks,
    focusPassages,
    readerSettings,
  } as unknown as Pick<ProgressPayload, ValidatedKey>;
}

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return unauthorized();
  const db = createDb(locals.runtime.env.DB);
  const data = await getProgress(db, locals.user.id);
  return json({ data });
};

export const PUT: APIRoute = async ({ locals, request }) => {
  if (!locals.user) return unauthorized();

  // Read as text and parse manually: keepalive pushes from the client may not
  // carry an application/json content type, and we need the real byte size.
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    return json({ error: 'Payload too large' }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const payload = validatePayload(body);
  if (!payload) return json({ error: 'Invalid payload' }, 400);

  const db = createDb(locals.runtime.env.DB);
  const syncedAt = await putProgress(db, locals.user.id, payload);
  return json({ syncedAt });
};

export const DELETE: APIRoute = async ({ locals }) => {
  if (!locals.user) return unauthorized();
  const db = createDb(locals.runtime.env.DB);
  await deleteProgress(db, locals.user.id);
  return json({ ok: true });
};
