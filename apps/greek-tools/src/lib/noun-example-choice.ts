/**
 * Which example word each noun pattern is shown with (`src/data/noun-examples.ts`).
 *
 * A display preference: it changes the word in the table, never the table's
 * id, so ladder progress and the attempt log are untouched by it. The Grammar
 * page and the paradigm quiz read the same choice, so a word picked on one is
 * the word on the other.
 *
 * Local to this browser and never synced, like the flashcard display settings.
 * Read through `useStoredState`, so the first render is the defaults on the
 * server and in the browser alike (ADR 006).
 */

import { useStoredState } from '@tools/shared/use-stored-state';
import { useCallback } from 'react';
import { NOUN_ALTERNATES } from '../data/noun-examples';

export const NOUN_EXAMPLE_KEY = 'greek-tools-noun-examples-v1';

/** Pattern id → the lemma picked for it. A pattern left out shows its own word. */
export type NounExampleChoice = Readonly<Record<string, string>>;

export const NO_CHOICE: NounExampleChoice = {};

/**
 * Keep only entries that name a known pattern and one of its other words.
 * Storage is untrusted (older builds, devtools), and a word dropped from the
 * list should read as the default rather than linger.
 */
export function normalizeNounExampleChoice(raw: unknown): NounExampleChoice {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return NO_CHOICE;
  const out: Record<string, string> = {};
  for (const [id, lemma] of Object.entries(raw)) {
    if (NOUN_ALTERNATES[id]?.some((e) => e.lemma === lemma)) out[id] = lemma as string;
  }
  return out;
}

export function loadNounExampleChoice(): NounExampleChoice {
  try {
    const raw = localStorage.getItem(NOUN_EXAMPLE_KEY);
    return raw ? normalizeNounExampleChoice(JSON.parse(raw)) : NO_CHOICE;
  } catch {
    return NO_CHOICE;
  }
}

export function saveNounExampleChoice(choice: NounExampleChoice): void {
  try {
    localStorage.setItem(NOUN_EXAMPLE_KEY, JSON.stringify(choice));
  } catch {
    // A full or blocked storage must not stop anyone studying over a display preference.
  }
}

/**
 * Pick `lemma` for a pattern. Picking the pattern's own word (anything not in
 * its list of others) removes the entry, so the default stays the default.
 */
export function withNounExample(
  choice: NounExampleChoice,
  patternId: string,
  lemma: string,
): NounExampleChoice {
  const { [patternId]: _previous, ...rest } = choice;
  return NOUN_ALTERNATES[patternId]?.some((e) => e.lemma === lemma)
    ? { ...rest, [patternId]: lemma }
    : rest;
}

/** The stored choice, and a setter for one pattern. */
export function useNounExampleChoice(): [
  NounExampleChoice,
  (patternId: string, lemma: string) => void,
] {
  const [choice, setChoice] = useStoredState(
    loadNounExampleChoice,
    NO_CHOICE,
    saveNounExampleChoice,
  );
  const choose = useCallback(
    (patternId: string, lemma: string) => setChoice((c) => withNounExample(c, patternId, lemma)),
    [setChoice],
  );
  return [choice, choose];
}
