import ReaderSettingsPanel, {
  popupSettingsGroup,
} from '@tools/shared/components/ReaderSettingsPanel';
import { useParseFirstSession, wordKey } from '@tools/shared/parse-before-reveal';
import { popupSettingsOf } from '@tools/shared/reader-settings';
import { useOneTimeNotice } from '@tools/shared/use-reader-settings';
import posthog from 'posthog-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type BookMeta,
  fetchBook,
  fetchBooks,
  type MorphBook,
  type MorphWord,
  saveLastPassage,
} from '../data/morphgnt';
import { getStudiedLemmas } from '../data/srs';
import { logAttempts } from '../lib/attempt-log';
import type { GNTParseItem } from '../lib/gnt-parse';
import {
  type ReaderParseResult,
  readerParseConcept,
  readerVerbAt,
  STARTER_PASSAGES,
} from '../lib/reader-parse';
import {
  isReturningReader,
  type ReaderSettingKey,
  readerSettings,
  SETTINGS_MOVED_NOTICE,
  SETTINGS_MOVED_TEXT,
} from '../lib/reader-settings';
import { useGreekReaderSettings } from '../lib/use-reader-settings';
import ErrorBoundary from './ErrorBoundary';
import { type ActiveWord, WordPopup, WordToken } from './GreekText';
import ReaderParse from './ReaderParse';

/** What the text underlines while the Studied words switch is off. */
const NONE_STUDIED = new Set<string>();

// ─── URL helpers ──────────────────────────────────────────────────────────────

function parseRef(ref: string): { book: string; chapter: number; verse?: number } {
  const parts = ref.split('.');
  const book = parts[0] || 'JHN';
  const chapter = parseInt(parts[1] ?? '1', 10) || 1;
  const verse = parts[2] ? parseInt(parts[2], 10) || undefined : undefined;
  return { book, chapter, verse };
}

function getUrlRef(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('ref');
}

function setUrlRef(book: string, chapter: number): void {
  const url = new URL(window.location.href);
  url.searchParams.set('ref', `${book}.${chapter}`);
  history.replaceState(null, '', url.toString());
}

// ─── VerseDisplay ─────────────────────────────────────────────────────────────

