// The controls around a flashcard session, drawn the same wherever Greek words
// are studied: /flashcards and a focus passage's Vocab tab (#292). Each part
// is the markup /flashcards had, moved here unchanged, so the two pages cannot
// drift apart again. The session itself is `useFlashcardSession`; the card is
// `VocabCard`. What differs by page (decks, textbooks, which words are in
// play) stays in the page.

import DrillButtons from '@tools/shared/components/DrillButtons';
import GradeButtons from '@tools/shared/components/GradeButtons';
import ScrollIntoView from '@tools/shared/components/ScrollIntoView';
import StudyOptions from '@tools/shared/components/StudyOptions';
import ToggleSwitch from '@tools/shared/components/ToggleSwitch';
import type { SRSCard, StudyStats } from '@tools/shared/srs';
import type {
  AnswerMode,
  FlashcardSession,
  SessionScore,
  StudyMode,
} from '@tools/shared/use-flashcard-session';
import { STREAK_THRESHOLD } from '../data/srs';
import type { VocabWord } from '../data/vocabulary-all';
import {
  ALL_POS,
  FREQ_FILTERS,
  FREQ_PRESETS,
  type FreqFilter,
  matchFreq,
} from '../lib/vocab-filters';
import type { Direction } from './VocabCard';

const ACCENT = 'var(--color-grape, #7C3AED)';

const STUDY_MODES: { mode: StudyMode; label: string }[] = [
  { mode: 'srs', label: 'SRS Review' },
  { mode: 'all', label: 'Study All' },
  { mode: 'endless', label: 'Endless' },
];

/** The words a filter chip counts: only the frequency and part of speech are read. */
type Countable = Pick<VocabWord, 'frequency' | 'partOfSpeech'>;

// ─── Top controls ─────────────────────────────────────────────────────────────

