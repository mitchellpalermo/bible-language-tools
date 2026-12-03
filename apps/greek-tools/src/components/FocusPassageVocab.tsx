// A focus passage's Vocab tab: the passage's words studied as flashcards,
// inside the passage page (#292).
//
// It runs on the same parts as /flashcards: the session is
// `useFlashcardSession`, the card is `VocabCard`, and the controls around it
// are `FlashcardParts`. So a word reviewed here moves the same SRS card as on
// /flashcards, and the Part of speech switch is the same stored setting. What
// is the passage's own: which words are in play (every vocabulary word whose
// lemma occurs in the range), filters counted over those words with the
// frequency starting on All, the verse on reveal from the passage itself, and
// the `focus_vocab_*` analytics names.

import { checkGlossAnswer } from '@tools/shared/gloss-answer';
import { sourceKey, useDeckSource } from '@tools/shared/use-deck-source';
import {
  type AnswerMode,
  type FlashcardSessionEvent,
  type FlashcardStorage,
  type StudyMode,
  useFlashcardSession,
} from '@tools/shared/use-flashcard-session';
import posthog from 'posthog-js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FocusPassage } from '../data/focusPassages';
import {
  loadSRSStore,
  loadStats,
  newCard,
  normalizeKey,
  saveSRSStore,
  saveStats,
} from '../data/srs';
// The generated list, not `vocabulary-all`: a passage's words are found by
// MorphGNT lemma, and a hand-kept supplement word is not one.
import { vocabulary } from '../data/vocabulary';
import type { VocabWord } from '../data/vocabulary-all';
import { loadGreekSource } from '../lib/book-deck';
import { loadFlashcardSettings, saveFlashcardSettings } from '../lib/flashcard-settings';
import { FREQ_PRESETS, type FreqFilter, matchFreq, matchPos } from '../lib/vocab-filters';
import DeckVerse from './DeckVerse';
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
import VocabCard, { type Direction } from './VocabCard';

/**
 * A passage starts on All, so a session deals every word in it. /flashcards
 * starts on Top 100, which would hide most of a passage's words.
 */
export const PASSAGE_FREQ_DEFAULT: FreqFilter = 'all';

/** The SRS store key for a word: the same key /flashcards uses. */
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

/**
 * The analytics names this tab has always sent, kept so the passage's history
 * stays in one series. /flashcards sends `flashcard_*`.
 */
function captureEvent(event: FlashcardSessionEvent) {
  switch (event.type) {
    case 'session_started':
      posthog.capture('focus_vocab_session_started', {
        deck_size: event.deckSize,
        study_mode: event.studyMode,
      });
      break;
    case 'reviewed':
      posthog.capture('focus_vocab_reviewed', {
        result: event.result,
        grade: event.grade,
        interval_days: event.intervalDays,
      });
      break;
    case 'drilled':
      posthog.capture('focus_vocab_reviewed', {
        result: event.result,
        study_mode: event.studyMode,
        first_attempt: event.firstAttempt,
      });
      break;
    case 'missed_added_to_review':
      posthog.capture('focus_vocab_missed_added_to_review', {
        count: event.count,
        study_mode: event.studyMode,
      });
      break;
  }
}

