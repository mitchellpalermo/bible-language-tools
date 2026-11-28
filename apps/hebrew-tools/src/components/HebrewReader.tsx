import ReaderSettingsPanel, {
  type ReaderSettingGroup,
} from '@tools/shared/components/ReaderSettingsPanel';
import { useOneTimeNotice } from '@tools/shared/use-reader-settings';
import posthog from 'posthog-js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchBook,
  fetchBooks,
  type HebrewBook,
  type HebrewBookMeta,
  type HebrewWord,
  saveLastPassage,
  type TanakhSection,
} from '../data/morphhb';
import { DEFAULT_REF, formatRef, hebrewNumeral, parseRef } from '../lib/reader';
import {
  isReturningReader,
  popupSettingsOf,
  type ReaderPrefKey,
  type ReaderPrefs,
  readerSettings,
  SETTINGS_MOVED_NOTICE,
  SETTINGS_MOVED_TEXT,
} from '../lib/reader-settings';
import { lemmaBase, loadStudiedLemmas } from '../lib/studied';
import { useHebrewReaderSettings } from '../lib/use-reader-settings';
import ErrorBoundary from './ErrorBoundary';
import { type ActiveWord, MarkLegend, useGlossLine, WordPopup, WordRun } from './HebrewText';

/**
 * The Hebrew Bible reader (issues #119, #120, #121).
 *
 * Passage navigation, the text, and the two aids that make it usable by a
 * beginner. The word itself and its popup live in `HebrewText.tsx`, so Daily
 * Verse (#76) shares one implementation rather than growing a second.
 *
 * Four things here are Hebrew rather than plumbing:
 *
 * - **Every word renders through `readingText`.** The stored text keeps OSHB's
 *   `/` morpheme boundaries, which are real information and must not reach the
 *   screen, and a ketiv carries its qere alongside it.
 * - **A maqqef is not a hyphen.** It binds words into one accentual unit, so
 *   `accentUnits` groups them and each group renders in one non-breaking span.
 * - **The Hebrew runs right to left and the chrome does not.** Verse numbers
 *   are isolated so a number cannot reorder against the words around it.
 * - **Cantillation comes off for display only**, through the app's one set of
 *   Unicode ranges in `hebrew-input.ts`. Nikud stays — stripping vowels is a
 *   different feature for a much later student.
 *
 * The legend explains a mark only when the chapter on screen carries one, which
 * is why it is derived from the verses rather than from the whole SRS store.
 */

const SECTION_LABELS: Record<TanakhSection, string> = {
  torah: 'Torah',
  neviim: "Nevi'im",
  ketuvim: 'Ketuvim',
};

const SECTION_ORDER: TanakhSection[] = ['torah', 'neviim', 'ketuvim'];

// ─── URL ──────────────────────────────────────────────────────────────────────

function urlRef(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('ref');
}

function writeUrlRef(book: string, chapter: number): void {
  const url = new URL(window.location.href);
  url.searchParams.set('ref', formatRef({ book, chapter }));
  history.replaceState(null, '', url.toString());
}

// ─── Verse ────────────────────────────────────────────────────────────────────

interface VerseProps {
  number: number;
  words: HebrewWord[];
  prefs: ReaderPrefs;
  studied: Set<string>;
  active: HebrewWord | null;
  onActivate: (word: HebrewWord, rect: DOMRect) => void;
  /** The gloss line, or `undefined` while it is off. See `useGlossLine`. */
  glossOf?: (word: HebrewWord) => string | undefined;
}

function Verse({ number, words, prefs, studied, active, onActivate, glossOf }: VerseProps) {
  return (
    <span id={`verse-${number}`}>
      <sup
        dir="ltr"
        className="text-text-muted text-xs font-normal select-none align-super"
        // Isolated so the number cannot reorder against the Hebrew beside it —
        // a bare LTR run inside an RTL paragraph is resolved by its neighbours.
        style={{ unicodeBidi: 'isolate', marginInlineEnd: '0.15em' }}
      >
        {number}
      </sup>
      <WordRun
        words={words}
        cantillation={prefs.cantillation}
        isStudied={(word) => prefs.studied && studied.has(lemmaBase(word.lemma))}
        active={active}
        onActivate={onActivate}
        glossOf={glossOf}
      />
    </span>
  );
}

// ─── Reader ───────────────────────────────────────────────────────────────────

