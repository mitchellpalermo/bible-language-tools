// Paradigm Quiz — which tables exist, and how an answer is graded.
//
// The blanking engine is shared with greek-tools (`@tools/shared/paradigm-quiz`).
// What is Hebrew is here: turning `verb-paradigms.ts` into tables, and grading a
// typed form. Mirrors greek-tools' `src/lib/paradigm-quiz.ts`.
//
// **One paradigm, two layouts.** The textbook prints a verb as person × number
// (Table 10.8, and the blank worksheet that goes with it) and prints verb
// classes side by side as PGN × class (Tables 9.6 and 10.7). Both are worth
// reproducing from memory and they are the same forms, so every cell carries an
// id of `<paradigm>:<pgn>` — the same in either layout. Anything that tracks
// how well a form is known must key on that id and never on a cell's position.

import type { TableModel as SharedTableModel, TableRow } from '@tools/shared/paradigm-quiz';
import {
  type DemonstrativeEntry,
  demonstratives,
  pronounAlternates,
} from '../data/grammar-pronominal';
import {
  SUFFIX_PGNS,
  SUFFIX_SET_LABELS,
  type SuffixParadigm,
  type SuffixPgn,
  suffixParadigms,
} from '../data/pronominal-suffixes';
import {
  STEM_NAME_LABELS,
  STEM_NAMES,
  STEM_PATTERN_SOURCE,
  STEM_PATTERNS,
  STEM_ROOTS,
  stemColumnId,
} from '../data/stem-patterns';
import { type LadderRung, ladderRungs, PRONOUN_COLUMN } from '../data/suffix-ladder';
import {
  answerForm,
  CONJUGATION_LABELS,
  CONJUGATION_PGNS,
  type Conjugation,
  type Pgn,
  paradigmsFor,
  STEM_LABELS,
  VERB_CLASS_LABELS,
  type VerbClass,
  type VerbParadigm,
  verbParadigms,
} from '../data/verb-paradigms';
import {
  type AnswerResult,
  applyFinalForms,
  checkHebrewAnswer,
  stripCantillation,
} from './hebrew-input';

