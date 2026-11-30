import { createDb } from '@tools/db';
import { parseDeckList } from '@tools/shared/custom-decks';
import { isLadderProgress } from '@tools/shared/ladder';
import { parseStudyStreak } from '@tools/shared/study-streak';
import type { APIRoute } from 'astro';
import { deleteProgress, getProgress, putProgress } from '../../lib/progress-store';
import { readerSettings as readerSettingsStore } from '../../lib/reader-settings';
import type { ProgressPayload } from '../../lib/sync-types';

export const prerender = false;

/** Reject request bodies larger than this (decoded bytes). */
export const MAX_BODY_BYTES = 512 * 1024;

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

/** The ladder has a couple of dozen rungs; these bounds only stop a hostile body. */
const MAX_RUNGS = 200;
const MAX_RUNG_ID_LENGTH = 80;

const STATS_NUMBER_FIELDS = [
  'streak',
  'cardsStudiedToday',
  'totalReviewed',
  'totalCorrect',
] as const;
const STATS_STRING_FIELDS = ['lastStreakDate', 'lastStudyDate'] as const;

function validatePayload(
  body: unknown,
): Pick<
  ProgressPayload,
  | 'srsStore'
  | 'studyStats'
  | 'studyStreak'
  | 'customDecks'
  | 'focusPassages'
  | 'parseHistory'
  | 'ladderProgress'
  | 'readerSettings'
> | null {
  if (!isRecord(body)) return null;

  const { srsStore, studyStats, customDecks, focusPassages, parseHistory } = body;
  if (!isRecord(srsStore)) return null;

  // Optional: a page loaded before the Today session shipped does not send it.
  if (body.studyStreak !== undefined && !parseStudyStreak(body.studyStreak)) return null;

  if (!isRecord(studyStats)) return null;
  if (STATS_NUMBER_FIELDS.some((f) => typeof studyStats[f] !== 'number')) return null;
  if (STATS_STRING_FIELDS.some((f) => typeof studyStats[f] !== 'string')) return null;

  // The shared deck rules (#242): tombstones, update stamps and sources.
  const decks = parseDeckList(customDecks);
  if (decks === null) return null;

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

  // focusPassages defaults to [] for old clients that predate this field.
  const passages = Array.isArray(focusPassages) ? focusPassages : [];
  for (const p of passages) {
    if (!isRecord(p)) return null;
    if (typeof p.id !== 'string' || typeof p.book !== 'string') return null;
    if (
      typeof p.startChapter !== 'number' ||
      typeof p.startVerse !== 'number' ||
      typeof p.endChapter !== 'number' ||
      typeof p.endVerse !== 'number'
    ) {
      return null;
    }
    if (typeof p.createdAt !== 'string') return null;
    if (p.label !== undefined && p.label !== null && typeof p.label !== 'string') return null;
  }

  // parseHistory defaults to {} for old clients that predate this field.
  const history = isRecord(parseHistory) ? parseHistory : {};
  for (const entry of Object.values(history)) {
    if (!isRecord(entry)) return null;
    if (typeof entry.correct !== 'number' || typeof entry.total !== 'number') return null;
  }

  // Optional too, for the same reason: a page loaded before the ladder shipped
  // does not send it, and the server then leaves the account's rungs alone.
  const { ladderProgress } = body;
  if (ladderProgress !== undefined) {
    if (!isLadderProgress(ladderProgress)) return null;
    const rungs = Object.keys(ladderProgress);
    if (rungs.length > MAX_RUNGS) return null;
    if (rungs.some((id) => id.length === 0 || id.length > MAX_RUNG_ID_LENGTH)) return null;
  }

  // Reader settings (#290): optional. An unknown switch is dropped and a
  // missing one read as its default; a wrong-typed one rejects the request.
  let readerSettings: ProgressPayload['readerSettings'];
  if (body.readerSettings !== undefined) {
    const parsed = readerSettingsStore.parse(body.readerSettings);
    if (!parsed) return null;
    readerSettings = parsed;
  }

  return {
    ...(body as object),
    readerSettings,
    customDecks: decks,
    focusPassages: passages,
    parseHistory: history,
  } as Pick<
    ProgressPayload,
    | 'srsStore'
    | 'studyStats'
    | 'studyStreak'
    | 'customDecks'
    | 'focusPassages'
    | 'parseHistory'
    | 'ladderProgress'
    | 'readerSettings'
  >;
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
