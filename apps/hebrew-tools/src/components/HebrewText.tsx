/**
 * Rendering a Hebrew word, and the popup behind it (issue #120).
 *
 * Split out of the reader the way greek.tools splits `GreekText.tsx`, so Daily
 * Verse (#76) shares one implementation rather than growing a second. Nothing
 * here knows about books, chapters or passages — it takes a word and renders it.
 *
 * What is Hebrew here rather than plumbing:
 *
 * - **The popup's centre of gravity is the morpheme table.** greek.tools has no
 *   analog for it, and it is the thing a first-year student most needs: that
 *   וַיְהִי is וַ + יְהִי, and that the ל on לְדָוִד is a preposition rather than part
 *   of the name.
 * - **The popup is LTR chrome around RTL runs**, and every Hebrew span carries
 *   its own `dir="rtl"`. An un-scoped Hebrew word inside an English sentence
 *   takes its direction from its neighbours and lands in the wrong order.
 * - **A word is anchored by its right edge**, because that is where an RTL word
 *   begins. `popupPosition` owns that; see `src/lib/reader.ts`.
 * - **Absent is absent.** Seven lemmas have no lexicon entry and neither does
 *   any inseparable prefix, so a missing gloss or root renders as nothing at
 *   all — never as "unknown", which reads like a claim about the word. The
 *   gloss line is the one exception in form, not in substance: an empty line
 *   still takes its height, so the words either side of it stay level.
 */

import { DEFAULT_POPUP_SETTINGS, type PopupSettings } from '@tools/shared/reader-settings';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  displayText,
  fetchGlosses,
  fetchLemmas,
  type GlossIndex,
  type HebrewWord,
  isAramaic,
  type LemmaIndex,
  readingText,
} from '../data/morphhb';
import { glossFor, lineGloss, stemOf, stemSenses } from '../lib/gloss';
import { stripCantillation } from '../lib/hebrew-input';
import { analyzeWord } from '../lib/morph-parse';
import { accentUnits, popupPosition } from '../lib/reader';

// ─── Display text ─────────────────────────────────────────────────────────────

/**
 * The word as the reader is currently set to show it.
 *
 * Cantillation is stripped for display only — `stripCantillation` in
 * `src/lib/hebrew-input.ts` is the one set of Unicode ranges this app has for
 * the job, and a second copy here would be a second thing to get subtly wrong.
 * Nikud stays: stripping vowels is a different feature for a much later student.
 */
export function wordText(word: HebrewWord, cantillation: boolean): string {
  const text = readingText(word);
  return cantillation ? text : stripCantillation(text);
}

// ─── WordToken ────────────────────────────────────────────────────────────────

export interface ActiveWord {
  word: HebrewWord;
  rect: DOMRect;
}

/**
 * One word, tappable.
 *
 * A span rather than a button, deliberately: a chapter is hundreds of words,
 * and making each one a tab stop turns continuous prose into a wall of controls
 * for anyone reading it with a keyboard or a screen reader. The popup is a
 * pointer affordance over text that stays text.
 *
 * Two marks can land on the same word and they are drawn differently on
 * purpose. A qere is **dashed** and a studied word is **dotted**; drawn the same
 * way, the legend would be explaining one mark that means two things.
 *
 * **`gloss` turns the word into a two-row column**, an interlinear: the Hebrew
 * on top and its gloss beneath, LTR in the UI font. `undefined` means the line
 * is off; an empty string means it is on and this word has nothing, and the
 * row is still drawn so the words either side stay on one baseline. The word's
 * trailing punctuation stays on the Hebrew row — a maqqef belongs between two
 * Hebrew words, not under one of them.
 */