export default function FocusPassageVocab({ passage }: { passage: FocusPassage }) {
  // The passage's text, indexed by card: which words occur in it, and where.
  // The same join a deck built from a passage uses (`greekKeysOf`).
  const { text, loading } = useDeckSource(passage, loadGreekSource);

  const passageVocab = useMemo<VocabWord[]>(
    () => (text ? vocabulary.filter((w) => text.index.occurrencesOf(srsKey(w)).length > 0) : []),
    [text],
  );

  // Mode / direction
  const [studyMode, setStudyMode] = useState<StudyMode>('srs');
  const [answerMode, setAnswerMode] = useState<AnswerMode>('flip');
  const [direction, setDirection] = useState<Direction>('gr-en');

  // Filters, counted over the passage's words.
  const [freqFilter, setFreqFilter] = useState<FreqFilter>(PASSAGE_FREQ_DEFAULT);
  const [posFilter, setPosFilter] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  // Card face: the same stored settings as /flashcards, so the Part of speech
  // switch turned on here is on there too. Nothing here is in a first render
  // (the text loads after mount), so reading storage in the initializer is safe.
  const [cardFace, setCardFace] = useState(loadFlashcardSettings);
  const { showPartOfSpeech, showVerse } = cardFace;
  const toggleSetting = useCallback((field: 'showPartOfSpeech' | 'showVerse') => {
    setCardFace((prev) => {
      const next = { ...prev, [field]: !prev[field] };
      saveFlashcardSettings(next);
      return next;
    });
  }, []);

  const inputRef = useRef<HTMLInputElement>(null);

  const filteredVocab = useMemo(
    () =>
      passageVocab.filter(
        (w) => matchFreq(w.frequency, freqFilter) && matchPos(w.partOfSpeech, posFilter),
      ),
    [passageVocab, freqFilter, posFilter],
  );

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
    // The inputs that define the deck: the passage, whether its words have
    // loaded, and the two filters. Direction, answer mode and the card face
    // change how a card is asked, not which cards.
    restartKey: JSON.stringify([sourceKey(passage), text !== null, freqFilter, posFilter]),
    storage: STORAGE,
    onEvent: captureEvent,
    answerMode,
    checkAnswer: (input, word) => checkGlossAnswer(input, expectedAnswer(word, direction)),
  });

  // Keep the type input focused on every new card, as /flashcards does.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new card is the trigger
  useEffect(() => {
    if (answerMode === 'type' && !sessionDone && answerResult === null) {
      inputRef.current?.focus();
    }
  }, [answerMode, sessionDone, card, answerResult]);

  const hasActiveFilters = freqFilter !== PASSAGE_FREQ_DEFAULT || posFilter.length > 0;
  const clearFilters = () => {
    setFreqFilter(PASSAGE_FREQ_DEFAULT);
    setPosFilter([]);
  };
  const activePreset = FREQ_PRESETS.find((p) => p.filter === freqFilter) ?? FREQ_PRESETS[0];

  if (loading) {
    return <p className="text-text-muted text-center py-16">Loading vocabulary…</p>;
  }

  if (passageVocab.length === 0) {
    return (
      <p className="text-text-muted text-center py-16">
        No vocabulary words found in this passage.
      </p>
    );
  }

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
            onClick={clearFilters}
            className="px-5 py-2.5 border-2 border-gray-200 rounded-lg hover:bg-gray-50 transition-colors font-medium"
          >
            Clear filters
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StudyModeTabs studyMode={studyMode} onChange={setStudyMode} />

        <div className="flex flex-wrap items-center gap-2">
          <DirectionToggle direction={direction} onChange={setDirection} />
          <AnswerModeToggle answerMode={answerMode} onChange={setAnswerMode} />
          <PartOfSpeechSwitch
            checked={showPartOfSpeech}
            onChange={() => toggleSetting('showPartOfSpeech')}
          />
          <VerseSwitch
            checked={showVerse}
            onChange={() => toggleSetting('showVerse')}
            title="Show a verse from the passage with the answer."
          />
          <FiltersButton
            label={freqFilter !== 'all' ? activePreset.label : 'Filters'}
            active={hasActiveFilters}
            open={showFilters}
            onClick={() => setShowFilters((f) => !f)}
          />
        </div>
      </div>

      <FreqPresetRow value={freqFilter} onChange={setFreqFilter} words={passageVocab} />

      {showFilters && (
        <FilterPanel
          words={passageVocab}
          freqFilter={freqFilter}
          onFreqChange={setFreqFilter}
          posFilter={posFilter}
          onPosChange={setPosFilter}
          matchCount={filteredVocab.length}
          hasActiveFilters={hasActiveFilters}
          onClear={clearFilters}
        />
      )}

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

      <VocabCard
        card={card}
        direction={direction}
        answerMode={answerMode}
        flipped={flipped}
        revealed={revealed}
        onFlip={handleFlip}
        showPartOfSpeech={showPartOfSpeech}
        back={expectedAnswer(card, direction)}
        typed={{
          value: typedAnswer,
          onChange: setTypedAnswer,
          onSubmit: handleTypeSubmit,
          result: answerResult,
          inputRef,
        }}
      />

      {/* The word in the passage (#267). Part of the answer, so only once
          revealed. Keyed by card, so the next card starts on its own first
          occurrence. */}
      {revealed && showVerse && text && (
        <DeckVerse
          key={srsKey(card)}
          text={text}
          occurrences={text.index.occurrencesOf(srsKey(card))}
          headword={card.greek}
        />
      )}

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