export function StudyModeTabs({
  studyMode,
  onChange,
}: {
  studyMode: StudyMode;
  onChange: (mode: StudyMode) => void;
}) {
  return (
    <div className="flex gap-1 bg-white border border-indigo-100 p-1 rounded-xl shadow-sm">
      {STUDY_MODES.map(({ mode, label }) => (
        <button
          key={mode}
          onClick={() => onChange(mode)}
          aria-pressed={studyMode === mode}
          className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${
            studyMode === mode ? 'bg-grape text-white shadow-sm' : 'text-text-muted hover:text-text'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function DirectionToggle({
  direction,
  onChange,
}: {
  direction: Direction;
  onChange: (direction: Direction) => void;
}) {
  return (
    <div className="flex gap-1 bg-white border border-indigo-100 p-1 rounded-xl shadow-sm">
      {(['gr-en', 'en-gr'] as Direction[]).map((d) => (
        <button
          key={d}
          onClick={() => onChange(d)}
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
            direction === d ? 'bg-grape text-white shadow-sm' : 'text-text-muted hover:text-text'
          }`}
        >
          {d === 'gr-en' ? 'Greek → English' : 'English → Greek'}
        </button>
      ))}
    </div>
  );
}

export function AnswerModeToggle({
  answerMode,
  onChange,
}: {
  answerMode: AnswerMode;
  onChange: (mode: AnswerMode) => void;
}) {
  return (
    <div className="flex gap-1 bg-white border border-indigo-100 p-1 rounded-xl shadow-sm">
      {(['flip', 'type'] as AnswerMode[]).map((m) => (
        <button
          key={m}
          onClick={() => onChange(m)}
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
            answerMode === m ? 'bg-grape text-white shadow-sm' : 'text-text-muted hover:text-text'
          }`}
        >
          {m === 'flip' ? 'Flip' : 'Type'}
        </button>
      ))}
    </div>
  );
}

/**
 * Card face. The part of speech is on the answer side either way — this
 * decides only whether it is also on the front. A switch rather than a button
 * because it is a setting that stays put — and because the Part of Speech
 * *filter* in the panel is a row of chips, which this must not be mistaken for.
 * One stored setting (`showPartOfSpeech`) on every page that draws it.
 */
export function PartOfSpeechSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <div className="flex items-center bg-white border border-indigo-100 px-3 py-1 rounded-xl shadow-sm">
      <ToggleSwitch
        checked={checked}
        onChange={onChange}
        label="Part of speech"
        accent={ACCENT}
        title="Show the part of speech on the front of the card. It is always shown with the answer."
      />
    </div>
  );
}

/** The verse on reveal (#267): shown only where the words have a text. */
export function VerseSwitch({
  checked,
  onChange,
  title,
}: {
  checked: boolean;
  onChange: () => void;
  title: string;
}) {
  return (
    <div className="flex items-center bg-white border border-indigo-100 px-3 py-1 rounded-xl shadow-sm">
      <ToggleSwitch
        checked={checked}
        onChange={onChange}
        label="Verse"
        accent={ACCENT}
        title={title}
      />
    </div>
  );
}

// ─── Filters ──────────────────────────────────────────────────────────────────

/** The frequency presets, each with how many of `words` it holds. */
export function FreqPresetRow({
  value,
  onChange,
  words,
  hidden,
}: {
  value: FreqFilter;
  onChange: (filter: FreqFilter) => void;
  words: readonly Countable[];
  hidden?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" hidden={hidden}>
      <span className="text-xs font-bold text-text-muted uppercase tracking-wider shrink-0">
        Preset
      </span>
      {FREQ_PRESETS.map((preset) => {
        const active = value === preset.filter;
        const count =
          preset.filter !== 'all'
            ? words.filter((w) => matchFreq(w.frequency, preset.filter)).length
            : null;
        return (
          <button
            key={preset.id}
            onClick={() => onChange(preset.filter)}
            aria-pressed={active}
            className={`px-3 py-1 rounded-full text-sm border-2 font-medium transition-colors ${
              active
                ? 'bg-grape text-white border-grape'
                : 'border-indigo-100 text-text-muted hover:border-grape/40 hover:text-text'
            }`}
          >
            {preset.label}
            {count !== null && (
              <span className={`ml-1 text-xs ${active ? 'text-white/70' : 'text-text-muted'}`}>
                ({count})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The filters: frequency bands and part-of-speech chips, each counted over
 * `words`, the words the filters narrow. A part of speech none of them has
 * gets no chip. Drawn inside the Study options panel, which is its card.
 */
export function FilterPanel({
  words,
  freqFilter,
  onFreqChange,
  posFilter,
  onPosChange,
  matchCount,
  hasActiveFilters,
  onClear,
  hideFrequency,
}: {
  words: readonly Countable[];
  freqFilter: FreqFilter;
  onFreqChange: (filter: FreqFilter) => void;
  posFilter: readonly string[];
  onPosChange: (filter: string[]) => void;
  /** How many words the filters leave. */
  matchCount: number;
  hasActiveFilters: boolean;
  onClear: () => void;
  hideFrequency?: boolean;
}) {
  return (
    <div className="space-y-4">
      <div hidden={hideFrequency}>
        <p className="text-xs font-bold text-text-muted uppercase tracking-wider mb-2">
          Frequency (occurrences in GNT)
        </p>
        <div className="flex flex-wrap gap-2">
          {FREQ_FILTERS.map((f) => {
            const count = words.filter((w) => matchFreq(w.frequency, f)).length;
            return (
              <button
                key={f}
                onClick={() => onFreqChange(f)}
                className={`px-3 py-1 rounded-full text-sm border-2 font-medium transition-colors ${
                  freqFilter === f
                    ? 'bg-grape text-white border-grape'
                    : 'border-indigo-100 text-text-muted hover:border-grape/40 hover:text-text'
                }`}
              >
                {f === 'all' ? 'All' : `${f}×`}{' '}
                <span
                  className={`text-xs ${freqFilter === f ? 'text-white/70' : 'text-text-muted'}`}
                >
                  ({count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-xs font-bold text-text-muted uppercase tracking-wider mb-2">
          Part of Speech
        </p>
        <div className="flex flex-wrap gap-2">
          {ALL_POS.map((pos) => {
            const count = words.filter((w) => w.partOfSpeech === pos).length;
            if (count === 0) return null;
            const active = posFilter.includes(pos);
            return (
              <button
                key={pos}
                onClick={() =>
                  onPosChange(active ? posFilter.filter((p) => p !== pos) : [...posFilter, pos])
                }
                className={`px-3 py-1 rounded-full text-sm border-2 font-medium transition-colors ${
                  active
                    ? 'bg-grape text-white border-grape'
                    : 'border-indigo-100 text-text-muted hover:border-grape/40 hover:text-text'
                }`}
              >
                {pos}{' '}
                <span className={`text-xs ${active ? 'text-white/70' : 'text-text-muted'}`}>
                  ({count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between pt-1">
        <p className="text-sm text-text-muted">
          <strong className="text-text">{matchCount}</strong> words match
        </p>
        {hasActiveFilters && (
          <button
            onClick={onClear}
            className="text-sm text-coral hover:opacity-80 font-semibold transition-opacity"
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Study options (#295) ──────────────────────────────────────────────────

const DIRECTION_LABEL: Record<Direction, string> = {
  'gr-en': 'Greek → English',
  'en-gr': 'English → Greek',
};

/** A frequency band as the summary names it: the preset's label where one matches. */
function freqLabel(filter: FreqFilter): string {
  return FREQ_PRESETS.find((p) => p.filter === filter)?.label ?? `${filter}×`;
}

/**
 * The study-mode tabs, and every other setting folded behind one button whose
 * line says what is set: direction, Flip / Type, the card-face switches, the
 * frequency and the filters. Both Greek pages draw it, so they stay one design.
 * The deck rows are the page's and stay outside, above it.
 */
export function StudyOptionsPanel({
  studyMode,
  onStudyModeChange,
  direction,
  onDirectionChange,
  answerMode,
  onAnswerModeChange,
  showPartOfSpeech,
  onTogglePartOfSpeech,
  verse,
  words,
  freqFilter,
  onFreqChange,
  hideFrequency,
  frequencyNarrows = true,
  posFilter,
  onPosChange,
  matchCount,
  hasActiveFilters,
  onClear,
}: {
  studyMode: StudyMode;
  onStudyModeChange: (mode: StudyMode) => void;
  direction: Direction;
  onDirectionChange: (direction: Direction) => void;
  answerMode: AnswerMode;
  onAnswerModeChange: (mode: AnswerMode) => void;
  showPartOfSpeech: boolean;
  onTogglePartOfSpeech: () => void;
  /** The Verse switch, where the words have a text; null where they do not. */
  verse: { checked: boolean; onChange: () => void; title: string } | null;
  /** The words the frequency and part-of-speech chips count. */
  words: readonly Countable[];
  freqFilter: FreqFilter;
  onFreqChange: (filter: FreqFilter) => void;
  /** A textbook deck: a frequency band does not narrow a chapter. */
  hideFrequency?: boolean;
  /**
   * Whether the band narrows the deck at all, so the summary names it only
   * then. A custom deck is studied whole, whatever the band.
   */
  frequencyNarrows?: boolean;
  posFilter: string[];
  onPosChange: (filter: string[]) => void;
  matchCount: number;
  hasActiveFilters: boolean;
  onClear: () => void;
}) {
  const filterCount = posFilter.length;
  return (
    <StudyOptions
      accent={ACCENT}
      leading={<StudyModeTabs studyMode={studyMode} onChange={onStudyModeChange} />}
      summary={[
        DIRECTION_LABEL[direction],
        answerMode === 'flip' ? 'Flip' : 'Type',
        showPartOfSpeech && 'Part of speech on front',
        verse !== null && !verse.checked && 'No verse',
        frequencyNarrows && !hideFrequency && freqFilter !== 'all' && freqLabel(freqFilter),
        filterCount > 0 && `${filterCount} ${filterCount === 1 ? 'filter' : 'filters'}`,
      ]}
    >
      <div className="flex flex-wrap items-center gap-2">
        <DirectionToggle direction={direction} onChange={onDirectionChange} />
        <AnswerModeToggle answerMode={answerMode} onChange={onAnswerModeChange} />
        <PartOfSpeechSwitch checked={showPartOfSpeech} onChange={onTogglePartOfSpeech} />
        {verse && <VerseSwitch {...verse} />}
      </div>
      <FreqPresetRow
        value={freqFilter}
        onChange={onFreqChange}
        words={words}
        hidden={hideFrequency}
      />
      <FilterPanel
        words={words}
        freqFilter={freqFilter}
        onFreqChange={onFreqChange}
        posFilter={posFilter}
        onPosChange={onPosChange}
        matchCount={matchCount}
        hasActiveFilters={hasActiveFilters}
        onClear={onClear}
        hideFrequency={hideFrequency}
      />
    </StudyOptions>
  );
}

// ─── Session ──────────────────────────────────────────────────────────────────

export function StatsBar({
  studyMode,
  dueCount,
  newCount,
  sessionScore,
  index,
  queueLength,
  stats,
  accuracy,
}: {
  studyMode: StudyMode;
  dueCount: number;
  newCount: number;
  sessionScore: SessionScore;
  index: number;
  queueLength: number;
  stats: StudyStats;
  accuracy: number | null;
}) {
  return (
    <div className="bg-bg-card rounded-2xl border-2 border-indigo-100 px-4 py-2.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-text-muted">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {studyMode === 'srs' ? (
            <>
              <span>
                Due: <strong className="text-grape">{dueCount}</strong>
              </span>
              <span className="hidden sm:inline text-indigo-200">|</span>
              <span>
                New: <strong className="text-primary">{newCount}</strong>
              </span>
              <span className="hidden sm:inline text-indigo-200">|</span>
            </>
          ) : studyMode === 'endless' ? (
            <>
              {/* "Card x/y" means nothing when the deck never ends. */}
              <span>
                Reviewed:{' '}
                <strong className="text-grape" data-testid="session-reviewed">
                  {sessionScore.known + sessionScore.learning}
                </strong>{' '}
                this session
              </span>
              <span className="hidden sm:inline text-indigo-200">|</span>
            </>
          ) : (
            <>
              <span>
                Card:{' '}
                <strong className="text-grape" data-testid="card-progress">
                  {index + 1}/{queueLength}
                </strong>
              </span>
              <span className="hidden sm:inline text-indigo-200">|</span>
            </>
          )}
          <span>
            Today:{' '}
            <strong className="text-text">
              {Math.min(stats.cardsStudiedToday, STREAK_THRESHOLD)}/{STREAK_THRESHOLD}
            </strong>
          </span>
          <span className="hidden sm:inline text-indigo-200">|</span>
          <span>
            Streak: <strong className="text-accent">{stats.streak}d</strong>
            {stats.cardsStudiedToday >= STREAK_THRESHOLD && (
              <span className="ml-1 text-jade text-xs font-bold">✓</span>
            )}
          </span>
          {accuracy !== null && (
            <>
              <span className="hidden sm:inline text-indigo-200">|</span>
              <span>
                Accuracy: <strong className="text-text">{accuracy}%</strong>
              </span>
            </>
          )}
        </div>
        <span className="text-xs shrink-0 font-medium">
          <span className="text-jade">✓ {sessionScore.known}</span>
          {' · '}
          <span className="text-coral">✗ {sessionScore.learning}</span>
        </span>
      </div>
    </div>
  );
}

/**
 * The SRS grades schedule the card, so they preview the interval each would
 * buy. A drill schedules nothing, so its row asks only whether the card should
 * come back this round.
 *
 * Type mode answers through the same row, and never on its own: every button
 * stays live whether or not the typed answer matched. Checking says whether
 * the spelling was right, not how hard the recall was, and the student is the
 * one who knows — the same reason /write leaves every grade button live.
 */
export function AnswerRow({
  studyMode,
  card,
  onGrade,
  onDrill,
}: {
  studyMode: StudyMode;
  /** The card's schedule, or a new card for a word never reviewed. */
  card: SRSCard;
  onGrade: FlashcardSession<VocabWord, boolean>['review'];
  onDrill: FlashcardSession<VocabWord, boolean>['drill'];
}) {
  // It mounts on reveal, and is scrolled into view then if it is off screen
  // (#295): on a phone it sits below the fold.
  return (
    <ScrollIntoView>
      {studyMode === 'srs' ? (
        <GradeButtons card={card} onGrade={onGrade} />
      ) : (
        <DrillButtons onAnswer={onDrill} />
      )}
    </ScrollIntoView>
  );
}

/** Keyboard hints (desktop only). */
export function KeyboardHints({
  answerMode,
  studyMode,
}: {
  answerMode: AnswerMode;
  studyMode: StudyMode;
}) {
  return (
    <p className="hidden sm:block text-xs text-text-muted text-center">
      Keyboard: <Kbd>{answerMode === 'flip' ? 'Space' : 'Enter'}</Kbd>{' '}
      {answerMode === 'flip' ? 'flip' : 'check answer'} · <Kbd>1</Kbd>–
      <Kbd>{studyMode === 'srs' ? '4' : '2'}</Kbd>{' '}
      {studyMode === 'srs' ? 'grade (Again, Hard, Good, Easy)' : 'answer (Missed, Got it)'}
    </p>
  );
}

export function SessionFooter({
  studyMode,
  onRestart,
  onFinish,
}: {
  studyMode: StudyMode;
  onRestart: () => void;
  onFinish: () => void;
}) {
  return (
    <div className="flex justify-center gap-4 pt-1">
      <button
        onClick={onRestart}
        className="text-sm text-text-muted hover:text-grape transition-colors font-medium"
      >
        Restart session
      </button>
      {/* Endless never ends by itself, so this is its way to the summary —
          and to the offer of putting missed words into SRS Review. */}
      {studyMode === 'endless' && (
        <button
          type="button"
          onClick={onFinish}
          className="text-sm text-text-muted hover:text-grape transition-colors font-medium"
        >
          Finish session
        </button>
      )}
      {/* Resetting lives on the account page, behind a typed confirmation. */}
      {studyMode === 'srs' && (
        <a
          href="/account#reset-progress"
          className="text-sm text-text-muted hover:text-grape transition-colors font-medium"
        >
          Manage SRS progress
        </a>
      )}
    </div>
  );
}

export function SessionComplete({
  studyMode,
  sessionScore,
  caughtUp,
  addedToReview,
  missedNotInReview,
  onAddMissed,
  onStudyAgain,
  onStudyAll,
}: {
  studyMode: StudyMode;
  sessionScore: SessionScore;
  /** SRS Review with nothing due and nothing new left. */
  caughtUp: boolean;
  addedToReview: number | null;
  missedNotInReview: number;
  onAddMissed: () => void;
  onStudyAgain: () => void;
  onStudyAll: () => void;
}) {
  const total = sessionScore.known + sessionScore.learning;
  const pct = total > 0 ? Math.round((sessionScore.known / total) * 100) : 0;
  return (
    <div className="text-center space-y-4 py-12">
      <div className="text-7xl font-bold" style={{ color: 'var(--color-grape)' }}>
        {pct}%
      </div>
      <h2 className="text-2xl font-bold text-text">Session Complete</h2>
      <p className="text-text-muted">
        {sessionScore.known} got it · {sessionScore.learning} still learning
      </p>
      {studyMode === 'srs' && caughtUp && (
        <p className="text-text-muted text-sm">
          You're all caught up! Check back tomorrow for more reviews.
        </p>
      )}
      {/* A drill never writes the schedule, so its misses would be gone by
          tomorrow. This is the bridge to spaced review: missed words not yet
          scheduled join SRS Review as new cards, due today. */}
      {studyMode !== 'srs' &&
        (addedToReview !== null ? (
          <p role="status" className="text-text-muted text-sm px-4">
            Added {addedToReview} {addedToReview === 1 ? 'word' : 'words'} to SRS Review.
            {addedToReview === 1 ? ' It comes' : ' They come'} up first in your next review.
          </p>
        ) : (
          missedNotInReview > 0 && (
            <div className="mx-auto max-w-sm bg-bg-card rounded-2xl border-2 border-indigo-100 px-4 py-4 space-y-3 shadow-sm">
              <p className="text-sm text-text">
                You missed {missedNotInReview}{' '}
                {missedNotInReview === 1 ? 'word that isn’t' : 'words that aren’t'} in your review
                schedule yet. Add {missedNotInReview === 1 ? 'it' : 'them'} so{' '}
                {missedNotInReview === 1 ? 'it keeps' : 'they keep'} coming back over the next few
                weeks, not just today.
              </p>
              <button
                type="button"
                onClick={onAddMissed}
                className="px-4 py-2 bg-grape text-white rounded-lg hover:opacity-90 transition-opacity font-semibold text-sm shadow-sm"
              >
                Add {missedNotInReview} to SRS Review
              </button>
            </div>
          )
        ))}
      <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2 px-4 sm:px-0">
        <button
          onClick={onStudyAgain}
          className="px-5 py-3 sm:py-2.5 bg-grape text-white rounded-lg hover:opacity-90 transition-opacity font-semibold shadow-sm"
        >
          Study Again
        </button>
        {studyMode === 'srs' && (
          <button
            onClick={onStudyAll}
            className="px-5 py-3 sm:py-2.5 border-2 border-grape/30 text-grape rounded-lg hover:bg-grape/5 transition-colors font-medium"
          >
            Study All Cards
          </button>
        )}
      </div>
    </div>
  );
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="bg-indigo-50 border border-indigo-100 px-1.5 rounded text-primary font-mono">
      {children}
    </kbd>
  );
}
