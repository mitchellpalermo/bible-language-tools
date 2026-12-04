// The study settings on the flashcard pages, folded behind one button (#295).
//
// Direction, Flip / Type, the card-face switches, the frequency chips and the
// filters used to stack above the card, and on a phone they pushed the answer
// buttons below the fold. They now sit in one panel, closed on every visit.
// The closed button says what is set in one line (`summary`), so nothing
// changes out of sight.
//
// What goes in the panel is the app's: it passes its own controls as children,
// and its study-mode tabs as `leading`, which share the button's row where
// there is room. The controls mount only while the panel is open, so the words
// on a closed panel's chips ("noun", "Root") are not on the page at all. The
// settings themselves live in the page, so closing loses nothing but a
// half-typed root search.
//
// Inline-styled, accent passed in, every token with a fallback: Tailwind does
// not scan packages/shared (see "Adding to shared" in the repo CLAUDE.md).

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react';

const MUTED = 'var(--color-text-muted, #6B7280)';
const TEXT = 'var(--color-text, #1F2937)';
const CARD = 'var(--color-bg-card, #FFFFFF)';
const RULE = '#E5E7EB';

/** The summary as the button reads it: the parts that are set, in order. */
export function summaryText(parts: readonly (string | false | null | undefined)[]): string {
  return parts.filter((p): p is string => typeof p === 'string' && p.length > 0).join(' · ');
}

export default function StudyOptions({
  summary,
  accent,
  leading,
  children,
  label = 'Study options',
}: {
  /** What is set, one short part each; empty parts are skipped. */
  summary: readonly (string | false | null | undefined)[];
  /** The app's accent, token-with-fallback: `var(--color-grape, #7C3AED)`. */
  accent: string;
  /** Drawn before the button on the same row, wrapping above it on a phone. */
  leading?: ReactNode;
  children: ReactNode;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const text = summaryText(summary);

  // How the focus got here: by a pointer press, or by the keyboard (Tab, or
  // Escape handing it back to the button). `:focus-visible` cannot tell: in
  // Chromium a keypress on a clicked button makes it match.
  const pressing = useRef(false);
  const byPointer = useRef(false);
  const onPointerDown = () => {
    pressing.current = true;
    byPointer.current = true;
  };
  const onFocus = () => {
    byPointer.current = pressing.current;
    pressing.current = false;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && open) {
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    // The flashcard keyboard listens on the window and takes Space and Enter
    // to flip the card. When a control in here was reached by keyboard, they
    // press it instead. After a click they still flip the card, as before: a
    // student who clicks a chip and then presses Space means the card.
    if ((e.key === ' ' || e.key === 'Enter') && !byPointer.current) e.stopPropagation();
  };

  return (
    <div style={{ display: 'grid', gap: '0.75rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
        {leading}
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onFocus={onFocus}
          title={text || undefined}
          style={{
            flex: '1 1 16rem',
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.5rem 0.75rem',
            borderRadius: '0.75rem',
            border: `2px solid ${open ? accent : RULE}`,
            background: CARD,
            color: TEXT,
            font: 'inherit',
            fontSize: '0.875rem',
            textAlign: 'start',
            cursor: 'pointer',
          }}
        >
          <span style={{ fontWeight: 600, flexShrink: 0 }}>{label}</span>
          <span
            data-testid="study-options-summary"
            style={{
              flex: 1,
              minWidth: 0,
              color: MUTED,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {text}
          </span>
          <span
            aria-hidden="true"
            style={{
              flexShrink: 0,
              color: accent,
              transform: open ? 'rotate(180deg)' : undefined,
              transition: 'transform 150ms',
            }}
          >
            ▾
          </span>
        </button>
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: keys bubble up from the controls inside */}
      <section
        id={panelId}
        aria-label={label}
        hidden={!open}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onFocus={onFocus}
        style={{
          background: CARD,
          border: `2px solid ${RULE}`,
          borderRadius: '1rem',
          padding: '1rem',
        }}
      >
        {open && <div style={{ display: 'grid', gap: '1rem' }}>{children}</div>}
      </section>
    </div>
  );
}
