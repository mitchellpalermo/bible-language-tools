// The question the GNT reader asks in parse-first mode (#204): /parse/gnt's
// question and feedback, plus the lexical form, in the shared dialog
// (`@tools/shared/components/ParseBeforeReveal`). The feedback is the reveal:
// it shows the full parsing, the lemma and its gloss.

import { ParseBeforeReveal } from '@tools/shared/components/ParseBeforeReveal';
import type { GNTParseItem } from '../lib/gnt-parse';
import { applyFinalSigma } from '../lib/greek-input';
import {
  emptyReaderAnswer,
  gradeReaderAnswer,
  type ReaderParseAnswer,
  type ReaderParseResult,
} from '../lib/reader-parse';
import GNTFeedback, { FeedbackRow } from './GNTFeedback';
import GNTParseQuestion from './GNTParseQuestion';
import GreekAnswerInput from './GreekAnswerInput';

export interface ReaderParseProps {
  item: GNTParseItem;
  onAnswer: (item: GNTParseItem, result: ReaderParseResult, shown: boolean) => void;
  onClose: () => void;
}

const LEXICAL_INPUT_CLASS =
  'w-full text-lg rounded-lg border px-3 py-2 bg-bg-card border-gray-200 focus:border-primary focus:outline-none';

const LEXICAL_INPUT_STYLE = { fontFamily: 'var(--font-greek)', color: 'var(--color-greek)' };

export default function ReaderParse({ item, onAnswer, onClose }: ReaderParseProps) {
  return (
    <ParseBeforeReveal<GNTParseItem, ReaderParseAnswer, ReaderParseResult>
      item={item}
      emptyAnswer={emptyReaderAnswer}
      grade={gradeReaderAnswer}
      onAnswer={onAnswer}
      onClose={onClose}
      label="Parse first"
      renderQuestion={({ item, answer, onChange, onSubmit }) => (
        <GNTParseQuestion
          item={item}
          index={0}
          total={1}
          showProgress={false}
          answer={answer}
          onChange={(parse) => onChange({ ...answer, ...parse })}
          onSubmit={onSubmit}
          extraFields={
            <label className="block mt-3">
              <span className="block text-xs font-semibold text-text-muted mb-1">Lexical form</span>
              <GreekAnswerInput
                value={answer.lexical}
                onChange={(lexical) => onChange({ ...answer, lexical })}
                ariaLabel="Lexical form"
                className={LEXICAL_INPUT_CLASS}
                style={LEXICAL_INPUT_STYLE}
              />
              <span className="block text-xs text-text-muted mt-1">
                Type on your keyboard: l → λ, q → θ, h → η, w → ω. Accents are not marked.
              </span>
            </label>
          }
        />
      )}
      renderFeedback={({ item, answer, result, onDone }) => (
        <GNTFeedback
          item={item}
          answer={answer}
          result={result}
          onNext={onDone}
          isLast
          nextLabel="Back to reading"
          extraRows={
            <FeedbackRow
              property="Lexical form"
              correct={result.lexical}
              given={applyFinalSigma(answer.lexical.trim()) || '—'}
              expected={item.lemma}
            />
          }
        />
      )}
    />
  );
}
