import { beforeEach, describe, expect, it } from 'vitest';
import {
  createReaderSettings,
  DEFAULT_POPUP_SETTINGS,
  mergeReaderSettings,
  NOTICE_SHOWS,
  noticeVisit,
  parseNoticeVisits,
  popupSettingsOf,
  syncableReaderSettings,
} from './reader-settings';

const KEY = 'test-tools-reader-settings-v1';
const store = createReaderSettings<{ glosses: boolean; cantillation: boolean }>(KEY, {
  glosses: false,
  cantillation: true,
});

beforeEach(() => localStorage.clear());

describe('createReaderSettings', () => {
  it('defaults every popup line on, and the text switches to what the app passed', () => {
    expect(DEFAULT_POPUP_SETTINGS).toEqual({
      popupParsing: true,
      popupGloss: true,
      popupFrequency: true,
    });
    expect(store.load()).toEqual({
      glosses: false,
      cantillation: true,
      popupParsing: true,
      popupGloss: true,
      popupFrequency: true,
    });
  });

  it('reads back what it saved', () => {
    const changed = store.toggle(store.load(), 'popupParsing', new Date('2026-11-28T12:00:00Z'));
    store.save(changed);
    expect(store.load()).toEqual({ ...changed, updatedAt: '2026-11-28T12:00:00.000Z' });
    expect(store.load().popupParsing).toBe(false);
  });

  it('reads a missing field as its default, so a later switch changes nothing for anyone', () => {
    localStorage.setItem(KEY, JSON.stringify({ cantillation: false, glosses: true }));
    expect(store.load()).toEqual({ ...store.defaults, cantillation: false, glosses: true });
  });

  it('reads a wrong-typed field as its default and drops unknown fields', () => {
    localStorage.setItem(KEY, JSON.stringify({ popupGloss: 'no', extra: true, updatedAt: 7 }));
    expect(store.load()).toEqual(store.defaults);
  });

  it('falls back to defaults on unreadable storage', () => {
    localStorage.setItem(KEY, '{not json');
    expect(store.load()).toEqual(store.defaults);
  });

  it('toggle flips one switch, stamps the time and leaves the rest', () => {
    const next = store.toggle(store.defaults, 'glosses', new Date('2026-11-28T00:00:00Z'));
    expect(next).toEqual({
      ...store.defaults,
      glosses: true,
      updatedAt: '2026-11-28T00:00:00.000Z',
    });
    expect(store.defaults.glosses).toBe(false);
  });

  it('keeps two apps apart by key', () => {
    const other = createReaderSettings('other-key', { glosses: false });
    store.save(store.toggle(store.defaults, 'popupFrequency'));
    expect(other.load().popupFrequency).toBe(true);
  });
});

describe('parse (a request body)', () => {
  it('accepts a partial object and fills the rest', () => {
    expect(store.parse({ popupGloss: false, updatedAt: '2026-11-28T00:00:00.000Z' })).toEqual({
      ...store.defaults,
      popupGloss: false,
      updatedAt: '2026-11-28T00:00:00.000Z',
    });
  });

  it('drops unknown fields', () => {
    expect(store.parse({ nope: 'x' })).toEqual(store.defaults);
  });

  it.each([
    ['not an object', 'on'],
    ['an array', []],
    ['null', null],
    ['a non-boolean switch', { popupParsing: 'false' }],
    ['a non-string stamp', { updatedAt: 1 }],
    ['an over-long stamp', { updatedAt: 'x'.repeat(41) }],
  ])('rejects %s', (_name, body) => {
    expect(store.parse(body)).toBeNull();
  });
});

describe('mergeReaderSettings', () => {
  const at = (stamp: string | undefined, popupGloss = true) => ({
    ...store.defaults,
    popupGloss,
    ...(stamp ? { updatedAt: stamp } : {}),
  });

  it('takes the whole of the later edit', () => {
    const older = { ...at('2026-11-01T00:00:00.000Z'), glosses: true };
    const newer = at('2026-11-02T00:00:00.000Z', false);
    expect(mergeReaderSettings(older, newer)).toBe(newer);
    expect(mergeReaderSettings(newer, older)).toBe(newer);
  });

  it('lets a stamped copy beat an unstamped one, either way round', () => {
    const fresh = at(undefined);
    const account = at('2026-11-02T00:00:00.000Z', false);
    expect(mergeReaderSettings(fresh, account)).toBe(account);
    expect(mergeReaderSettings(account, fresh)).toBe(account);
  });

  it('treats absent as losing to anything', () => {
    const one = at('2026-11-02T00:00:00.000Z');
    expect(mergeReaderSettings(undefined, one)).toBe(one);
    expect(mergeReaderSettings(one, undefined)).toBe(one);
    expect(mergeReaderSettings(undefined, undefined)).toBeUndefined();
  });

  it('is symmetric on a tie, by content', () => {
    const a = at('2026-11-02T00:00:00.000Z', true);
    const b = at('2026-11-02T00:00:00.000Z', false);
    expect(mergeReaderSettings(a, b)).toEqual(mergeReaderSettings(b, a));
  });
});

