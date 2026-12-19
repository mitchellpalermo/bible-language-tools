// Parse first in the GNT reader (#204): what is Greek about asking a tapped
// verb's parsing before the popup shows it. The flow (the dialog, "Show me",
// which words have been attempted this visit) is `@tools/shared/parse-before-reveal`
// and `@tools/shared/components/ParseBeforeReveal`. The parse itself is
// /parse/gnt's: `GNTParseItem`, `gradeGNTAnswer` and its syncretisms. What
// the reader adds is the lexical form, which /parse/gnt does not ask.

import type { MorphWord } from '../data/morphgnt';
import {
  emptyGNTAnswer,
  extractVerseVerbs,
  type GNTParseAnswer,
  type GNTParseItem,
  type GNTParseResult,
  gradeGNTAnswer,
} from './gnt-parse';
import { normalizeUserInput, stripDiacritics } from './greek-input';

export interface ReaderParseAnswer extends GNTParseAnswer {
  /** The lexical form as typed. Empty counts as a miss. */
  lexical: string;
}

export interface ReaderParseResult extends GNTParseResult {
  lexical: boolean;
  /** The parse alone, without the lexical form: what the attempt log records. */
  parseCorrect: boolean;
}

export function emptyReaderAnswer(): ReaderParseAnswer {
  return { ...emptyGNTAnswer(), lexical: '' };
}

/** Letters only, lower case, final sigma applied: what a lexical form is compared on. */
function lexicalLetters(s: string): string {
  return stripDiacritics(normalizeUserInput(s)).toLowerCase();
}

/**
 * Is the typed lexical form the word's lemma? Letters must match; accents and
 * breathings are not marked, because the question is which word this is, not
 * how its dictionary form is accented. MorphGNT's lemma is the answer key.
 */
export function gradeLexicalForm(input: string, lemma: string): boolean {
  const given = lexicalLetters(input);
  return given !== '' && given === lexicalLetters(lemma);
}

export function gradeReaderAnswer(
  item: GNTParseItem,
  answer: ReaderParseAnswer,
): ReaderParseResult {
  const parse = gradeGNTAnswer(item, answer);
  const lexical = gradeLexicalForm(answer.lexical, item.lemma);
  return {
    ...parse,
    lexical,
    parseCorrect: parse.allCorrect,
    allCorrect: parse.allCorrect && lexical,
  };
}

/**
 * The verb at a position in a verse, as /parse/gnt would ask it, or null when
 * the word is not a verb MorphGNT can parse (those open the popup as usual).
 */
export function readerVerbAt(
  words: MorphWord[],
  verseRef: string,
  wordIndex: number,
): GNTParseItem | null {
  if (words[wordIndex]?.pos !== 'V-') return null;
  return extractVerseVerbs(words, verseRef).find((v) => v.wordIndex === wordIndex) ?? null;
}

/**
 * The attempt-log concept for a verb parsed in the reader: its tense, voice
 * and mood, under its own namespace. Today's parse drill reads it beside its
 * own answers (`parseFormAccuracy`), so a reader miss moves that kind of form
 * forward there. The entry records the parse alone (`parseCorrect`): a wrong
 * lexical form says nothing about the endings. Stable: do not rename.
 */
export function readerParseConcept(item: { tense: string; voice: string; mood: string }): string {
  return `parse/reader/${item.tense}-${item.voice}-${item.mood}`;
}

/**
 * Chapters a first-year course commonly reads first, offered when the mode is
 * turned on. Short sentences and frequent verbs. Book codes are MorphGNT's.
 */
export const STARTER_PASSAGES: readonly { book: string; chapter: number; label: string }[] = [
  { book: '1JN', chapter: 1, label: '1 John 1' },
  { book: 'JHN', chapter: 1, label: 'John 1' },
  { book: 'MRK', chapter: 1, label: 'Mark 1' },
];
