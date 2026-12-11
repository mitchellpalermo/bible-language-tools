// The question a reader's parse-first mode asks when a verb is tapped (#204 on
// greek.tools, #191 on hebrew.tools), drawn as a dialog over the text: the
// app's own question, then, once answered, the app's own feedback, which is
// the reveal. It owns the flow, not the language:
//
// - A step is graded once. The answer reaches `onAnswer` when it is checked,
//   so a student who closes the feedback without reading it has still been
//   counted.
// - "Show me" grades the empty answer and counts as a miss, so a student who
//   cannot start still reaches what the word is (the step drill's rule).
// - Closing the question before checking reports nothing. The page decides
//   what that means; the readers ask again on the next tap.
// - Escape, the close button and a click on the backdrop all close it, and
//   focus goes back to where it was.
//
// Each app supplies the item, an empty answer, grading, and the two screens it
// already draws on its own parse drill. Rendered in a portal, so it is never
// in a server render. Styled inline on fallback-bearing tokens, like the rest
// of ParseDrill, because Tailwind does not scan this package.

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface RevealQuestionProps<Item, Answer> {
  item: Item;
  answer: Answer;
  onChange: (answer: Answer) => void;
  onSubmit: () => void;
}

export interface RevealFeedbackProps<Item, Answer, Result> {
  item: Item;
  answer: Answer;
  result: Result;
  /** True when the student pressed "Show me" rather than answering. */
  shown: boolean;
  /** Back to the text. */
  onDone: () => void;
}

export interface ParseBeforeRevealProps<Item, Answer, Result extends { allCorrect: boolean }> {
  item: Item;
  emptyAnswer: () => Answer;
  grade: (item: Item, answer: Answer) => Result;
  renderQuestion: (props: RevealQuestionProps<Item, Answer>) => ReactNode;
  renderFeedback: (props: RevealFeedbackProps<Item, Answer, Result>) => ReactNode;
  /** The graded answer, once, when it is checked or shown. */
  onAnswer?: (item: Item, result: Result, shown: boolean) => void;
  onClose: () => void;
  /** The dialog's accessible name. */
  label?: string;
  showMeLabel?: string;
}

const BACKDROP = {
  position: 'fixed',
  inset: 0,
  zIndex: 60,
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'center',
  padding: '1rem',
  overflowY: 'auto',
  background: 'rgba(15, 23, 42, 0.35)',
} as const;

const PANEL = {
  position: 'relative',
  width: '100%',
  maxWidth: '34rem',
  margin: 'auto 0',
  padding: '1.25rem',
  borderRadius: '1rem',
  background: 'var(--color-bg, #F8FAFC)',
  color: 'var(--color-text, #111827)',
  boxShadow: '0 20px 40px rgba(15, 23, 42, 0.25)',
  outline: 'none',
} as const;

const TOP_ROW = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '0.75rem',
  marginBottom: '0.75rem',
} as const;

const QUIET_BUTTON = {
  padding: '0.375rem 0.75rem',
  borderRadius: '0.5rem',
  fontSize: '0.875rem',
  lineHeight: '1.25rem',
  border: '1px solid #E5E7EB',
  background: 'transparent',
  color: 'var(--color-text-muted, #6B7280)',
  cursor: 'pointer',
} as const;

const HEADING = {
  margin: 0,
  fontSize: '0.75rem',
  letterSpacing: '0.1em',
  textTransform: 'uppercase',
  color: 'var(--color-text-muted, #6B7280)',
} as const;

export function ParseBeforeReveal<Item, Answer, Result extends { allCorrect: boolean }>({
  item,
  emptyAnswer,
  grade,
  renderQuestion,
  renderFeedback,
  onAnswer,
  onClose,
  label = 'Parse this word',
  showMeLabel = 'Show me',
}: ParseBeforeRevealProps<Item, Answer, Result>) {
  const [answer, setAnswer] = useState<Answer>(emptyAnswer);
  const [graded, setGraded] = useState<{ result: Result; shown: boolean } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Focus moves into the dialog, and back to where it was when it closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  function check(given: Answer, shown: boolean) {
    if (graded) return;
    const result = grade(item, given);
    setAnswer(given);
    setGraded({ result, shown });
    onAnswer?.(item, result, shown);
  }

  const dialog = (
    <div style={BACKDROP} onClick={onClose} data-testid="parse-first-backdrop">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        style={PANEL}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={TOP_ROW}>
          <p style={HEADING}>{label}</p>
          <button type="button" onClick={onClose} style={QUIET_BUTTON}>
            Close
          </button>
        </div>
        {graded ? (
          renderFeedback({
            item,
            answer,
            result: graded.result,
            shown: graded.shown,
            onDone: onClose,
          })
        ) : (
          <>
            {renderQuestion({
              item,
              answer,
              onChange: setAnswer,
              onSubmit: () => check(answer, false),
            })}
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: '0.75rem' }}>
              <button type="button" onClick={() => check(emptyAnswer(), true)} style={QUIET_BUTTON}>
                {showMeLabel}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return createPortal(dialog, document.body);
}