function HebrewReaderInner() {
  const [books, setBooks] = useState<HebrewBookMeta[]>([]);
  const [book, setBook] = useState(DEFAULT_REF.book);
  const [chapter, setChapter] = useState(DEFAULT_REF.chapter);
  const [bookData, setBookData] = useState<HebrewBook | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<ActiveWord | null>(null);

  // The settings come through `useStoredState`: the defaults on the server and
  // during hydration, the stored ones before first paint. Study progress is
  // read once, on mount, and is a snapshot for the session — a reader is not a
  // study session, and re-reading the store per word would be a read per word.
  const { settings: prefs, toggle: setPref, markNotice } = useHebrewReaderSettings();
  // Points a returning reader at the panel the toolbar pills moved into.
  const movedNotice = useOneTimeNotice({
    store: readerSettings,
    id: SETTINGS_MOVED_NOTICE,
    isReturning: isReturningReader,
    markNotice,
  });
  const [studied, setStudied] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    setStudied(loadStudiedLemmas());
  }, []);

  // Off by default, like Daily Verse: a chapter is for reading first.
  const glossOf = useGlossLine(prefs.glosses);

  /** The verse the reader was opened at, if the URL named one. */
  const anchor = useRef<number | undefined>(undefined);

  // The URL is read after mount rather than during render. This page is
  // prerendered, so its server-rendered HTML knows nothing of `?ref=`, and
  // seeding state from the query string would hydrate a different passage than
  // the markup on screen.
  useEffect(() => {
    const ref = parseRef(urlRef());
    anchor.current = ref.verse;
    setBook(ref.book);
    setChapter(ref.chapter);

    fetchBooks()
      .then(setBooks)
      .catch(() => {
        /* the index is chrome; the text below still loads without it */
      });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setBookData(null);

    fetchBook(book)
      .then((data) => {
        if (cancelled) return;
        setBookData(data);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [book]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    writeUrlRef(book, chapter);
    saveLastPassage(formatRef({ book, chapter }));
    posthog.capture('hebrew_reader_passage_opened', { book, chapter });
  }, [book, chapter]);

  // Only ever runs once: the anchor comes from the URL the reader was opened
  // with, and every navigation after that starts at the top of a chapter.
  const scrolled = useRef(false);
  useEffect(() => {
    if (!bookData || scrolled.current) return;
    scrolled.current = true;
    if (anchor.current === undefined) return;
    document
      .getElementById(`verse-${anchor.current}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [bookData]);

  const current = books.find((b) => b.code === book);
  const chapterCount = current?.chapters ?? 0;
  const verses = bookData?.[String(chapter)] ?? {};
  const verseNumbers = Object.keys(verses)
    .map(Number)
    .sort((a, b) => a - b);

  const sections = SECTION_ORDER.map((section) => ({
    section,
    books: books.filter((b) => b.section === section),
  })).filter((group) => group.books.length > 0);

  const goToChapter = (next: number) => {
    setChapter(Math.max(1, chapterCount ? Math.min(chapterCount, next) : next));
    setActive(null);
    window.scrollTo({ top: 0 });
  };

  // A word carries a `qere` only where the reading differs from the writing, so
  // the legend explains each mark only if the chapter on screen actually bears
  // it — a chapter with no qere and no studied word gets no legend at all.
  const marks = useMemo(() => {
    const words = verseNumbers.flatMap((n) => verses[String(n)] ?? []);
    return {
      qere: words.some((w) => w.qere !== undefined || w.qereOnly === true),
      studied: prefs.studied && words.some((w) => studied.has(lemmaBase(w.lemma))),
    };
  }, [verses, verseNumbers, prefs.studied, studied]);

  const activate = useCallback((word: HebrewWord, rect: DOMRect) => {
    // A second tap on the same word closes it, so a word is its own dismissal.
    setActive((prev) => (prev?.word === word ? null : { word, rect }));
  }, []);

  const close = useCallback(() => setActive(null), []);

  return (
    // Anywhere else on the page dismisses the popup.
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes it; see WordPopup
    <div onClick={close}>
      {/* ── Toolbar ───────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-6">
        <select
          value={book}
          onChange={(e) => {
            setBook(e.target.value);
            setChapter(1);
          }}
          aria-label="Book"
          className="px-3 py-2 border-2 border-primary/10 rounded-xl text-sm font-semibold bg-bg-card text-text focus:border-primary focus:outline-none"
        >
          {sections.length === 0 ? (
            <option value={book}>{book}</option>
          ) : (
            sections.map(({ section, books: group }) => (
              <optgroup key={section} label={SECTION_LABELS[section]}>
                {group.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </optgroup>
            ))
          )}
        </select>

        <select
          value={chapter}
          onChange={(e) => goToChapter(Number(e.target.value))}
          aria-label="Chapter"
          className="px-3 py-2 border-2 border-primary/10 rounded-xl text-sm font-semibold bg-bg-card text-text focus:border-primary focus:outline-none"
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

        <ReaderSettingsPanel
          groups={settingsGroups(prefs)}
          onToggle={(key) => setPref(key as ReaderPrefKey)}
          accent="var(--color-primary, #15803D)"
          className="ms-auto"
          notice={
            movedNotice.visible
              ? { text: SETTINGS_MOVED_TEXT, onDismiss: movedNotice.dismiss }
              : null
          }
          buttonClassName="px-3 py-2 border-2 border-primary/10 rounded-xl text-sm font-semibold text-text hover:border-primary/40 transition-colors"
        />

        <div className="flex gap-1">
          <a
            href={`/export?ref=${formatRef({ book, chapter })}`}
            className="px-3 py-2 border-2 border-primary/10 rounded-xl text-sm font-semibold hover:border-primary/40 transition-colors"
          >
            Export PDF
          </a>
          <button
            type="button"
            onClick={() => goToChapter(chapter - 1)}
            disabled={chapter <= 1}
            aria-label="Previous chapter"
            className="px-3 py-2 border-2 border-primary/10 rounded-xl text-sm hover:border-primary/40 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => goToChapter(chapter + 1)}
            disabled={chapterCount > 0 && chapter >= chapterCount}
            aria-label="Next chapter"
            className="px-3 py-2 border-2 border-primary/10 rounded-xl text-sm hover:border-primary/40 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            →
          </button>
        </div>
      </div>

      {/* ── Heading ───────────────────────────────────────────────────────── */}
      {current && (
        <div className="flex items-baseline justify-between gap-3 mb-4 pb-3 border-b-2 border-primary/5">
          <h2 className="text-sm font-bold text-text-muted uppercase tracking-wider select-none">
            {current.name} {chapter}
          </h2>
          <p
            dir="rtl"
            className="text-lg select-none"
            style={{ fontFamily: 'var(--font-hebrew)', color: 'var(--color-hebrew)' }}
          >
            {current.hebrew} {hebrewNumeral(chapter)}
          </p>
        </div>
      )}

      {/* ── Text ──────────────────────────────────────────────────────────── */}
      {loading && <p className="text-text-muted text-center py-16">Loading…</p>}

      {error && (
        <div className="text-center py-16 space-y-3">
          <p className="text-red-600 text-sm">
            Could not load {book}: {error}
          </p>
          <p className="text-text-muted text-xs">
            Run <code className="bg-primary/5 px-1 rounded">pnpm build:data</code> to generate the
            text files.
          </p>
        </div>
      )}

      {!loading && !error && verseNumbers.length === 0 && (
        <p className="text-text-muted text-center py-16">
          {current ? `${current.name} has no chapter ${chapter}.` : 'No text for this passage.'}
        </p>
      )}

      {!loading && !error && verseNumbers.length > 0 && (
        <div
          dir="rtl"
          lang="he"
          data-testid="reader-text"
          className="max-w-2xl"
          style={{
            fontFamily: 'var(--font-hebrew)',
            color: 'var(--color-hebrew)',
            fontSize: '1.5rem',
            lineHeight: 2.1,
            wordSpacing: '0.12em',
          }}
        >
          {verseNumbers.map((n) => (
            <Verse
              key={n}
              number={n}
              words={verses[String(n)] ?? []}
              prefs={prefs}
              studied={studied}
              active={active?.word ?? null}
              onActivate={activate}
              glossOf={glossOf}
            />
          ))}
        </div>
      )}

      {/* ── Legend ────────────────────────────────────────────────────────── */}
      <MarkLegend studied={marks.studied} qere={marks.qere} className="mt-6" />

      {/* ── Word popup ────────────────────────────────────────────────────── */}
      {active && (
        <WordPopup
          active={active}
          cantillation={prefs.cantillation}
          popup={popupSettingsOf(prefs)}
          onClose={close}
        />
      )}
    </div>
  );
}

/**
 * The Reader settings panel's switches (#290): what the text shows, then what a
 * tapped word shows. The text three were toolbar pills before.
 */
export function settingsGroups(prefs: ReaderPrefs): ReaderSettingGroup[] {
  return [
    {
      title: 'Text',
      items: [
        { key: 'cantillation', label: 'Cantillation', on: prefs.cantillation },
        { key: 'studied', label: 'Studied words', on: prefs.studied },
        { key: 'glosses', label: 'Gloss line', on: prefs.glosses },
      ],
    },
    {
      title: 'Word popup',
      description: 'What a tapped word shows',
      items: [
        { key: 'popupParsing', label: 'Parsing', on: prefs.popupParsing },
        { key: 'popupGloss', label: 'Gloss', on: prefs.popupGloss },
        { key: 'popupFrequency', label: 'Frequency', on: prefs.popupFrequency },
      ],
    },
  ];
}

export default function HebrewReader() {
  return (
    <ErrorBoundary component="HebrewReader">
      <HebrewReaderInner />
    </ErrorBoundary>
  );
}