describe('syncableReaderSettings', () => {
  it('sends nothing until a switch has been flipped', () => {
    expect(syncableReaderSettings(store.defaults)).toBeUndefined();
    const flipped = store.toggle(store.defaults, 'popupParsing');
    expect(syncableReaderSettings(flipped)).toBe(flipped);
  });
});

describe('notices', () => {
  const seenAt = '2026-11-28T10:00:00.000Z';

  it('marks a notice seen without stamping the switches', () => {
    const seen = store.markNotice(store.defaults, 'moved', new Date(seenAt));
    expect(seen.notices).toEqual({ moved: seenAt });
    expect(seen.updatedAt).toBeUndefined();
    expect(store.markNotice(seen, 'moved')).toBe(seen);
  });

  it('reads notices back from storage, and drops malformed ones', () => {
    localStorage.setItem(KEY, JSON.stringify({ notices: { moved: seenAt, bad: 3, '': seenAt } }));
    expect(store.load().notices).toEqual({ moved: seenAt });
  });

  it('rejects notices that are not an object in a request body', () => {
    expect(store.parse({ notices: 'moved' })).toBeNull();
  });

  it('keeps a notice seen on either side, without letting it carry the switches', () => {
    const local = { ...store.defaults, glosses: true, updatedAt: '2026-11-02T00:00:00.000Z' };
    const remote = store.markNotice(store.defaults, 'moved', new Date(seenAt));
    const merged = mergeReaderSettings(local, remote);
    expect(merged).toEqual({ ...local, notices: { moved: seenAt } });
    expect(mergeReaderSettings(remote, local)).toEqual(merged);
  });

  it('keeps this side’s switches when neither side ever chose any', () => {
    const local = { ...store.defaults, cantillation: false };
    const remote = store.markNotice(store.defaults, 'moved', new Date(seenAt));
    expect(mergeReaderSettings(local, remote)).toEqual({ ...local, notices: { moved: seenAt } });
  });

  it('keeps the earlier sighting where both saw it', () => {
    const a = store.markNotice(store.defaults, 'moved', new Date('2026-11-01T00:00:00.000Z'));
    const b = store.markNotice(store.defaults, 'moved', new Date(seenAt));
    expect(mergeReaderSettings(b, a)?.notices).toEqual({ moved: '2026-11-01T00:00:00.000Z' });
  });

  it('sends settings that carry only a notice', () => {
    const seen = store.markNotice(store.defaults, 'moved');
    expect(syncableReaderSettings(seen)).toBe(seen);
  });
});

describe('noticeVisit', () => {
  it('never shows a new reader what moved, then or later', () => {
    const first = noticeVisit(null, false);
    expect(first).toEqual({ record: { eligible: false, shows: 0 }, show: false, markSeen: false });
    expect(noticeVisit(first.record, true).show).toBe(false);
  });

  it(`shows a returning reader on ${NOTICE_SHOWS} visits, marking it seen on the last`, () => {
    let record = null as ReturnType<typeof noticeVisit>['record'] | null;
    const shown: boolean[] = [];
    const marked: boolean[] = [];
    for (let visit = 0; visit < NOTICE_SHOWS + 1; visit++) {
      const next = noticeVisit(record, true);
      record = next.record;
      shown.push(next.show);
      marked.push(next.markSeen);
    }
    expect(shown).toEqual([true, true, true, false]);
    expect(marked).toEqual([false, false, true, true]);
  });

  it('reads a visit record, and treats a bad one as no record', () => {
    expect(parseNoticeVisits('{"eligible":true,"shows":2}')).toEqual({ eligible: true, shows: 2 });
    expect(parseNoticeVisits('{"eligible":"yes"}')).toBeNull();
    expect(parseNoticeVisits('nope')).toBeNull();
    expect(parseNoticeVisits(null)).toBeNull();
  });
});

describe('popupSettingsOf', () => {
  it('picks the three popup switches and leaves the text switches, stamp and notices behind', () => {
    const settings = {
      ...store.load(),
      popupGloss: false,
      updatedAt: '2026-12-03T00:00:00.000Z',
      notices: { 'settings-moved': '2026-12-03T00:00:00.000Z' },
    };
    expect(popupSettingsOf(settings)).toEqual({
      popupParsing: true,
      popupGloss: false,
      popupFrequency: true,
    });
  });
});