function VerseDisplay({
  verseNum,
  words,
  showGlosses,
  studiedLemmas,
  askedIndex,
  onActivate,
}: {
  verseNum: number;
  words: MorphWord[];
  showGlosses: boolean;
  studiedLemmas: Set<string>;
  /** The word parse-first mode is asking about in this verse, if any (#204). */
  askedIndex: number | null;
  onActivate: (word: MorphWord, rect: DOMRect, verseNum: number, index: number) => void;
}) {
  return (
    <span id={`verse-${verseNum}`} className="inline">
      <sup className="text-text-muted text-xs font-normal select-none mr-0.5 relative top-0">
        {verseNum}
      </sup>
      {words.map((word, i) => (
        <WordToken
          key={i}
          word={word}
          showGloss={showGlosses}
          studied={studiedLemmas.has(word.lemma)}
          highlighted={askedIndex === i}
          onActivate={(w, rect) => onActivate(w, rect, verseNum, i)}
        />
      ))}
    </span>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

function GNTReaderInner() {
  const [books, setBooks] = useState<BookMeta[]>([]);
  const [book, setBook] = useState('JHN');
  const [chapter, setChapter] = useState(1);
  const [bookData, setBookData] = useState<MorphBook | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeWord, setActiveWord] = useState<ActiveWord | null>(null);
  // Reader settings (#290), seeded from storage without breaking hydration.
  const { settings, toggle, markNotice } = useGreekReaderSettings({ report: true });
  // Points a returning reader at the panel "Show glosses" moved into.
  const movedNotice = useOneTimeNotice({
    store: readerSettings,
    id: SETTINGS_MOVED_NOTICE,
    isReturning: isReturningReader,
    markNotice,
  });
  const showGlosses = settings.glosses;
  // Parse first (#204): off on every visit, never stored.
  const parseFirst = useParseFirstSession();
  const [asking, setAsking] = useState<{ item: GNTParseItem; key: string; verse: number } | null>(
    null,
  );
  const [studiedLemmas] = useState<Set<string>>(() => {
    try {
      return getStudiedLemmas();
    } catch {
      return new Set();
    }
  });

  // Load book list once on mount; also read initial passage from URL
  useEffect(() => {
    fetchBooks()
      .then((list) => {
        setBooks(list);
      })
      .catch(() => {
        /* books.json not yet built; list will be empty */
      });

    const ref = getUrlRef();
    if (ref) {
      const { book: b, chapter: ch } = parseRef(ref);
      setBook(b);
      setChapter(ch);
    }
  }, []);

  // Fetch book data whenever book changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setBookData(null);

    fetchBook(book)
      .then((data) => {
        if (!cancelled) {
          setBookData(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError((err as Error).message);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [book]);

  // Update URL and save history whenever passage changes; also track analytics
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setUrlRef(book, chapter);
    saveLastPassage(`${book}.${chapter}`);
    posthog.capture('gnt_reader_passage_opened', { book, chapter });
  }, [book, chapter]);

  // Scroll to verse anchor on initial load if ref includes verse
  const didScrollRef = useRef(false);
  useEffect(() => {
    if (!bookData || didScrollRef.current) return;
    const ref = getUrlRef();
    if (!ref) return;
    const { verse } = parseRef(ref);
    if (verse) {
      const el = document.getElementById(`verse-${verse}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        didScrollRef.current = true;
      }
    }
  }, [bookData]);

  // Reset scroll flag when chapter changes
  useEffect(() => {
    didScrollRef.current = false;
  }, []);

  const currentBook = books.find((b) => b.code === book);
  const bookName = currentBook?.name ?? book;
  const { on: parseFirstOn, isAttempted, markAttempted } = parseFirst;

  const handleActivate = useCallback(
    (word: MorphWord, rect: DOMRect, verse: number, index: number) => {
      if (parseFirstOn) {
        const key = wordKey(book, chapter, verse, index);
        const words = bookData?.[String(chapter)]?.[String(verse)] ?? [];
        const item = isAttempted(key)
          ? null
          : readerVerbAt(words, `${bookName} ${chapter}:${verse}`, index);
        if (item) {
          setActiveWord(null);
          setAsking({ item, key, verse });
          return;
        }
      }
      setActiveWord((prev) => (prev?.word === word ? null : { word, rect }));
    },
    [parseFirstOn, isAttempted, book, chapter, bookName, bookData],
  );

  const handleClosePopup = useCallback(() => setActiveWord(null), []);
  const handleCloseParse = useCallback(() => setAsking(null), []);

  const handleParseAnswer = useCallback(
    (item: GNTParseItem, result: ReaderParseResult, shown: boolean) => {
      if (!asking) return;
      markAttempted(asking.key);
      logAttempts([{ concept: readerParseConcept(item), correct: result.parseCorrect }]);
      posthog.capture('gnt_reader_parse_answered', {
        book,
        chapter,
        verse: asking.verse,
        type: item.type,
        tense: item.tense,
        voice: item.voice,
        mood: item.mood,
        correct: result.allCorrect,
        lexical_correct: result.lexical,
        shown,
      });
    },
    [asking, markAttempted, book, chapter],
  );

  function toggleParseFirst() {
    posthog.capture('gnt_reader_parse_first_toggled', { on: !parseFirstOn, book, chapter });
    parseFirst.toggle();
  }
  const chapterCount = currentBook?.chapters ?? 0;
  const chapterVerses = bookData?.[String(chapter)] ?? {};
  const verseNums = Object.keys(chapterVerses)
    .map(Number)
    .sort((a, b) => a - b);

  return (
    // Overlay click closes popup
    <div onClick={handleClosePopup}>
      {/* ── Toolbar ───────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3 mb-6" onClick={(e) => e.stopPropagation()}>
        {/* Book selector */}
        <select
          value={book}
          onChange={(e) => {
            setBook(e.target.value);
            setChapter(1);
          }}
          className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm bg-bg-card focus:border-primary focus:outline-none"
        >
          {books.length === 0 ? (
            <option value={book}>{book}</option>
          ) : (
            books.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))
          )}
        </select>

        {/* Chapter selector */}
        <select
          value={chapter}
          onChange={(e) => setChapter(Number(e.target.value))}
          className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm bg-bg-card focus:border-primary focus:outline-none"
        >
          {chapterCount === 0 ? (
            <option value={chapter}>Chapter {chapter}</option>
          ) : (
            Array.from({ length: chapterCount }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                Chapter {n}
              </option>
            ))
          )}
        </select>

        {/* Chapter navigation arrows */}
        <div className="flex gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setChapter((c) => Math.max(1, c - 1));
            }}
            disabled={chapter <= 1}
            className="px-2 py-1.5 border border-gray-200 rounded-lg text-sm hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Previous chapter"
          >
            ←
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setChapter((c) => (chapterCount ? Math.min(chapterCount, c + 1) : c + 1));
            }}
            disabled={chapterCount > 0 && chapter >= chapterCount}
            className="px-2 py-1.5 border border-gray-200 rounded-lg text-sm hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Next chapter"
          >
            →
          </button>
        </div>

        {/* Parse first (#204): per visit, so it is a toolbar toggle, not a stored setting */}
        <button
          type="button"
          aria-pressed={parseFirstOn}
          onClick={toggleParseFirst}
          className={[
            'px-3 py-1.5 rounded-lg text-sm border transition-colors',
            parseFirstOn
              ? 'border-primary bg-primary text-white'
              : 'border-gray-200 text-text-muted hover:border-gray-300 hover:text-text',
          ].join(' ')}
        >
          Parse first
        </button>

        {/* Reader settings: the gloss line and the popup's lines (#290) */}
        <ReaderSettingsPanel
          groups={[
            {
              title: 'Text',
              items: [
                { key: 'studied', label: 'Studied words', on: settings.studied },
                { key: 'glosses', label: 'Gloss line', on: settings.glosses },
              ],
            },
            popupSettingsGroup(settings),
          ]}
          onToggle={(key) => toggle(key as ReaderSettingKey)}
          accent="var(--color-primary, #1D4ED8)"
          className="ml-auto"
          notice={
            movedNotice.visible
              ? { text: SETTINGS_MOVED_TEXT, onDismiss: movedNotice.dismiss }
              : null
          }
          buttonClassName="px-3 py-1.5 rounded-lg text-sm border border-gray-200 text-text-muted hover:border-gray-300 hover:text-text transition-colors"
        />

        {/* Export to PDF */}
        <a
          href={`/export?ref=${book}.${chapter}`}
          onClick={(e) => e.stopPropagation()}
          className="px-3 py-1.5 rounded-lg text-sm border border-gray-200 text-text-muted hover:border-gray-300 hover:text-text transition-colors"
        >
          Export PDF
        </a>
      </div>

      {/* ── Parse-first note and starter chapters (#204) ───────────────────── */}
      {parseFirstOn && (
        <div
          className="mb-5 rounded-lg border border-gray-200 bg-bg-card px-4 py-3 text-sm text-text-muted space-y-1"
          onClick={(e) => e.stopPropagation()}
        >
          <p>Tap a verb to parse it before you see its parsing. Other words open as usual.</p>
          <p>
            Good first chapters:{' '}
            {STARTER_PASSAGES.map((p, i) => (
              <span key={p.label}>
                {i > 0 && ' · '}
                <button
                  type="button"
                  className="text-primary underline underline-offset-2 hover:opacity-80"
                  onClick={() => {
                    setBook(p.book);
                    setChapter(p.chapter);
                  }}
                >
                  {p.label}
                </button>
              </span>
            ))}
          </p>
        </div>
      )}

      {/* ── Chapter heading ────────────────────────────────────────────────── */}
      {currentBook && (
        <h2 className="text-text-muted text-sm font-medium mb-4 select-none">
          {currentBook.name} {chapter}
        </h2>
      )}

      {/* ── Text area ─────────────────────────────────────────────────────── */}
      {loading && <p className="text-text-muted text-center py-16">Loading…</p>}

      {error && (
        <div className="text-center py-16 space-y-3">
          <p className="text-red-600 text-sm">
            Could not load {book}: {error}
          </p>
          <p className="text-text-muted text-xs">
            Run <code className="bg-gray-100 px-1 rounded">pnpm run build:data</code> to generate
            the data files.
          </p>
        </div>
      )}

      {!loading && !error && bookData && (
        <div
          className="leading-relaxed max-w-2xl"
          style={{ wordSpacing: showGlosses ? '0.3em' : undefined }}
        >
          {verseNums.map((v) => (
            <VerseDisplay
              key={v}
              verseNum={v}
              words={chapterVerses[String(v)] ?? []}
              showGlosses={showGlosses}
              studiedLemmas={settings.studied ? studiedLemmas : NONE_STUDIED}
              askedIndex={asking?.verse === v ? asking.item.wordIndex : null}
              onActivate={handleActivate}
            />
          ))}
        </div>
      )}

      {/* ── Legend ────────────────────────────────────────────────────────── */}
      {!loading && !error && bookData && settings.studied && studiedLemmas.size > 0 && (
        <p className="text-text-muted text-xs mt-6 select-none">
          <span className="underline decoration-accent/60 decoration-dotted underline-offset-2">
            dotted underline
          </span>{' '}
          = word you've studied in Flashcards
        </p>
      )}

      {/* ── Parse first: the question, then the reveal (#204) ──────────────── */}
      {asking && (
        <ReaderParse
          key={asking.key}
          item={asking.item}
          onAnswer={handleParseAnswer}
          onClose={handleCloseParse}
        />
      )}

      {/* ── Word popup ────────────────────────────────────────────────────── */}
      {activeWord && (
        <WordPopup
          active={activeWord}
          popup={popupSettingsOf(settings)}
          onClose={handleClosePopup}
        />
      )}
    </div>
  );
}

export default function GNTReader() {
  return (
    <ErrorBoundary component="GNTReader">
      <GNTReaderInner />
    </ErrorBoundary>
  );
}
