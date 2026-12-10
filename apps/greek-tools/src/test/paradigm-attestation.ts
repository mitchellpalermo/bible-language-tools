// Looking a paradigm table's cells up in the Greek New Testament (see corpus.ts).
//
// Shared by the ladder's check (`data/paradigm-ladder.test.ts`) and the noun
// example words' (`data/noun-examples.test.ts`), so both read a cell's case,
// number and gender the same way and accept the same evidence for it.

import { CASE_LABELS, CASES, type CaseKey, GENDERS, NUMBERS } from '../data/grammar';
import type { TableModel } from '../lib/paradigm-quiz';
import { type CorpusWord, plainForm } from './corpus';

const CASE_CODE: Record<CaseKey, string> = { nom: 'N', gen: 'G', dat: 'D', acc: 'A', voc: 'V' };
const caseOfLabel = (label: string) => CASES.find((c) => CASE_LABELS[c] === label) as CaseKey;

export interface Cell {
  /** `<case label>/<column>`, with the number for a table that groups its columns. */
  key: string;
  form: string;
  /** MorphGNT case, number and gender codes; gender is '' where the table has no gender columns. */
  case: string;
  number: string;
  gender: string;
}

/** Every cell of a table with the case, number and gender it claims to be. */
export function cellsOf(t: TableModel): Cell[] {
  const out: Cell[] = [];
  for (const row of t.rows) {
    row.answers.forEach((form, ci) => {
      if (form === null) return;
      const hasGroups = t.colGroups !== undefined;
      const number = hasGroups ? NUMBERS[Math.floor(ci / GENDERS.length)] : NUMBERS[ci];
      const gender = hasGroups ? GENDERS[ci % GENDERS.length] : undefined;
      out.push({
        key: `${row.label}/${hasGroups ? `${number === 'sg' ? 'Sg' : 'Pl'} ` : ''}${t.cols[ci]}`,
        form,
        case: CASE_CODE[caseOfLabel(row.label)],
        number: number === 'sg' ? 'S' : 'P',
        gender: gender ? gender.toUpperCase() : '',
      });
    });
  }
  return out;
}

/** Whether the text has `form` (already plain) for `lemma` in the cell's case, number and gender. */
export function isAttested(words: CorpusWord[], lemma: string, cell: Cell, form: string): boolean {
  return words.some(
    (w) =>
      w.lemma === lemma &&
      w.form === form &&
      // MorphGNT tags a vocative only where it differs from the nominative, so
      // a vocative cell is attested by the form itself.
      (cell.case === 'V' || w.parsing[4] === cell.case) &&
      w.parsing[5] === cell.number &&
      (cell.gender === '' || w.parsing[6] === cell.gender),
  );
}

/**
 * Every form of a table the text lacks for `lemma`, as `<cell key>=<plain form>`.
 * A cell with two forms ('ἐμοῦ / μου') is looked up form by form.
 */
export function unattestedForms(words: CorpusWord[], lemma: string, t: TableModel): string[] {
  const missing: string[] = [];
  for (const cell of cellsOf(t)) {
    for (const form of cell.form.split(' / ').map((f) => plainForm(f))) {
      if (!isAttested(words, lemma, cell, form)) missing.push(`${cell.key}=${form}`);
    }
  }
  return missing;
}

/**
 * The entries of `listed` the text does attest after all. A stale list would
 * let a later typo through under the same name, so a caller expects none.
 */
export function attestedAfterAll(
  words: CorpusWord[],
  lemma: string,
  t: TableModel,
  listed: readonly string[],
): string[] {
  const cells = cellsOf(t);
  return listed.filter((entry) => {
    const cell = cells.find((c) => `${c.key}=${plainForm(c.form)}` === entry);
    if (!cell) return true; // Not a cell of the table: as wrong as a stale entry.
    return isAttested(words, lemma, cell, plainForm(entry.split('=')[1]));
  });
}
