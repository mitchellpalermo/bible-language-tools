// What a reader shows: the text's own aids, and the lines of the word popup
// (#290).
//
// Both apps' readers (`/reader`, Daily Verse, focus passage reading) draw a
// word popup with a gloss, a parse and a frequency, and a student can turn
// each of those off. Each app adds its own text switches (greek.tools' gloss
// line; hebrew.tools' cantillation, studied-word underline and gloss line), so
// the settings shape is the shared popup fields plus a set the app passes in.
//
// Unlike the flashcard display settings, these SYNC to a signed-in account.
// The merge is the whole object, the later `updatedAt` wins, as a custom deck
// does. Every switch flip stamps `updatedAt`. A browser that has never changed
// a setting has no stamp and always loses, which is what lets a student signing
// in on a new browser take the account's settings instead of overwriting them
// with defaults. Unstamped settings never leave the browser at all (see
// `syncableReaderSettings`), so two unstamped copies never meet.
//
// Notices (the one-time "Settings moved here" tip) travel in the same object
// but merge on their own: a notice seen on either side stays seen, and marking
// one seen does not stamp `updatedAt`, so dismissing a tip can never make this
// browser's switches beat a newer choice made on another device.
//
// Settings are not progress: the account reset and "Start fresh" leave them
// alone, on the server and in the browser.

/** The popup lines every app's word popup can hide. */
export interface PopupSettings {
  /** The parse (greek: the MorphGNT parse; hebrew: each morpheme's parse and the stem). */
  popupParsing: boolean;
  /** The gloss (hebrew: and the stem senses, which are meaning too). */
  popupGloss: boolean;
  /** "N× in GNT" / "N× in the Hebrew Bible". */
  popupFrequency: boolean;
}

/**
 * An app's text switches, which sit beside the popup's: every field a boolean.
 * Written as a self-referencing constraint rather than an index signature, so
 * an app's interface fits it and `updatedAt` can still be a string beside it.
 */
export type ReaderSwitches<T = Record<string, boolean>> = { [K in keyof T]: boolean };

/**
 * The stored settings. `updatedAt` is the time of the last switch flip, an ISO
 * timestamp, and is absent until the student changes something.
 */
export type ReaderSettings<T extends ReaderSwitches<T> = Record<string, boolean>> = T &
  PopupSettings & { updatedAt?: string; notices?: ReaderNotices };

/** One-time notices the student has seen, by id, with when they were first seen. */
export type ReaderNotices = Record<string, string>;

/** Most notices kept, so a request body cannot grow the row without bound. */
const MAX_NOTICES = 20;
const MAX_NOTICE_ID = 40;

function isStamp(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_STAMP_LENGTH;
}

