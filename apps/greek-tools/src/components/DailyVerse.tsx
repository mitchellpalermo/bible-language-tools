import { popupSettingsOf } from '@tools/shared/reader-settings';
import posthog from 'posthog-js';
import { useCallback, useEffect, useState } from 'react';
import { fetchDailyDoseVerse } from '../data/dailyDose';
import {
  type DailyStreakData,
  type DailyVerseRef,
  getTodayVerse,
  loadStreakData,
  markReadToday,
} from '../data/dailyVerses';
import { fetchBook, type MorphVerse, type MorphWord } from '../data/morphgnt';
import { getStudiedLemmas } from '../data/srs';
import { logAttempts } from '../lib/attempt-log';
import { extractVerseVerbs, type GNTParseItem, type GNTParseResult } from '../lib/gnt-parse';
import { dailyParseConcept } from '../lib/parse-attempts';
import { useGreekReaderSettings } from '../lib/use-reader-settings';
import ErrorBoundary from './ErrorBoundary';
import { type ActiveWord, WordPopup, WordToken } from './GreekText';
import VerseParseQuiz from './VerseParseQuiz';

function DailyVerseInner() {
  const [verseRef, setVerseRef] = useState<DailyVerseRef | null>(null);
  const [dailyDoseLink, setDailyDoseLink] = useState<string | null>(null);
  const [verse, setVerse] = useState<MorphVerse | null>(null);
  const [verbs, setVerbs] = useState<GNTParseItem[]>([]);
  const [source, setSource] = useState<'daily_dose' | 'curated'>('curated');
  // The parse quiz (#249) lives in memory only: every visit starts in reading
  // mode, which also keeps the first render identical to the server's.
  const [parsing, setParsing] = useState(false);
  const [parseTarget, setParseTarget] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeWord, setActiveWord] = useState<ActiveWord | null>(null);
  // The reader's gloss line and popup settings (#290), shared with /reader.
  const { settings: readerPrefs, toggle: toggleReaderSetting } = useGreekReaderSettings();
  const showGlosses = readerPrefs.glosses;
  const [streakData, setStreakData] = useState<DailyStreakData>({ streak: 0, lastReadDate: '' });
  const [studiedLemmas] = useState<Set<string>>(() => {
    try {
      return getStudiedLemmas();
    } catch {
      return new Set();
    }
  });

  // Resolve verse (Daily Dose → fallback to curated list) then fetch MorphGNT data
  useEffect(() => {
    let cancelled = false;

    async function loadVerse() {
      // Try Daily Dose first, fall back to curated list
      const dailyDose = await fetchDailyDoseVerse();
      const ref = dailyDose.ok ? dailyDose.verse : getTodayVerse();

      if (cancelled) return;
      setVerseRef(ref);
      setDailyDoseLink(dailyDose.ok ? dailyDose.link : null);

      try {
        const data = await fetchBook(ref.book);
        if (cancelled) return;
        const words = data[String(ref.chapter)]?.[String(ref.verse)] ?? [];
        setVerse(words);
        setVerbs(extractVerseVerbs(words, ref.displayRef));
        setSource(dailyDose.ok ? 'daily_dose' : 'curated');
        // `source` is what makes a broken Daily Dose feed visible: the fallback
        // looks like a normal page, so without it the regression in #177 hid
        // for weeks.
        posthog.capture('daily_verse_viewed', {
          verse_reference: ref.displayRef,
          source: dailyDose.ok ? 'daily_dose' : 'curated',
          ...(dailyDose.ok ? {} : { fallback_reason: dailyDose.reason }),
        });
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadVerse();

    // Marking as read is the only requirement for streak — just opening the page counts
    const updated = markReadToday();
    setStreakData(updated);

    return () => {
      cancelled = true;
    };
  }, []);

  // On mount, also load existing streak to show immediately before markReadToday resolves
  useEffect(() => {
    try {
      setStreakData(loadStreakData());
    } catch {
      /* ignore */
    }
  }, []);

  const handleActivate = useCallback(
    (word: MorphWord, rect: DOMRect) => {
      // The popup shows the parse, so it stays shut while a verb is being asked.
      if (parseTarget !== null) return;
      setActiveWord((prev) => (prev?.word === word ? null : { word, rect }));
    },
    [parseTarget],
  );

  const handleClosePopup = useCallback(() => setActiveWord(null), []);

  function startParsing() {
    if (!verseRef) return;
    setActiveWord(null);
    setParsing(true);
    posthog.capture('daily_verse_parse_started', {
      verse_reference: verseRef.displayRef,
      source,
      verb_count: verbs.length,
    });
  }

  const handleParseAnswer = useCallback(
    (item: GNTParseItem, result: GNTParseResult) => {
      logAttempts([{ concept: dailyParseConcept(item), correct: result.allCorrect }]);
      posthog.capture('daily_verse_parse_answered', {
        verse_reference: verseRef?.displayRef,
        verb_type: item.type,
        all_correct: result.allCorrect,
      });
    },
    [verseRef],
  );

  const handleParseFinish = useCallback(
    (results: GNTParseResult[]) => {
      posthog.capture('daily_verse_parse_finished', {
        verse_reference: verseRef?.displayRef,
        correct: results.filter((r) => r.allCorrect).length,
        total: results.length,
      });
    },
    [verseRef],
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: click-outside-to-dismiss backdrop
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape is handled by WordPopup; backdrop click is supplemental
    <div onClick={handleClosePopup}>
      {/* ── Streak counter ─────────────────────────────────────────────────── */}
      {streakData.streak > 0 && (
        <div
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full mb-6 text-sm font-semibold"
          style={{ background: '#FEF3C7', color: '#92400E' }}
        >
          <span aria-hidden="true">🔥</span>
          {streakData.streak === 1
            ? '1-day streak — keep it going!'
            : `${streakData.streak}-day streak`}
        </div>
      )}

      {/* ── Verse card ─────────────────────────────────────────────────────── */}
      <div className="bg-bg-card rounded-2xl shadow-sm border border-white p-8 mb-4">
        {loading && <p className="text-text-muted text-center py-10">Loading…</p>}

        {error && (
          <div className="text-center py-10 space-y-2">
            <p className="text-red-600 text-sm">Could not load verse: {error}</p>
            <p className="text-text-muted text-xs">
              Run <code className="bg-gray-100 px-1 rounded">pnpm run build:data</code> to generate
              the MorphGNT data files.
            </p>
          </div>
        )}

        {!loading && !error && verse && verseRef && (
          <>
            {/* Greek text */}
            {/* biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation prevents backdrop dismiss */}
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation only; no action needed */}
            <div
              className="flex flex-wrap mb-6"
              style={{ gap: '0 0', lineHeight: '2' }}
              onClick={(e) => e.stopPropagation()}
            >
              {verse.map((word, i) => (
                <WordToken
                  key={i}
                  word={word}
                  showGloss={showGlosses}
                  studied={readerPrefs.studied && studiedLemmas.has(word.lemma)}
                  onActivate={handleActivate}
                  highlighted={i === parseTarget}
                />
              ))}
            </div>

            {/* Reference + controls */}
            <div className="flex items-center justify-between flex-wrap gap-3 pt-4 border-t border-gray-100">
              <p
                className="text-sm font-semibold italic"
                style={{ color: 'var(--color-text-muted)', fontFamily: 'var(--font-greek)' }}
              >
                — {verseRef.displayRef}
              </p>

              {/* biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation prevents backdrop dismiss */}
              {/* biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation only; no action needed */}
              <div className="flex gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => toggleReaderSetting('glosses')}
                  className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
                    showGlosses
                      ? 'border-primary bg-primary text-white'
                      : 'border-gray-200 text-text-muted hover:border-gray-300 hover:text-text'
                  }`}
                >
                  {showGlosses ? 'Hide glosses' : 'Show glosses'}
                </button>
                {verbs.length > 0 && !parsing && (
                  <button
                    type="button"
                    onClick={startParsing}
                    className="px-3 py-1.5 rounded-lg text-sm border border-primary/40 text-primary hover:border-primary hover:bg-primary/5 transition-colors"
                  >
                    Parse this verse
                  </button>
                )}
                <a
                  href={`/reader?ref=${verseRef.book}.${verseRef.chapter}.${verseRef.verse}`}
                  className="px-3 py-1.5 rounded-lg text-sm border border-gray-200 text-text-muted hover:border-gray-300 hover:text-text transition-colors"
                >
                  Open chapter →
                </a>
                {dailyDoseLink && (
                  <a
                    href={dailyDoseLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Watch the lesson on this verse from Daily Dose of Scripture"
                    className="px-3 py-1.5 rounded-lg text-sm border border-accent/30 text-accent hover:border-accent hover:bg-accent/5 transition-colors"
                  >
                    Watch the Daily Dose ↗
                  </a>
                )}
              </div>
            </div>

            {parsing && (
              // biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation prevents backdrop dismiss
              // biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation only; no action needed
              <div
                // The quiz's menus and bars are drawn in the card color, for the
                // page background /parse/gnt puts them on. Inside this white card
                // they need that background back, or they draw with no edges.
                className="mt-6 -mx-4 sm:mx-0 rounded-xl bg-bg p-4 sm:p-6"
                onClick={(e) => e.stopPropagation()}
              >
                <VerseParseQuiz
                  items={verbs}
                  onClose={() => setParsing(false)}
                  onTargetChange={setParseTarget}
                  onAnswer={handleParseAnswer}
                  onFinish={handleParseFinish}
                />
              </div>
            )}

            {/* The page intro credits Daily Dose; say so when this verse is not theirs */}
            {!dailyDoseLink && (
              <p className="text-text-muted text-xs mt-4">
                Today's Daily Dose of Scripture lesson didn't load, so this verse comes from the
                greek.tools reading list.
              </p>
            )}

            {/* Known-word legend */}
            {readerPrefs.studied && studiedLemmas.size > 0 && (
              <p className="text-text-muted text-xs mt-4 select-none">
                <span className="underline decoration-accent/60 decoration-dotted underline-offset-2">
                  dotted underline
                </span>{' '}
                = word you've studied in Flashcards
              </p>
            )}
          </>
        )}
      </div>

      {/* ── Word popup ─────────────────────────────────────────────────────── */}
      {activeWord && (
        <WordPopup
          active={activeWord}
          popup={popupSettingsOf(readerPrefs)}
          onClose={handleClosePopup}
        />
      )}
    </div>
  );
}

export default function DailyVerse() {
  return (
    <ErrorBoundary component="DailyVerse">
      <DailyVerseInner />
    </ErrorBoundary>
  );
}
