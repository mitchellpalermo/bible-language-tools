import ChapterPicker from '@tools/shared/components/ChapterPicker';
import { findDeck } from '@tools/shared/custom-decks';
import { describeSource } from '@tools/shared/deck-source';
import { checkGlossAnswer } from '@tools/shared/gloss-answer';
import {
  type AnswerMode,
  type FlashcardSessionEvent,
  type FlashcardStorage,
  type StudyMode,
  useFlashcardSession,
} from '@tools/shared/use-flashcard-session';
import { useSourcedDeck } from '@tools/shared/use-sourced-deck';
import { useStoredState } from '@tools/shared/use-stored-state';
import posthog from 'posthog-js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type CustomDeck, loadCustomDecks } from '../data/customDecks';
import {
  loadSRSStore,
  loadStats,
  newCard,
  normalizeKey,
  saveSRSStore,
  saveStats,
} from '../data/srs';
import { type TextbookId, wordsInChapters } from '../data/textbooks';
import { type VocabWord, vocabulary } from '../data/vocabulary-all';
import { loadGreekSource } from '../lib/book-deck';
import { deckChapterMemory } from '../lib/deck-chapters';
import { DEFAULT_SELECTION, loadSelection, saveSelection, textbookOf } from '../lib/deck-selection';
import { loadFlashcardSettings, saveFlashcardSettings } from '../lib/flashcard-settings';
import {
  DEFAULT_FREQ_PRESET,
  FREQ_PRESETS,
  type FreqFilter,
  matchFreq,
  matchPos,
} from '../lib/vocab-filters';
import DeckBuilder from './DeckBuilder';
import DeckVerse, { bookName } from './DeckVerse';
import ErrorBoundary from './ErrorBoundary';
import {
  AnswerModeToggle,
  AnswerRow,
  DirectionToggle,
  FilterPanel,
  FiltersButton,
  FreqPresetRow,
  KeyboardHints,
  PartOfSpeechSwitch,
  SessionComplete,
  SessionFooter,
  StatsBar,
  StudyModeTabs,
  VerseSwitch,
} from './FlashcardParts';
import TextbookDecks from './TextbookDecks';
import VocabCard, { type Direction } from './VocabCard';

// The session itself — dealing, grading, the drill modes, typed-answer state
// and the keyboard — is `useFlashcardSession` in @tools/shared (#87). This file
// is the Greek card, the deck and filter controls, the marking of a typed
// answer, and the mapping onto this app's storage keys and analytics events.
// The controls around the card are `FlashcardParts`, shared with a focus
// passage's Vocab tab (#292).

export { DEFAULT_FREQ_PRESET, FREQ_PRESETS };

/** The SRS store key for a word. */
const srsKey = (word: VocabWord) => normalizeKey(word.greek);

const STORAGE: FlashcardStorage = {
  loadStore: loadSRSStore,
  saveStore: saveSRSStore,
  loadStats,
  saveStats,
};

/** What the student is asked to produce: the back of the card. */
function expectedAnswer(word: VocabWord, direction: Direction): string {
  return direction === 'gr-en' ? word.gloss : word.greek;
}

// ─── Component ────────────────────────────────────────────────────────────────

