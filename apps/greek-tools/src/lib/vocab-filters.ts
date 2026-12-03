// The word filters a flashcard session offers: the frequency presets and the
// part-of-speech chips. /flashcards applies them to the whole vocabulary, and a
// focus passage's Vocab tab to the passage's words (#292); the counts on the
// chips are always drawn from the words the filter narrows.

/** A frequency band, by occurrences in the Greek New Testament. */
export type FreqFilter = 'all' | '500+' | '100-499' | '50-99' | '<50';

export const FREQ_FILTERS: readonly FreqFilter[] = ['all', '500+', '100-499', '50-99', '<50'];

export const FREQ_PRESETS = [
  { id: 'all', label: 'All', filter: 'all' as FreqFilter },
  { id: 'top', label: 'Top 100', filter: '500+' as FreqFilter },
  { id: 'mid-hi', label: '101–300', filter: '100-499' as FreqFilter },
  { id: 'mid', label: '301–500', filter: '50-99' as FreqFilter },
  { id: 'rare', label: '500+', filter: '<50' as FreqFilter },
] as const;

/** /flashcards starts on Top 100 (500+ occurrences). A focus passage starts on All. */
export const DEFAULT_FREQ_PRESET = FREQ_PRESETS[1];

export function matchFreq(freq: number, f: FreqFilter): boolean {
  if (f === 'all') return true;
  if (f === '500+') return freq >= 500;
  if (f === '100-499') return freq >= 100 && freq < 500;
  if (f === '50-99') return freq >= 50 && freq < 100;
  return freq < 50;
}

/** The parts of speech the chips offer, in the order they are drawn. */
export const ALL_POS = [
  'noun',
  'verb',
  'adjective',
  'pronoun',
  'preposition',
  'conjunction',
  'adverb',
  'article',
];

/** An empty list is every part of speech. */
export function matchPos(pos: string, filter: readonly string[]): boolean {
  return filter.length === 0 || filter.includes(pos);
}