export {
  applyDensity,
  type Density,
  getQuizCells,
  type QuizCell,
  type TableRow,
} from '@tools/shared/paradigm-quiz';

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Tables are grouped by conjugation, which is how the course meets them. The
 * independent pronouns and demonstratives (#222) sit in a group of their own,
 * just before the pronominal suffixes on nouns that are built on them, and the
 * suffix ladder (#186) in another.
 */
export type Category = Conjugation | 'stems' | 'pronouns' | 'suffixes' | 'ladder';

export const ALL_CATEGORIES: Category[] = [
  'qatal',
  'yiqtol',
  'wayyiqtol',
  'stems',
  'pronouns',
  'suffixes',
  'ladder',
];

const NOT_CONJUGATIONS: ReadonlySet<Category> = new Set([
  'stems',
  'pronouns',
  'suffixes',
  'ladder',
]);

/** A conjugation tab holds Qal verb tables; the other tabs hold something else. */
export function isConjugation(category: Category): category is Conjugation {
  return !NOT_CONJUGATIONS.has(category);
}

export const CATEGORY_LABELS: Record<Category, string> = {
  ...CONJUGATION_LABELS,
  stems: 'Stem names',
  pronouns: 'Pronouns',
  suffixes: 'Noun suffixes',
  ladder: 'Suffix ladder',
};

/** The tab text: a conjugation is a Qal one, the suffix groups are not. */
export function categoryTabLabel(category: Category): string {
  return isConjugation(category) ? `Qal ${CATEGORY_LABELS[category]}` : CATEGORY_LABELS[category];
}

/**
 * `verb` is one verb as person × number; `summary` is several verb classes side
 * by side as PGN × class.
 */
export type TableLayout = 'verb' | 'summary';

export interface TableModel extends SharedTableModel<Category> {
  layout: TableLayout;
  /** A line for the select screen: the verb's gloss, or what a summary compares. */
  detail?: string;
  /** The ladder rung this table is (`LadderRung.id`); absent off the ladder. */
  rung?: string;
}

/** Result of grading a single blank cell. */
export type CellResult = AnswerResult;

// ─── Cell identity ────────────────────────────────────────────────────────────

/** A form's identity across every table it appears in. */
export function cellId(paradigmId: string, pgn: Pgn): string {
  return `${paradigmId}:${pgn}`;
}

// ─── Table builders ───────────────────────────────────────────────────────────

/**
 * Rows of the person × number layout. The plural lists its candidates in order:
 * a prefixed conjugation has a 3mp and a 3fp, the qatal has one 3cp for both —
 * which the textbook prints against the 3m row, leaving the 3f plural empty.
 */
const PERSON_ROWS: { label: string; singular: Pgn; plural: Pgn[] }[] = [
  { label: '3m', singular: '3ms', plural: ['3mp', '3cp'] },
  { label: '3f', singular: '3fs', plural: ['3fp'] },
  { label: '2m', singular: '2ms', plural: ['2mp'] },
  { label: '2f', singular: '2fs', plural: ['2fp'] },
  { label: '1c', singular: '1cs', plural: ['1cp'] },
];

/** The classes the textbook's summary tables set side by side, in column order. */
const SUMMARY_CLASSES: VerbClass[] = ['strong', 'begadkephat', 'iii-he'];

function conjugationLabel(p: Pick<VerbParadigm, 'stem' | 'conjugation'>): string {
  return `${STEM_LABELS[p.stem]} ${CONJUGATION_LABELS[p.conjugation]}`;
}

/**
 * "קטל (strong)" — or just the root, for a verb that is its own class.
 *
 * Only a class named by an ordinary word is lowercased. "III-ה" is a numeral,
 * and lowercased it reads "iii-ה".
 */
function verbLabel(p: VerbParadigm): string {
  const className = VERB_CLASS_LABELS[p.verbClass];
  if (className === p.root) return p.root;
  return `${p.root} (${/^[A-Z][a-z]+$/.test(className) ? className.toLowerCase() : className})`;
}

/** One verb as person × number: rows 3m–1c, columns Singular and Plural. */
export function buildVerbTable(paradigm: VerbParadigm): TableModel {
  const rows: TableRow[] = PERSON_ROWS.map((row) => {
    const pgns: (Pgn | undefined)[] = [
      row.singular,
      row.plural.find((pgn) => paradigm.forms[pgn] !== undefined),
    ];
    return {
      label: row.label,
      answers: pgns.map((pgn) => formAt(paradigm, pgn)),
      ids: pgns.map((pgn) => (pgn && paradigm.forms[pgn] ? cellId(paradigm.id, pgn) : null)),
    };
  });

  return {
    id: paradigm.id,
    label: `${conjugationLabel(paradigm)} — ${verbLabel(paradigm)}`,
    category: paradigm.conjugation,
    layout: 'verb',
    detail: `“${paradigm.gloss}”`,
    cols: ['Singular', 'Plural'],
    rows,
  };
}

/**
 * Verb classes side by side: rows are the conjugation's PGNs in textbook
 * order, one column per class. Undefined when fewer than two classes have the
 * conjugation — a one-column summary is just the verb table over again.
 */
export function buildSummaryTable(conjugation: Conjugation): TableModel | undefined {
  const paradigms = SUMMARY_CLASSES.map((verbClass) =>
    paradigmsFor(conjugation).find((p) => p.verbClass === verbClass),
  ).filter((p): p is VerbParadigm => p !== undefined);
  if (paradigms.length < 2) return undefined;

  return {
    id: `${paradigms[0].stem}-${conjugation}-summary`,
    label: `${conjugationLabel(paradigms[0])} — summary`,
    category: conjugation,
    layout: 'summary',
    detail: 'All classes side by side',
    cols: paradigms.map((p) => `${VERB_CLASS_LABELS[p.verbClass]} (${p.root})`),
    rows: CONJUGATION_PGNS[conjugation].map((pgn) => ({
      label: pgn,
      answers: paradigms.map((p) => formAt(p, pgn)),
      ids: paradigms.map((p) => (p.forms[pgn] ? cellId(p.id, pgn) : null)),
    })),
  };
}

function formAt(paradigm: VerbParadigm, pgn: Pgn | undefined): string | null {
  const form = pgn ? paradigm.forms[pgn] : undefined;
  return form ? answerForm(form) : null;
}

/** One model noun with its ten suffixes, as owner person × number. */
export function buildSuffixTable(paradigm: SuffixParadigm): TableModel {
  const rows: TableRow[] = PERSON_ROWS.map((row) => {
    const pgns = [row.singular, row.plural[0]] as SuffixPgn[];
    return {
      label: row.label,
      answers: pgns.map((pgn) => answerForm(paradigm.forms[pgn])),
      ids: pgns.map((pgn) => cellId(paradigm.id, pgn)),
    };
  });
  return {
    id: paradigm.id,
    label: `${SUFFIX_SET_LABELS[paradigm.set]} — ${paradigm.lemma}`,
    category: 'suffixes',
    layout: 'verb',
    detail: `“${paradigm.gloss}” · ${paradigm.shape}`,
    cols: ['Singular', 'Plural'],
    rows,
  };
}

/**
 * Rows of the pronoun table, in the order the pronouns are recited: 1cs, 2ms,
 * 2fs, 3ms, 3fs down the singular, then the plural. Next goes down a column, so
 * that is the order a student fills it in.
 */
const PRONOUN_ROWS: { label: string; singular: SuffixPgn; plural: SuffixPgn }[] = [
  { label: '1c', singular: '1cs', plural: '1cp' },
  { label: '2m', singular: '2ms', plural: '2mp' },
  { label: '2f', singular: '2fs', plural: '2fp' },
  { label: '3m', singular: '3ms', plural: '3mp' },
  { label: '3f', singular: '3fs', plural: '3fp' },
];

/**
 * The independent personal pronouns as person × number (#222). The forms and
 * the column id are the suffix ladder's last rung's (`PRONOUN_COLUMN`, built
 * from `personalPronouns`), so a pronoun is one SRS card in both places. The
 * everyday form is the answer; `gradeCell` also accepts the longer alternate.
 */
export function buildPronounTable(): TableModel {
  const { id, forms } = PRONOUN_COLUMN;
  return {
    id,
    label: 'Pronouns — Personal pronouns',
    category: 'pronouns',
    layout: 'verb',
    detail: '“I, you, he, she, we, they” · the everyday forms',
    cols: ['Singular', 'Plural'],
    rows: PRONOUN_ROWS.map((row) => {
      const pgns = [row.singular, row.plural];
      return {
        label: row.label,
        answers: pgns.map((pgn) => answerForm(forms[pgn])),
        ids: pgns.map((pgn) => cellId(id, pgn)),
      };
    }),
  };
}

/** Rows of the demonstrative table: gender and number, as the cells are keyed. */
const DEMONSTRATIVE_ROWS: {
  label: string;
  number: DemonstrativeEntry['number'];
  gender: 'm' | 'f';
}[] = [
  { label: 'ms', number: 'singular', gender: 'm' },
  { label: 'fs', number: 'singular', gender: 'f' },
  { label: 'mp', number: 'plural', gender: 'm' },
  { label: 'fp', number: 'plural', gender: 'f' },
];

/**
 * The demonstratives (#222): near and far side by side, a row per gender and
 * number, read from the grammar page's `demonstratives`. The near plural אֵלֶּה
 * serves both genders, so it is written once, on the mp row, and its cell is
 * `demonstrative-near:cp`; the fp cell beside it is empty, as the qatal's 3cp
 * leaves its 3f plural empty. The far forms are the third-person pronouns, kept
 * on cards of their own: knowing that הוּא also means "that" is its own fact.
 */
export function buildDemonstrativeTable(): TableModel {
  const distances: DemonstrativeEntry['distance'][] = ['near', 'far'];
  return {
    id: 'demonstratives',
    label: 'Pronouns — Demonstratives',
    category: 'pronouns',
    layout: 'verb',
    detail: '“this, these” near · “that, those” far',
    cols: ['Near', 'Far'],
    rows: DEMONSTRATIVE_ROWS.map((row) => {
      const entries = distances.map((distance) =>
        demonstratives.find(
          (d) =>
            d.distance === distance &&
            d.number === row.number &&
            (d.gender === row.gender || (d.gender === null && row.gender === 'm')),
        ),
      );
      return {
        label: row.label,
        answers: entries.map((d) => (d ? answerForm(d.hebrew) : null)),
        ids: entries.map((d) =>
          d ? `demonstrative-${d.distance}:${d.gender === null ? 'cp' : row.label}` : null,
        ),
      };
    }),
  };
}

/**
 * The seven stems by name, with their qatal 3ms on פעל and on קטל (Table 20.1).
 * The stem's name is the row label and the form is the blank, so filling the
 * table is saying which pattern each name stands for. A cell's id is
 * `stem-pattern-<root>:<stem>`; there is no PGN, because every form is a 3ms.
 */
export function buildStemTable(): TableModel {
  return {
    id: 'stem-patterns',
    label: 'Stem names — qatal 3ms patterns',
    category: 'stems',
    layout: 'summary',
    detail: `Each stem’s qatal 3ms · ${STEM_PATTERN_SOURCE}`,
    cols: STEM_ROOTS.map((c) => c.root),
    rows: STEM_NAMES.map((stem) => ({
      label: STEM_NAME_LABELS[stem],
      answers: STEM_ROOTS.map((c) => answerForm(STEM_PATTERNS[c.id][stem])),
      ids: STEM_ROOTS.map((c) => `${stemColumnId(c.id)}:${stem}`),
    })),
  };
}

/** The model nouns side by side, one column each, a row per suffix. */
export function buildSuffixSummaryTable(): TableModel {
  return {
    id: 'suffix-summary',
    label: 'Pronominal suffixes — summary',
    category: 'suffixes',
    layout: 'summary',
    detail: 'Type 1 and Type 2 side by side',
    cols: suffixParadigms.map((p) => p.lemma),
    rows: SUFFIX_PGNS.map((pgn) => ({
      label: pgn,
      answers: suffixParadigms.map((p) => answerForm(p.forms[pgn])),
      ids: suffixParadigms.map((p) => cellId(p.id, pgn)),
    })),
  };
}

/**
 * One ladder rung as a table: a row per suffix PGN, a column per paradigm on
 * the rung. Cell ids come from each column's paradigm, so a form keeps one SRS
 * card wherever it is answered.
 */
export function buildLadderTable(rung: LadderRung, index: number): TableModel {
  return {
    id: `ladder-${rung.id}`,
    label: `Rung ${index + 1} — ${rung.title}`,
    category: 'ladder',
    layout: 'summary',
    detail: rung.detail,
    rung: rung.id,
    cols: rung.columns.map((c) => c.label),
    rows: SUFFIX_PGNS.map((pgn) => ({
      label: pgn,
      answers: rung.columns.map((c) => answerForm(c.forms[pgn])),
      ids: rung.columns.map((c) => cellId(c.id, pgn)),
    })),
  };
}

/**
 * Build all available TableModels: each conjugation's summary, then its verbs;
 * then the stem names; then the pronouns; then suffixes; then the ladder, in
 * rung order.
 */
export function buildTableModels(): TableModel[] {
  const verbTables = ALL_CATEGORIES.filter(isConjugation).flatMap((conjugation) => {
    const summary = buildSummaryTable(conjugation);
    const verbs = verbParadigms.filter((p) => p.conjugation === conjugation).map(buildVerbTable);
    return summary ? [summary, ...verbs] : verbs;
  });
  return [
    ...verbTables,
    buildStemTable(),
    buildPronounTable(),
    buildDemonstrativeTable(),
    buildSuffixSummaryTable(),
    ...suffixParadigms.map(buildSuffixTable),
    ...ladderRungs.map(buildLadderTable),
  ];
}

// ─── Grading ──────────────────────────────────────────────────────────────────

/** Best first: an answer graded against several forms keeps its best mark. */
const RESULT_RANK: CellResult[] = ['correct', 'dagesh-only', 'nikud-only', 'wrong'];

/** A pronoun's everyday form → its longer alternates, both as `answerForm`. */
const ALTERNATES: Map<string, string[]> = new Map(
  [...pronounAlternates()].map(([form, alts]) => [answerForm(form), alts.map(answerForm)]),
);

/**
 * Grade what was typed into a cell against the cell's answer.
 *
 * The input is finalized first: the keyboard mapping stores a word's last
 * letter in its ordinary form and only *displays* the final one, so the raw
 * value of a correctly typed בְּנִיתֶם ends in מ.
 *
 * Where the answer is a pronoun with a longer form (אֲנִי, הֵם), the longer
 * form is graded too and the better mark stands (#222). The decision is the
 * form's, not the table's, so it holds wherever that form is the answer.
 */
export function gradeCell(input: string, answer: string): CellResult {
  const typed = applyFinalForms(stripCantillation(input.trim()));
  const expected = answerForm(answer);
  const results = [expected, ...(ALTERNATES.get(expected) ?? [])].map((form) =>
    checkHebrewAnswer(typed, form),
  );
  return RESULT_RANK.find((r) => results.includes(r)) ?? 'wrong';
}

/**
 * Whether a result scores as right. Lenient marking forgives pointing — a
 * wrong vowel or a missing dagesh — and never a wrong consonant. The cell still
 * shows what was off either way; this only decides the score.
 */
export function countsAsCorrect(result: CellResult, strict: boolean): boolean {
  if (result === 'correct') return true;
  return !strict && result !== 'wrong';
}