export function WordToken({
  word,
  cantillation,
  studied,
  active,
  onActivate,
  gloss,
}: {
  word: HebrewWord;
  cantillation: boolean;
  studied: boolean;
  active: boolean;
  onActivate: (word: HebrewWord, rect: DOMRect) => void;
  gloss?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const qere = word.qere !== undefined || word.qereOnly === true;

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (ref.current) onActivate(word, ref.current.getBoundingClientRect());
    },
    [word, onActivate],
  );

  const marks = [
    qere ? 'underline decoration-dashed decoration-accent/50 underline-offset-4' : '',
    studied ? 'underline decoration-dotted decoration-primary/70 underline-offset-4' : '',
    active ? 'bg-accent/15' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const hebrew = (
    <>
      <span
        ref={ref}
        onClick={handleClick}
        className={`cursor-pointer rounded hover:bg-accent/10 transition-colors ${marks}`}
        style={{ touchAction: 'manipulation' }}
        title={qere ? 'Qere — read, where it differs from what is written' : undefined}
      >
        {wordText(word, cantillation)}
      </span>
      {word.after && <span className="text-text-muted">{word.after}</span>}
    </>
  );

  if (gloss === undefined) return hebrew;

  return (
    <span className="inline-flex flex-col items-center align-top" data-testid="glossed-word">
      <span>{hebrew}</span>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the word above is the same target */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a tap on the gloss opens the word */}
      <span
        dir="ltr"
        lang="en"
        onClick={handleClick}
        data-testid="word-gloss"
        className="cursor-pointer text-text-muted text-xs text-center px-1.5"
        style={{
          fontFamily: 'var(--font-sans)',
          lineHeight: 1.25,
          // The verse's own word spacing is set for Hebrew at 1.75rem.
          wordSpacing: 'normal',
          // A single long gloss wraps under its own word rather than shoving
          // the next one along; the column is as wide as the wider row. The
          // padding is what keeps two glosses apart inside a maqqef pair,
          // where there is no space between the words to do it.
          maxWidth: '9rem',
          whiteSpace: 'normal',
        }}
      >
        {gloss || '\u00a0'}
      </span>
    </span>
  );
}

// ─── WordRun ──────────────────────────────────────────────────────────────────

/**
 * A run of words — a verse — grouped into accent units.
 *
 * A maqqef binds words into one accentual unit, so each unit renders in one
 * non-breaking span and the space after it is where a line may break. Shared by
 * the reader and Daily Verse, so the two cannot disagree about where a line of
 * Hebrew is allowed to wrap.
 *
 * `glossOf`, when given, switches on the gloss line under every word; see
 * `WordToken`. A word it has nothing for still gets an empty line.
 */
export function WordRun({
  words,
  cantillation,
  isStudied,
  active,
  onActivate,
  glossOf,
}: {
  words: HebrewWord[];
  cantillation: boolean;
  isStudied: (word: HebrewWord) => boolean;
  active: HebrewWord | null;
  onActivate: (word: HebrewWord, rect: DOMRect) => void;
  glossOf?: (word: HebrewWord) => string | undefined;
}) {
  const units = useMemo(() => accentUnits(words), [words]);

  return units.map((unit, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: units are positional
    <span key={i}>
      {/* The unit is one word to the ear, so it is one word to the line
          breaker. The space that follows it is where a break may fall. */}
      <span style={{ whiteSpace: 'nowrap' }}>
        {unit.map((word, j) => (
          <WordToken
            // biome-ignore lint/suspicious/noArrayIndexKey: words are positional
            key={j}
            word={word}
            cantillation={cantillation}
            studied={isStudied(word)}
            active={word === active}
            onActivate={onActivate}
            gloss={glossOf ? (glossOf(word) ?? '') : undefined}
          />
        ))}
      </span>{' '}
    </span>
  ));
}

// ─── useGlossLine ─────────────────────────────────────────────────────────────

/**
 * The gloss line's `glossOf` for `WordRun`, or `undefined` while the line is
 * off. Shared by the reader and Daily Verse, which both read the line's on/off
 * state from `ReaderPrefs.glosses`.
 *
 * `glosses.json` is ~120 KB, so it is fetched the first time the line is
 * turned on and not before. It is cached, so turning the line off and on
 * again asks for nothing new. A failed fetch leaves the line on and empty
 * rather than taking the text with it.
 */
