// A text box that types Greek from an ASCII keyboard (Beta Code style:
// `l` → λ, `)` → smooth breathing), on desktop and on Android soft keyboards.
// The paradigm quiz's cells use it, and so does the reader's parse-first mode
// (#204) for the lexical form.

import type { CSSProperties } from 'react';
import { useCallback, useEffect, useRef } from 'react';
import {
  applyFinalSigma,
  processGreekInput,
  processGreekKey,
  translateGreekInput,
} from '../lib/greek-input';

export interface GreekAnswerInputProps {
  /** The raw value; final sigma is applied for display. */
  value: string;
  onChange: (raw: string) => void;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
  style?: CSSProperties;
}

const DEFAULT_CLASS =
  'w-full text-center text-base rounded border-2 px-1 py-0.5 focus:outline-none transition-colors';

const DEFAULT_STYLE: CSSProperties = {
  color: 'var(--color-greek)',
  fontFamily: 'var(--font-greek)',
  borderColor: 'var(--color-accent)',
  background: 'var(--color-bg)',
  minWidth: '5rem',
};

export default function GreekAnswerInput({
  value,
  onChange,
  disabled,
  ariaLabel,
  className = DEFAULT_CLASS,
  style = DEFAULT_STYLE,
}: GreekAnswerInputProps) {
  const displayValue = applyFinalSigma(value);

  const inputRef = useRef<HTMLInputElement>(null);
  // Flag set by onKeyDown when it handles a key. Prevents the beforeinput
  // listener from double-inserting on platforms (e.g. iOS Safari) that fire
  // both events for the same keystroke even after keydown.preventDefault().
  const keyHandledRef = useRef(false);
  // Tracks the display value we expect after our last insert. onChange skips
  // when it matches — prevents Android IME echo-backs from doubling the word.
  const lastHandledRef = useRef('');

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      keyHandledRef.current = false;
      // append is non-null whenever a Greek key is pressed (processGreekKey contract).
      const { append } = processGreekKey(e.key, e.ctrlKey || e.metaKey);
      if (append !== null) {
        e.preventDefault();
        const next = value + append;
        lastHandledRef.current = applyFinalSigma(next);
        onChange(next);
        keyHandledRef.current = true;
      }
    },
    [value, onChange],
  );

  // Android soft keyboards fire keydown with key="Unidentified", so onKeyDown
  // is a no-op. The native beforeinput event carries the actual character in
  // InputEvent.data on all platforms. We use a native listener (not React's
  // onBeforeInput prop, which is a synthetic composite event from keypress/
  // textInput, not the native beforeinput) so it fires correctly on Android.
  // The keyHandledRef guard ensures onKeyDown and this handler are mutually
  // exclusive — safe even if a browser fires both after keydown.preventDefault().
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const handler = (e: Event) => {
      if (keyHandledRef.current) {
        keyHandledRef.current = false;
        return;
      }
      const ie = e as unknown as InputEvent;
      if (ie.inputType !== 'insertText' || !ie.data) return;
      // Multi-char data means the Android IME is committing a buffered word.
      if (ie.data.length > 1) {
        e.preventDefault();
        const next = value + translateGreekInput(ie.data!);
        lastHandledRef.current = applyFinalSigma(next);
        onChange(next);
        return;
      }
      const { preventDefault, append } = processGreekInput(ie.data);
      if (preventDefault) {
        e.preventDefault();
        const next = value + append!;
        lastHandledRef.current = applyFinalSigma(next);
        onChange(next);
      }
    };
    el.addEventListener('beforeinput', handler);
    return () => el.removeEventListener('beforeinput', handler);
  }, [value, onChange]);

  return (
    <input
      ref={inputRef}
      type="text"
      value={displayValue}
      onKeyDown={handleKeyDown}
      onChange={(e) => {
        if (e.target.value === lastHandledRef.current) return;
        onChange(translateGreekInput(e.target.value));
      }}
      disabled={disabled}
      spellCheck={false}
      autoComplete="off"
      autoCorrect="off"
      className={className}
      style={style}
      aria-label={ariaLabel}
    />
  );
}
