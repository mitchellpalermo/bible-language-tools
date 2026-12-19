// Parse before reveal (#204 on greek.tools, #191 on hebrew.tools): a reader
// mode in which tapping a verb asks for its parsing before the word's popup
// shows it. This is the part that is not about a language: whether the mode
// is on, and which words have been attempted this visit.
//
// The mode toggles per session (the issues' word): it starts off on every
// visit and is never stored, so the first render matches the server's and a
// student who reads without it is never surprised by a quiz. A word that has
// been attempted (answered, or given up with "Show me") opens the ordinary
// popup from then on, until the page is left. Closing the question without an
// answer leaves the word unattempted, so the next tap asks again.
//
// The dialog that asks and grades is `components/ParseBeforeReveal`.

import { useCallback, useState } from 'react';

export interface ParseFirstSession {
  /** Whether tapping a verb asks first. */
  on: boolean;
  toggle: () => void;
  /** Has the word under this key been attempted this visit? */
  isAttempted: (key: string) => boolean;
  markAttempted: (key: string) => void;
}

/**
 * A word's key within a text: book, chapter, verse and position. Any stable
 * string works; this one is what both readers have to hand.
 */
export function wordKey(book: string, chapter: number, verse: number, index: number): string {
  return `${book}.${chapter}.${verse}.${index}`;
}

export function useParseFirstSession(): ParseFirstSession {
  const [on, setOn] = useState(false);
  const [attempted, setAttempted] = useState<ReadonlySet<string>>(() => new Set());

  const toggle = useCallback(() => setOn((v) => !v), []);
  const isAttempted = useCallback((key: string) => attempted.has(key), [attempted]);
  const markAttempted = useCallback(
    (key: string) =>
      setAttempted((prev) => {
        if (prev.has(key)) return prev;
        const next = new Set(prev);
        next.add(key);
        return next;
      }),
    [],
  );

  return { on, toggle, isAttempted, markAttempted };
}
