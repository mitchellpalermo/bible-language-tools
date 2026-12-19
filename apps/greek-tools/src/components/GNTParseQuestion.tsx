import { ParseProgress, ParseSelect } from '@tools/shared/components/ParseDrill';
import type { ReactNode } from 'react';
import { splitWordPunct } from '../data/morphgnt';
import type {
  GNTCase,
  GNTGender,
  GNTMood,
  GNTNumber,
  GNTParseAnswer,
  GNTParseItem,
  GNTPerson,
  GNTTense,
  GNTVoice,
} from '../lib/gnt-parse';
import {
  FINITE_MOODS,
  GNT_CASE_LABELS,
  GNT_CASES,
  GNT_GENDER_LABELS,
  GNT_GENDERS,
  GNT_MOOD_LABELS,
  GNT_MOODS,
  GNT_NUMBER_LABELS,
  GNT_NUMBERS,
  GNT_PERSON_LABELS,
  GNT_PERSONS,
  GNT_TENSE_LABELS,
  GNT_TENSES,
  GNT_VOICE_LABELS,
  GNT_VOICES,
} from '../lib/gnt-parse';

interface Props {
  item: GNTParseItem;
  index: number;
  total: number;
  answer: GNTParseAnswer;
  onChange: (a: GNTParseAnswer) => void;
  onSubmit: () => void;
  /**
   * Draw the verse above the form. Off where the verse is already on screen
   * with the target marked (/daily, #249), so it is not shown twice.
   */
  showContext?: boolean;
  /** Draw "1 of 20" above the form. Off where one word is asked on its own (#204). */
  showProgress?: boolean;
  /** More fields under the parse, before Submit: the reader's lexical form (#204). */
  extraFields?: ReactNode;
}

export default function GNTParseQuestion({
  item,
  index,
  total,
  answer,
  onChange,
  onSubmit,
  showContext = true,
  showProgress = true,
  extraFields,
}: Props) {
  const selectedMood = answer.mood as GNTMood | '';
  const isFiniteMood = selectedMood && FINITE_MOODS.includes(selectedMood);
  const isParticiple = selectedMood === 'participle';
  const isInfinitive = selectedMood === 'infinitive';

  // Clear conditional fields when mood changes
  function handleMoodChange(mood: GNTMood) {
    onChange({ ...answer, mood, person: '', number: '', parseCase: '', gender: '' });
  }

  const canSubmit = (() => {
    if (!answer.tense || !answer.voice || !answer.mood) return false;
    if (isFiniteMood) return !!(answer.person && answer.number);
    if (isParticiple) return !!(answer.parseCase && answer.number && answer.gender);
    if (isInfinitive) return true;
    return false;
  })();

  return (
    <div className="max-w-lg mx-auto space-y-6">
      {showProgress && <ParseProgress index={index} total={total} />}

      {/* ── Verse context ────────────────────────────────────────────────── */}
      {showContext && (
        <div className="bg-bg-card rounded-xl p-4">
          <p className="text-xs uppercase tracking-widest text-text-muted mb-3">{item.verseRef}</p>
          <p className="text-lg leading-relaxed" style={{ fontFamily: 'var(--font-greek)' }}>
            {item.verseWords.map((word, i) => {
              const [form, punct] = splitWordPunct(word.text);
              const isTarget = i === item.wordIndex;
              return (
                <span key={i}>
                  <span
                    style={
                      isTarget
                        ? {
                            color: 'var(--color-accent)',
                            fontWeight: 700,
                            textDecoration: 'underline',
                            textDecorationColor: 'var(--color-accent)',
                          }
                        : undefined
                    }
                  >
                    {form}
                  </span>
                  <span className="text-text-muted">{punct}</span>
                  {i < item.verseWords.length - 1 ? ' ' : ''}
                </span>
              );
            })}
          </p>
        </div>
      )}

      {/* ── Parse this form ──────────────────────────────────────────────── */}
      <div>
        <p className="text-xs uppercase tracking-widest text-text-muted mb-3">
          Parse the highlighted form
        </p>
        <p
          className="text-4xl font-bold mb-4"
          style={{ fontFamily: 'var(--font-greek)', color: 'var(--color-accent)' }}
        >
          {item.form}
        </p>

        <div className="grid grid-cols-2 gap-3">
          <ParseSelect<GNTTense>
            label="Tense"
            value={answer.tense}
            options={GNT_TENSES}
            labels={GNT_TENSE_LABELS}
            onChange={(v) => onChange({ ...answer, tense: v })}
          />
          <ParseSelect<GNTVoice>
            label="Voice"
            value={answer.voice}
            options={GNT_VOICES}
            labels={GNT_VOICE_LABELS}
            onChange={(v) => onChange({ ...answer, voice: v })}
          />
          <ParseSelect<GNTMood>
            label="Mood"
            value={answer.mood}
            options={GNT_MOODS}
            labels={GNT_MOOD_LABELS}
            onChange={handleMoodChange}
            className="col-span-2"
          />

          {/* Finite-only: person + number */}
          {isFiniteMood && (
            <>
              <ParseSelect<GNTPerson>
                label="Person"
                value={answer.person}
                options={GNT_PERSONS}
                labels={GNT_PERSON_LABELS}
                onChange={(v) => onChange({ ...answer, person: v })}
              />
              <ParseSelect<GNTNumber>
                label="Number"
                value={answer.number}
                options={GNT_NUMBERS}
                labels={GNT_NUMBER_LABELS}
                onChange={(v) => onChange({ ...answer, number: v })}
              />
            </>
          )}

          {/* Participle-only: case + number + gender */}
          {isParticiple && (
            <>
              <ParseSelect<GNTCase>
                label="Case"
                value={answer.parseCase}
                options={GNT_CASES}
                labels={GNT_CASE_LABELS}
                onChange={(v) => onChange({ ...answer, parseCase: v })}
              />
              <ParseSelect<GNTNumber>
                label="Number"
                value={answer.number}
                options={GNT_NUMBERS}
                labels={GNT_NUMBER_LABELS}
                onChange={(v) => onChange({ ...answer, number: v })}
              />
              <ParseSelect<GNTGender>
                label="Gender"
                value={answer.gender}
                options={GNT_GENDERS}
                labels={GNT_GENDER_LABELS}
                onChange={(v) => onChange({ ...answer, gender: v })}
                className="col-span-2"
              />
            </>
          )}
        </div>
        {extraFields}
      </div>

      {/* ── Submit ──────────────────────────────────────────────────────── */}
      <button
        onClick={onSubmit}
        disabled={!canSubmit}
        className={[
          'w-full py-3 rounded-xl text-base font-bold transition-colors',
          canSubmit
            ? 'bg-[var(--color-accent)] text-white hover:opacity-90'
            : 'bg-bg-card text-text-muted cursor-not-allowed',
        ].join(' ')}
      >
        Submit
      </button>
    </div>
  );
}