function FlashcardsInner() {
  // Mode / direction
  const [studyMode, setStudyMode] = useState<StudyMode>('srs');
  const [answerMode, setAnswerMode] = useState<AnswerMode>('flip');
  const [direction, setDirection] = useState<Direction>('gr-en');

  // Filters
  const [freqFilter, setFreqFilter] = useState<FreqFilter>(DEFAULT_FREQ_PRESET.filter);
  const [posFilter, setPosFilter] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  // Card face — how much of the card is visible before you answer. Distinct
  // from the part-of-speech *filter* above: that decides which words are in the
  // deck, this decides what a card gives away.
  const [cardFace, setCardFace] = useState(loadFlashcardSettings);
  const { showPartOfSpeech, showVerse } = cardFace;

  const toggleSetting = useCallback((field: 'showPartOfSpeech' | 'showVerse') => {
    setCardFace((prev) => {
      const next = { ...prev, [field]: !prev[field] };
      saveFlashcardSettings(next);
      return next;
    });
  }, []);

  // Custom decks
  const [customDecks, setCustomDecks] = useState<CustomDeck[]>(() => loadCustomDecks());
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [showDeckBuilder, setShowDeckBuilder] = useState(false);
  const activeDeck = findDeck(customDecks, activeDeckId);

  // A deck built from a book or passage (#267, #270): its text, the chapters
  // chosen for it (remembered per deck on this browser), and its verses.
  const sourced = useSourcedDeck(activeDeck, loadGreekSource, deckChapterMemory);

  // Textbook chapter decks (#228). The selection is stored, and read after
  // hydration. A custom deck, while one is on, is the deck: the textbook waits
  // behind it and comes back when the custom deck is switched off.
  const [selection, setSelection] = useStoredState(loadSelection, DEFAULT_SELECTION, saveSelection);
  const textbookId = activeDeckId === null ? textbookOf(selection) : null;
  const selectTextbook = useCallback(
    (textbook: TextbookId | null) => {
      setSelection((prev) => ({ ...prev, deck: textbook ?? 'all' }));
      if (textbook !== null) setActiveDeckId(null);
    },
    [setSelection],
  );

  const inputRef = useRef<HTMLInputElement>(null);

  // ─── Filtered vocabulary ────────────────────────────────────────────────────

  const filteredVocab = useMemo(() => {
    if (activeDeckId !== null) {
      if (!activeDeck) return [];
      const keySet = new Set(activeDeck.wordKeys);
      // Narrowed to the chosen chapters of its source, when it has one.
      return sourced.narrow(
        vocabulary.filter(
          (w) => keySet.has(normalizeKey(w.greek)) && matchPos(w.partOfSpeech, posFilter),
        ),
        srsKey,
      );
    }
    // A textbook's chapters are already a deliberate set, so the frequency
    // band does not narrow them (the default band would empty most chapters).
    // The part-of-speech filter still does, as it does for a custom deck.
    if (textbookId !== null) {
      return wordsInChapters(textbookId, selection.chapters, selection.categories).filter((w) =>
        matchPos(w.partOfSpeech, posFilter),
      );
    }
    return vocabulary.filter(
      (w) => matchFreq(w.frequency, freqFilter) && matchPos(w.partOfSpeech, posFilter),
    );
  }, [freqFilter, posFilter, activeDeckId, activeDeck, sourced.narrow, textbookId, selection]);

  // ─── Session ─────────────────────────────────────────────────────────────────

  // The words of the active custom deck, so editing a deck's words deals a new
  // session and renaming it does not. Sorted: the same words in another order
  // are the same deck.
  const activeDeckWordKeys = activeDeck ? [...activeDeck.wordKeys].sort() : [];

  const onEvent = (event: FlashcardSessionEvent) => {
    switch (event.type) {
      case 'session_started':
        posthog.capture('flashcard_session_started', {
          deck_size: event.deckSize,
          study_mode: event.studyMode,
          // Only a textbook session says which deck: the event is unchanged otherwise.
          ...(textbookId !== null && {
            deck: textbookId,
            chapters: selection.chapters.length || 'all',
          }),
          // A deck built from the text, narrowed by chapter (#270).
          ...(activeDeck?.source && {
            deck: 'custom-source',
            chapters: sourced.chapters.length || 'all',
          }),
        });
        break;
      case 'reviewed':
        posthog.capture('flashcard_reviewed', {
          result: event.result,
          grade: event.grade,
          interval_days: event.intervalDays,
        });
        break;
      case 'drilled':
        posthog.capture('flashcard_reviewed', {
          result: event.result,
          study_mode: event.studyMode,
          first_attempt: event.firstAttempt,
        });
        break;
      case 'missed_added_to_review':
        posthog.capture('flashcard_missed_added_to_review', {
          count: event.count,
          study_mode: event.studyMode,
        });
        break;
    }
  };

  const {
    card,
    index,
    queue,
    flipped,
    flip: handleFlip,
    revealed,
    typedAnswer,
    setTypedAnswer,
    answerResult,
    submitTyped: handleTypeSubmit,
    review: handleReview,
    drill: handleDrill,
    sessionScore,
    sessionDone,
    startSession,
    finish,
    srsStore,
    stats,
    dueCount,
    newCount,
    accuracy,
    missedNotInReview,
    addMissedToReview,
    addedToReview,
  } = useFlashcardSession<VocabWord, boolean>({
    words: filteredVocab,
    getKey: srsKey,
    studyMode,
    // The inputs that define the deck. Direction, answer mode and the card
    // face are left out: they change how a card is asked, not which cards.
    // The textbook and its chapters are compared by value, so picking what is
    // already picked keeps the session.
    restartKey: JSON.stringify([
      freqFilter,
      posFilter,
      activeDeckId,
      activeDeckWordKeys,
      textbookId,
      textbookId === null ? [] : selection.chapters,
      // The chosen chapters of a deck built from the text (#270).
      sourced.restartPart,
    ]),
    storage: STORAGE,
    onEvent,
    answerMode,
    // Read at Check time, so the direction toggle applies to the card on screen.
    // The marking rule is shared with hebrew.tools: `@tools/shared/gloss-answer`.
    checkAnswer: (input, word) => checkGlossAnswer(input, expectedAnswer(word, direction)),
  });

  // Keep the type input focused on every new card, so a typed session never
  // needs a tap between answers. `answerResult` covers a one-card Endless deck,
  // where the next round deals the same card back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new card is the trigger
  useEffect(() => {
    if (answerMode === 'type' && !sessionDone && answerResult === null) {
      inputRef.current?.focus();
    }
  }, [answerMode, sessionDone, card, answerResult]);

  // ─── Derived values ──────────────────────────────────────────────────────────

  const back = card ? expectedAnswer(card, direction) : '';
  const hasActiveFilters =
    freqFilter !== 'all' || posFilter.length > 0 || activeDeckId !== null || textbookId !== null;
  const activePreset = FREQ_PRESETS.find((p) => p.filter === freqFilter) ?? FREQ_PRESETS[0];

  // ─── Session complete screen ─────────────────────────────────────────────────

  if (sessionDone) {
    return (
      <SessionComplete
        studyMode={studyMode}
        sessionScore={sessionScore}
        caughtUp={dueCount === 0 && newCount === 0}
        addedToReview={addedToReview}
        missedNotInReview={missedNotInReview.length}
        onAddMissed={addMissedToReview}
        onStudyAgain={startSession}
        onStudyAll={() => setStudyMode('all')}
      />
    );
  }

  // ─── Empty state ─────────────────────────────────────────────────────────────

  if (!card && sourced.pending) {
    return <p className="text-center py-16 text-text-muted">Loading the chapters…</p>;
  }

  if (!card) {
    return (
      <div className="text-center py-16 space-y-4">
        <p className="text-lg text-text-muted">
          {studyMode === 'srs'
            ? "You're all caught up — no cards due for review."
            : 'No cards match the current filters.'}
        </p>
        {studyMode === 'srs' && (
          <button
            onClick={() => setStudyMode('all')}
            className="px-5 py-2.5 bg-grape text-white rounded-lg hover:opacity-90 transition-opacity font-semibold shadow-sm"
          >
            Study ahead anyway
          </button>
        )}
        {studyMode !== 'srs' && hasActiveFilters && (
          <button
            onClick={() => {
              setFreqFilter('all');
              setPosFilter([]);
              setActiveDeckId(null);
              selectTextbook(null);
            }}
            className="px-5 py-2.5 border-2 border-gray-200 rounded-lg hover:bg-gray-50 transition-colors font-medium"
          >
            Clear filters
          </button>
        )}
      </div>
    );
  }

  // ─── Main render ─────────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      {/* ── Top controls bar ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StudyModeTabs studyMode={studyMode} onChange={setStudyMode} />

        <div className="flex flex-wrap items-center gap-2">
          <DirectionToggle direction={direction} onChange={setDirection} />
          <AnswerModeToggle answerMode={answerMode} onChange={setAnswerMode} />
          <PartOfSpeechSwitch
            checked={showPartOfSpeech}
            onChange={() => toggleSetting('showPartOfSpeech')}
          />

          {/* The verse on reveal (#267): only a deck built from the text has one. */}
          {activeDeck?.source && (
            <VerseSwitch
              checked={showVerse}
              onChange={() => toggleSetting('showVerse')}
              title="Show a verse from the deck's text with the answer."
            />
          )}

          <FiltersButton
            label={freqFilter !== 'all' && textbookId === null ? activePreset.label : 'Filters'}
            active={hasActiveFilters}
            open={showFilters}
            onClick={() => {
              setShowFilters((f) => !f);
              setShowDeckBuilder(false);
            }}
          />
        </div>
      </div>

      {/* ── Preset selector ───────────────────────────────────────────────── */}
      {/* Hidden while a textbook is the deck: a frequency band does not narrow a chapter. */}
      <FreqPresetRow
        value={freqFilter}
        onChange={setFreqFilter}
        words={vocabulary}
        hidden={textbookId !== null}
      />

      {/* ── Textbook row and chapter picker ──────────────────────────────── */}
      <TextbookDecks
        active={textbookId}
        chapters={selection.chapters}
        onTextbookChange={selectTextbook}
        onChaptersChange={(chapters) => setSelection((prev) => ({ ...prev, chapters }))}
        wordCount={filteredVocab.length}
      />

      {/* ── My Decks row ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-text-muted uppercase tracking-wider shrink-0">
          My Decks
        </span>
        {customDecks.map((deck) => {
          const active = activeDeckId === deck.id;
          return (
            <button
              key={deck.id}
              onClick={() => setActiveDeckId(active ? null : deck.id)}
              aria-pressed={active}
              className={`px-3 py-1 rounded-full text-sm border-2 font-medium transition-colors ${
                active
                  ? 'bg-grape text-white border-grape'
                  : 'border-indigo-100 text-text-muted hover:border-grape/40 hover:text-text'
              }`}
            >
              {deck.name}
              <span className={`ml-1 text-xs ${active ? 'text-white/70' : 'text-text-muted'}`}>
                ({deck.wordKeys.length})
              </span>
            </button>
          );
        })}
        <button
          onClick={() => {
            setShowDeckBuilder((d) => !d);
            setShowFilters(false);
          }}
          aria-label="Manage custom decks"
          className={`px-3 py-1 rounded-full text-sm border-2 border-dashed font-medium transition-colors ${
            showDeckBuilder
              ? 'border-grape/40 text-grape bg-grape/5'
              : 'border-indigo-200 text-text-muted hover:border-grape/40 hover:text-text'
          }`}
        >
          {customDecks.length === 0 ? '+ Create deck' : 'Manage'}
        </button>
      </div>

      {/* ── Chapters of a deck built from the text (#270) ─────────────────── */}
      {/* A chapter is a filter over the deck's words: a word in several
          chapters is in each of them, as one card with one schedule. */}
      {activeDeck && sourced.text && sourced.pickerChapters && (
        <ChapterPicker
          textbook={{
            id: activeDeck.id,
            shortTitle: activeDeck.name,
            title: describeSource(
              sourced.text.index.range,
              sourced.text.book,
              bookName(sourced.text.index.range.book),
            ),
            authors: 'SBL Greek New Testament',
            unitLabel: 'Ch.',
          }}
          chapters={sourced.pickerChapters}
          selected={sourced.chapters}
          onChange={sourced.setChapters}
          wordCount={filteredVocab.length}
          accent="var(--color-grape, #7C3AED)"
        />
      )}

      {/* ── Filter panel ──────────────────────────────────────────────────── */}
      {/* Counted over the whole vocabulary, as the presets are. A textbook's
          chapters are not narrowed by frequency, so that section hides. */}
      {showFilters && (
        <FilterPanel
          words={vocabulary}
          freqFilter={freqFilter}
          onFreqChange={setFreqFilter}
          posFilter={posFilter}
          onPosChange={setPosFilter}
          matchCount={filteredVocab.length}
          hasActiveFilters={hasActiveFilters}
          onClear={() => {
            setFreqFilter('all');
            setPosFilter([]);
            setActiveDeckId(null);
            selectTextbook(null);
          }}
          hideFrequency={textbookId !== null}
        />
      )}

      {/* ── Deck builder panel ───────────────────────────────────────────── */}
      {showDeckBuilder && (
        <DeckBuilder
          decks={customDecks}
          activeDeckId={activeDeckId}
          onActivateDeck={(id) => {
            setActiveDeckId(id);
            setShowDeckBuilder(false);
          }}
          onDecksChange={setCustomDecks}
          onClose={() => setShowDeckBuilder(false)}
        />
      )}

      {/* ── Stats bar ─────────────────────────────────────────────────────── */}
      <StatsBar
        studyMode={studyMode}
        dueCount={dueCount}
        newCount={newCount}
        sessionScore={sessionScore}
        index={index}
        queueLength={queue.length}
        stats={stats}
        accuracy={accuracy}
      />

      {/* ── Card ──────────────────────────────────────────────────────────── */}
      <VocabCard
        card={card}
        direction={direction}
        answerMode={answerMode}
        flipped={flipped}
        revealed={revealed}
        onFlip={handleFlip}
        showPartOfSpeech={showPartOfSpeech}
        back={back}
        typed={{
          value: typedAnswer,
          onChange: setTypedAnswer,
          onSubmit: handleTypeSubmit,
          result: answerResult,
          inputRef,
        }}
      />

      {/* ── The word in its text (#267) ───────────────────────────────────── */}
      {/* Part of the answer, so only once revealed. Keyed by card, so the next
          card starts on its own first occurrence. */}
      {revealed && showVerse && sourced.text && (
        <DeckVerse
          key={srsKey(card)}
          text={sourced.text}
          occurrences={sourced.occurrencesOf(srsKey(card))}
          headword={card.greek}
        />
      )}

      {/* ── Action buttons ────────────────────────────────────────────────── */}
      {revealed && (
        <AnswerRow
          studyMode={studyMode}
          card={srsStore[srsKey(card)] ?? newCard(srsKey(card))}
          onGrade={handleReview}
          onDrill={handleDrill}
        />
      )}

      <KeyboardHints answerMode={answerMode} studyMode={studyMode} />

      <SessionFooter studyMode={studyMode} onRestart={startSession} onFinish={finish} />
    </div>
  );
}

export default function Flashcards() {
  return (
    <ErrorBoundary component="Flashcards">
      <FlashcardsInner />
    </ErrorBoundary>
  );
}