export function useGlossLine(enabled: boolean) {
  const [glosses, setGlosses] = useState<GlossIndex | null>(null);

  useEffect(() => {
    if (!enabled || glosses) return;
    let cancelled = false;
    fetchGlosses()
      .then((index) => {
        if (!cancelled) setGlosses(index);
      })
      .catch(() => {
        /* the text still reads without them */
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, glosses]);

  const glossOf = useCallback((word: HebrewWord) => lineGloss(word, glosses), [glosses]);
  return enabled ? glossOf : undefined;
}

// ─── MarkLegend ───────────────────────────────────────────────────────────────

/**
 * What the two underlines mean. A caller passes only the marks the text on
 * screen actually carries, so a passage with neither gets no legend at all.
 */
export function MarkLegend({
  studied,
  qere,
  className = '',
}: {
  studied: boolean;
  qere: boolean;
  className?: string;
}) {
  if (!studied && !qere) return null;
  return (
    <div className={`text-text-muted text-xs space-y-1 select-none ${className}`}>
      {studied && (
        <p>
          <span className="underline decoration-dotted decoration-primary/70 underline-offset-4">
            dotted underline
          </span>{' '}
          — a word you have studied in Flashcards
        </p>
      )}
      {qere && (
        <p>
          <span className="underline decoration-dashed decoration-accent/50 underline-offset-4">
            dashed underline
          </span>{' '}
          — a qere: what is read, where it differs from what is written
        </p>
      )}
    </div>
  );
}

// ─── WordPopup ────────────────────────────────────────────────────────────────

/** A Hebrew run inside the popup's English chrome. */
function Hebrew({ children, className = '' }: { children: string; className?: string }) {
  return (
    <span
      dir="rtl"
      lang="he"
      className={className}
      style={{ fontFamily: 'var(--font-hebrew)', color: 'var(--color-hebrew)' }}
    >
      {children}
    </span>
  );
}

/** A labelled line, rendered only when there is something to put on it. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <p className="text-xs text-text-muted">
      <span className="font-semibold">{label}</span> {children}
    </p>
  );
}

/**
 * The morphemes, each with its own parse.
 *
 * A code these tables cannot read renders as itself rather than as a parse with
 * a hole in it — `analyzeMorph` returns `null` for exactly that reason, and a
 * plausible-looking wrong parse is undetectable downstream.
 */
function Morphemes({
  word,
  cantillation,
  parsing,
}: {
  word: HebrewWord;
  cantillation: boolean;
  /** Off leaves the pieces and hides what each one is. */
  parsing: boolean;
}) {
  const parts = analyzeWord(word);

  return (
    <ul className="space-y-1 my-3">
      {parts.map((part, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: morphemes are positional
        <li key={i} className="flex items-baseline justify-between gap-3">
          <Hebrew className="text-lg leading-tight">
            {cantillation ? part.text : stripCantillation(part.text)}
          </Hebrew>
          {parsing && (
            <span className="text-xs text-text-muted text-right">
              {part.analysis?.brief ?? part.code}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function WordPopup({
  active,
  cantillation,
  popup = DEFAULT_POPUP_SETTINGS,
  onClose,
}: {
  active: ActiveWord;
  cantillation: boolean;
  /**
   * Which lines the student has turned off in Reader settings (#290). Parsing
   * is each morpheme's parse and the stem; gloss is the gloss and the stem's
   * senses, which are meaning too; frequency is the count. The form, the
   * citation form, the morpheme pieces, the root and the ketiv/qere stay.
   */
  popup?: PopupSettings;
  onClose: () => void;
}) {
  const { word, rect } = active;

  // The lemma index and the glosses are fetched on the first popup rather
  // than on page load, and each is cached, so every popup after the first fills
  // in without a request. They load independently: the parse and the
  // morphemes are on screen either way, and without the BDB glosses the popup
  // still has Strong's.
  const [lemmas, setLemmas] = useState<LemmaIndex | null>(null);
  const [glosses, setGlosses] = useState<GlossIndex | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchLemmas()
      .then((index) => {
        if (!cancelled) setLemmas(index);
      })
      .catch(() => {
        /* the parse still reads without the lexicon */
      });
    fetchGlosses()
      .then((index) => {
        if (!cancelled) setGlosses(index);
      })
      .catch(() => {
        /* Strong's stands in */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  // Dismissed on scroll: the popup is placed against a measured rect, and the
  // word slides out from under it as soon as the page moves.
  useEffect(() => {
    window.addEventListener('scroll', onClose, { passive: true, once: true });
    return () => window.removeEventListener('scroll', onClose);
  }, [onClose]);

  const entry = lemmas?.[word.lemma];
  const gloss = glossFor(word.lemma, { glosses, lemmas });
  const stem = stemOf(word);
  const senses = stemSenses(word.lemma, stem, glosses);
  const isQere = word.qere !== undefined && !word.qereOnly;
  const hasFields =
    (popup.popupParsing && stem) ||
    entry?.root ||
    (popup.popupFrequency && entry) ||
    isAramaic(word) ||
    isQere ||
    word.qereOnly;
  const box = popupPosition(rect, {
    width: window.innerWidth,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
  });

  const card = (
    <div
      dir="ltr"
      role="dialog"
      aria-label={`About ${displayText(word)}`}
      style={{ position: 'absolute', top: box.top, left: box.left, width: box.width, zIndex: 50 }}
      className="bg-bg-card border-2 border-primary/10 rounded-xl shadow-xl p-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-2">
        {/* The form as the page is showing it, so the popup and the line agree. */}
        <Hebrew className="text-2xl leading-tight">{wordText(word, cantillation)}</Hebrew>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="text-text-muted hover:text-text transition-colors text-xs mt-1"
        >
          ✕
        </button>
      </div>

      {/* The lemma's citation form — what a lexicon would list it under. */}
      {entry?.hebrew && (
        <p className="mt-0.5">
          <Hebrew className="text-base">{entry.hebrew}</Hebrew>
          {entry.xlit && <span className="text-xs text-text-muted ms-2 italic">{entry.xlit}</span>}
        </p>
      )}

      {/* A name with no English gloss has its transliteration as one, and
          that is already on the line above. */}
      {popup.popupGloss && gloss && gloss !== entry?.xlit && (
        <p className="text-sm text-text mt-2">{gloss}</p>
      )}

      {/* What this stem means, which is what a verb's gloss alone cannot say:
          חָזַק is "be or grow firm", and its Hiphil "make strong". */}
      {popup.popupGloss && stem && senses && (
        <p className="text-sm text-text mt-1" data-testid="stem-senses">
          {popup.popupParsing && (
            <span className="text-xs font-semibold text-text-muted me-1.5">{stem}</span>
          )}
          {senses.map((items) => items.join(', ')).join('; ')}
        </p>
      )}

      <Morphemes word={word} cantillation={cantillation} parsing={popup.popupParsing} />

      {hasFields && (
        <div className="space-y-1 border-t-2 border-primary/5 pt-2">
          {popup.popupParsing && stem && <Field label="Stem">{stem}</Field>}
          {entry?.root && (
            <Field label="Root">
              <Hebrew>{entry.root}</Hebrew>
            </Field>
          )}
          {popup.popupFrequency && entry && (
            <p className="text-xs text-text-muted">
              {entry.count.toLocaleString()}× in the Hebrew Bible
            </p>
          )}
          {isAramaic(word) && <p className="text-xs text-text-muted">Aramaic</p>}

          {/* Ketiv and qere, only where they differ — which is the only case the
            corpus records one at all. */}
          {isQere && (
            <Field label="Ketiv">
              {/* The ketiv is the consonantal text as written — unpointed, and so
                unaccented whatever the toggle says. */}
              <Hebrew>{displayText(word)}</Hebrew>
              <span className="mx-1">·</span>
              <span className="font-semibold">Qere</span>{' '}
              <Hebrew>{wordText(word, cantillation)}</Hebrew>
            </Field>
          )}
          {word.qereOnly && <Field label="Qere">read, though not written</Field>}
        </div>
      )}

      <a
        href="/flashcards"
        className="mt-3 block text-center text-xs px-3 py-1.5 rounded-lg border border-primary/30 text-primary hover:bg-primary/5 transition-colors"
      >
        Study in Flashcards →
      </a>
    </div>
  );

  return createPortal(card, document.body);
}