/** The well-formed notices in `raw`, or null when there are none. */
function readNotices(raw: unknown): ReaderNotices | null {
  if (!isRecord(raw)) return null;
  const out: ReaderNotices = {};
  for (const [id, at] of Object.entries(raw).slice(0, MAX_NOTICES)) {
    if (id.length > 0 && id.length <= MAX_NOTICE_ID && isStamp(at)) out[id] = at;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Both sides' notices; where both saw one, the earlier sighting. */
function mergeNotices(a?: ReaderNotices, b?: ReaderNotices): ReaderNotices | undefined {
  const out: ReaderNotices = { ...a };
  for (const [id, at] of Object.entries(b ?? {})) {
    if (!out[id] || at < out[id]) out[id] = at;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * All on: that is what both popups showed before the switches existed, so no
 * student sees a change until they choose one.
 */
export const DEFAULT_POPUP_SETTINGS: PopupSettings = {
  popupParsing: true,
  popupGloss: true,
  popupFrequency: true,
};

/**
 * The popup's three switches, picked out of an app's settings. Each word popup
 * takes these alone, so it never sees the app's text switches.
 */
export function popupSettingsOf(settings: PopupSettings): PopupSettings {
  return {
    popupParsing: settings.popupParsing,
    popupGloss: settings.popupGloss,
    popupFrequency: settings.popupFrequency,
  };
}

/** Longest `updatedAt` accepted from storage or a request body. An ISO string is 24. */
const MAX_STAMP_LENGTH = 40;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Bind the settings to one app's storage key and text switches.
 *
 * Load and save swallow their errors: a full, disabled or unavailable
 * localStorage must never interrupt reading over a display preference.
 */
export function createReaderSettings<T extends ReaderSwitches<T>>(
  storageKey: string,
  textDefaults: T,
) {
  type S = ReaderSettings<T>;
  const defaults = { ...textDefaults, ...DEFAULT_POPUP_SETTINGS } as S;
  const keys = Object.keys(defaults) as (keyof T | keyof PopupSettings)[];

  /**
   * Coerce anything read back from storage into usable settings. A missing or
   * wrong-typed field reads as its default, so a switch added later changes
   * nothing for an existing student; unknown fields are dropped.
   */
  function normalize(raw: unknown): S {
    const input = isRecord(raw) ? raw : {};
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      const value = input[key as string];
      out[key as string] = typeof value === 'boolean' ? value : defaults[key as keyof S];
    }
    if (isStamp(input.updatedAt)) out.updatedAt = input.updatedAt;
    const notices = readNotices(input.notices);
    if (notices) out.notices = notices;
    return out as S;
  }

  /**
   * Strict reading for a request body: null when it is not an object, or a
   * known switch is not a boolean, or `updatedAt` is not a short string. Unknown
   * fields are dropped and missing ones read as defaults, so a page a release
   * behind can still push.
   */
  function parse(raw: unknown): S | null {
    if (!isRecord(raw)) return null;
    for (const key of keys) {
      const value = raw[key as string];
      if (value !== undefined && typeof value !== 'boolean') return null;
    }
    const stamp = raw.updatedAt;
    if (stamp !== undefined && (typeof stamp !== 'string' || stamp.length > MAX_STAMP_LENGTH)) {
      return null;
    }
    if (raw.notices !== undefined && !isRecord(raw.notices)) return null;
    return normalize(raw);
  }

  function load(): S {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return { ...defaults };
      return normalize(JSON.parse(raw));
    } catch {
      return { ...defaults };
    }
  }

  function save(settings: S): void {
    try {
      localStorage.setItem(storageKey, JSON.stringify(settings));
    } catch {
      // See above.
    }
  }

  /** Flip one switch and stamp the change, so it wins the next merge. */
  function toggle(settings: S, key: keyof T | keyof PopupSettings, now: Date = new Date()): S {
    return { ...settings, [key]: !settings[key as keyof S], updatedAt: now.toISOString() };
  }

  /**
   * Record a notice as seen. Leaves `updatedAt` alone: seeing a tip is not a
   * choice about what the reader shows.
   */
  function markNotice(settings: S, id: string, now: Date = new Date()): S {
    if (settings.notices?.[id]) return settings;
    return { ...settings, notices: { ...settings.notices, [id]: now.toISOString() } };
  }

  return { storageKey, defaults, keys, normalize, parse, load, save, toggle, markNotice };
}

export type ReaderSettingsStore<T extends ReaderSwitches<T>> = ReturnType<
  typeof createReaderSettings<T>
>;

/** A stable string for a tie-break: the fields in key order. */
function canonical(settings: Record<string, unknown>): string {
  return JSON.stringify(
    Object.keys(settings)
      .sort()
      .map((k) => [k, settings[k]]),
  );
}

/**
 * The switches as a whole object, the later `updatedAt` wins; the notices are
 * the union of both sides'.
 *
 * Absent loses to anything, and an unstamped copy loses to a stamped one.
 * Between two stamped copies it is symmetric, ties included (by content, so the
 * tie cannot depend on which side ran the merge). Between two unstamped copies
 * `local` keeps its switches: an unstamped copy from elsewhere only ever
 * travelled to carry a notice, and its switches were never a choice.
 */
export function mergeReaderSettings<S extends { updatedAt?: string; notices?: ReaderNotices }>(
  local: S | undefined,
  remote: S | undefined,
): S | undefined {
  if (!local) return remote;
  if (!remote) return local;
  const tl = local.updatedAt ?? '';
  const tr = remote.updatedAt ?? '';
  let winner: S;
  if (tl !== tr) winner = tl > tr ? local : remote;
  else if (!tl) winner = local;
  else winner = canonical(local) >= canonical(remote) ? local : remote;

  const notices = mergeNotices(local.notices, remote.notices);
  const sameNotices = JSON.stringify(notices) === JSON.stringify(winner.notices);
  if (sameNotices) return winner;
  const { notices: _drop, ...rest } = winner;
  return (notices ? { ...rest, notices } : rest) as S;
}

/**
 * What a device sends: its settings once the student has changed one or seen a
 * notice, and nothing before. An unstamped copy is defaults (or, on hebrew.tools, choices
 * made before the switches synced); sending it could only lose, or, with no
 * account copy yet, plant an unstamped object for another unstamped device to
 * tie with.
 */
export function syncableReaderSettings<S extends { updatedAt?: string; notices?: ReaderNotices }>(
  settings: S,
): S | undefined {
  const hasNotice = settings.notices && Object.keys(settings.notices).length > 0;
  return settings.updatedAt || hasNotice ? settings : undefined;
}

// ─── One-time notices ────────────────────────────────────────────────────────

/** Visits a notice is shown on before it counts as seen without a tap. */
export const NOTICE_SHOWS = 3;

/** What this browser knows about one notice. Never synced; the seen mark is. */
export interface NoticeVisits {
  /** Decided once, on the first visit after the notice shipped. */
  eligible: boolean;
  /** Visits it has been shown on. */
  shows: number;
}

/**
 * One reader visit's decision for a notice not yet seen. The first visit
 * after it ships decides, once, whether this browser is a returning one (the
 * app says what that means: an earlier visit or saved settings); a new reader
 * never saw what moved and is never told. An eligible browser sees it on
 * `NOTICE_SHOWS` visits, and the last of them marks it seen.
 */
export function noticeVisit(
  prev: NoticeVisits | null,
  returning: boolean,
): { record: NoticeVisits; show: boolean; markSeen: boolean } {
  const record = prev ?? { eligible: returning, shows: 0 };
  if (!record.eligible) return { record, show: false, markSeen: false };
  if (record.shows >= NOTICE_SHOWS) return { record, show: false, markSeen: true };
  const shows = record.shows + 1;
  return { record: { eligible: true, shows }, show: true, markSeen: shows >= NOTICE_SHOWS };
}

export function parseNoticeVisits(raw: string | null): NoticeVisits | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    if (
      isRecord(value) &&
      typeof value.eligible === 'boolean' &&
      typeof value.shows === 'number' &&
      Number.isFinite(value.shows)
    ) {
      return { eligible: value.eligible, shows: value.shows };
    }
  } catch {
    // Unreadable: decided again, as on a first visit.
  }
  return null;
}
