import { describe, expect, it } from 'vitest';
import { demonstratives, personalPronouns } from '../data/grammar-pronominal';
import { BARE_SUFFIXES, SUFFIX_PGNS, suffixParadigms } from '../data/pronominal-suffixes';
import { LADDER_RUNG_IDS, ladderRungs } from '../data/suffix-ladder';
import { getParadigm, type VerbParadigm, verbParadigms } from '../data/verb-paradigms';
import {
  ALL_CATEGORIES,
  buildDemonstrativeTable,
  buildLadderTable,
  buildPronounTable,
  buildStemTable,
  buildSummaryTable,
  buildTableModels,
  buildVerbTable,
  CATEGORY_LABELS,
  categoryTabLabel,
  cellId,
  countsAsCorrect,
  getQuizCells,
  gradeCell,
  isConjugation,
} from './paradigm-quiz';

function paradigm(id: string): VerbParadigm {
  const found = getParadigm(id);
  if (!found) throw new Error(`no paradigm ${id}`);
  return found;
}

describe('buildVerbTable', () => {
  it('lays a yiqtol out as five persons by singular and plural', () => {
    const table = buildVerbTable(paradigm('qal-yiqtol-strong'));

    expect(table.cols).toEqual(['Singular', 'Plural']);
    expect(table.rows.map((r) => r.label)).toEqual(['3m', '3f', '2m', '2f', '1c']);
    expect(table.rows[0].answers).toEqual(['יִקְטֹל', 'יִקְטְלוּ']);
    expect(table.rows[1].answers).toEqual(['תִּקְטֹל', 'תִּקְטֹלְנָה']);
    expect(getQuizCells(table)).toHaveLength(10);
  });

  it('puts the qatal 3cp against the 3m row and leaves the 3f plural empty', () => {
    // As Table 10.8 prints it: one common plural, not two cells saying the same thing.
    const table = buildVerbTable(paradigm('qal-qatal-hayah'));

    expect(table.rows[0].answers).toEqual(['הָיָה', 'הָיוּ']);
    expect(table.rows[0].ids).toEqual(['qal-qatal-hayah:3ms', 'qal-qatal-hayah:3cp']);
    expect(table.rows[1].answers).toEqual(['הָיְתָה', null]);
    expect(table.rows[1].ids?.[1]).toBeNull();
    expect(getQuizCells(table)).toHaveLength(9);
  });

  it('gives answers without the stress mark, since nobody types one', () => {
    const table = buildVerbTable(paradigm('qal-qatal-strong'));
    const answers = table.rows.flatMap((r) => r.answers).filter((a) => a !== null);

    expect(answers).toContain('קָטַלְתָּ');
    expect(answers.join('')).not.toContain('֫');
  });

  it('labels the table with stem, conjugation, root and class', () => {
    expect(buildVerbTable(paradigm('qal-qatal-begadkephat')).label).toBe(
      'Qal Qatal (Perfect) — כתב (begadkephat)',
    );
    // A numeral keeps its case: not "iii-ה".
    expect(buildVerbTable(paradigm('qal-yiqtol-iii-he')).label).toBe(
      'Qal Yiqtol (Imperfect) — בנה (III-ה)',
    );
    // היה is its own class, so the class adds nothing to the root.
    expect(buildVerbTable(paradigm('qal-yiqtol-hayah')).label).toBe('Qal Yiqtol (Imperfect) — היה');
  });
});

describe('buildSummaryTable', () => {
  it('sets the three classes side by side in the textbook order', () => {
    const table = buildSummaryTable('qatal');

    expect(table?.cols).toEqual(['Strong (קטל)', 'Begadkephat (כתב)', 'III-ה (בנה)']);
    expect(table?.rows.map((r) => r.label)).toEqual([
      '3ms',
      '3fs',
      '2ms',
      '2fs',
      '1cs',
      '3cp',
      '2mp',
      '2fp',
      '1cp',
    ]);
    expect(table?.rows[0].answers).toEqual(['קָטַל', 'כָּתַב', 'בָּנָה']);
  });

  it('includes only the classes that have the conjugation', () => {
    expect(buildSummaryTable('wayyiqtol')?.cols).toEqual(['Strong (קטל)', 'III-ה (בנה)']);
  });

  it('leaves היה out, as the textbook summaries do', () => {
    const cols = buildSummaryTable('yiqtol')?.cols ?? [];

    expect(cols.some((c) => c.includes('היה'))).toBe(false);
  });
});

describe('cell identity', () => {
  it('gives a form the same id in the verb table and in the summary', () => {
    const verb = getQuizCells(buildVerbTable(paradigm('qal-qatal-begadkephat')));
    const summary = getQuizCells(buildSummaryTable('qatal') ?? fail());
    const id = cellId('qal-qatal-begadkephat', '2ms');

    const inVerb = verb.find((c) => c.id === id);
    const inSummary = summary.find((c) => c.id === id);

    expect(inVerb?.answer).toBe('כָּתַבְתָּ');
    expect(inSummary?.answer).toBe(inVerb?.answer);
    // Same form, different place — which is the whole reason for the id.
    expect(inSummary?.index).not.toBe(inVerb?.index);
  });

  it('gives every quiz cell in every table an id', () => {
    for (const table of buildTableModels()) {
      for (const cell of getQuizCells(table)) {
        expect(cell.id, `${table.id} ${cell.index}`).toBeTruthy();
      }
    }
  });
});

function fail(): never {
  throw new Error('expected a table');
}

describe('buildTableModels', () => {
  const tables = buildTableModels();

  it('builds a verb table for every paradigm and a summary per conjugation', () => {
    const verbTables = tables.filter((t) => isConjugation(t.category));
    expect(verbTables.filter((t) => t.layout === 'verb')).toHaveLength(verbParadigms.length);
    expect(verbTables.filter((t) => t.layout === 'summary').map((t) => t.category)).toEqual(
      ALL_CATEGORIES.filter(isConjugation),
    );
  });

  it('builds one stems table: a row per stem name, a column per root', () => {
    const stems = tables.filter((t) => t.category === 'stems');
    expect(stems).toHaveLength(1);
    const table = stems[0];
    expect(table).toEqual(buildStemTable());
    expect(table.cols).toEqual(['פעל', 'קטל']);
    expect(table.rows.map((r) => r.label)).toEqual([
      'Qal',
      'Niphal',
      'Piel',
      'Pual',
      'Hithpael',
      'Hiphil',
      'Hophal',
    ]);
    expect(table.rows[1].answers).toEqual(['נִפְעַל', 'נִקְטַל']);
    expect(table.rows[1].ids).toEqual(['stem-pattern-pel:niphal', 'stem-pattern-qtl:niphal']);
    expect(getQuizCells(table)).toHaveLength(14);
    expect(categoryTabLabel('stems')).toBe('Stem names');
  });

  it('builds a summary and a table per model noun for the suffixes', () => {
    const suffixTables = tables.filter((t) => t.category === 'suffixes');
    expect(suffixTables).toHaveLength(suffixParadigms.length + 1);
    expect(suffixTables.filter((t) => t.layout === 'summary')).toHaveLength(1);
  });

  it('shares cell ids between a suffix noun table and the suffix summary', () => {
    const noun = tables.find((t) => t.id === suffixParadigms[0].id) ?? fail();
    const summary = tables.find((t) => t.id === 'suffix-summary') ?? fail();
    const ids = new Set(getQuizCells(summary).map((c) => c.id));
    for (const cell of getQuizCells(noun)) expect(ids.has(cell.id)).toBe(true);
  });

  it('grades a typed suffixed form against the unstressed answer', () => {
    expect(gradeCell('דְּבָרוֹ', suffixParadigms[0].forms['3ms'])).toBe('correct');
  });

  it('builds one table per ladder rung, in rung order', () => {
    const ladder = tables.filter((t) => t.category === 'ladder');
    expect(ladder.map((t) => t.rung)).toEqual(LADDER_RUNG_IDS);
    expect(ladder[0].label).toBe('Rung 1 — The suffixes alone');
    expect(ladder[0].cols).toEqual(['Type 1', 'Type 2']);
    expect(ladder[0].rows.map((r) => r.label)).toEqual(SUFFIX_PGNS);
  });

  it('keys a ladder cell by its paradigm, so a form keeps one card across tabs', () => {
    const dabar = tables.find((t) => t.id === 'suffix-type1-dabar') ?? fail();
    const rung = tables.find((t) => t.id === 'ladder-dabar') ?? fail();
    const ids = new Set(getQuizCells(rung).map((c) => c.id));
    for (const cell of getQuizCells(dabar)) expect(ids.has(cell.id)).toBe(true);
    // Rung 8's suffix columns are rung 1's cells.
    const bare = new Set(getQuizCells(buildLadderTable(ladderRungs[0], 0)).map((c) => c.id));
    const pronouns = getQuizCells(buildLadderTable(ladderRungs[7], 7));
    expect(pronouns.filter((c) => bare.has(c.id))).toHaveLength(20);
  });

  it('grades a bare suffix typed with no consonant under it', () => {
    expect(gradeCell('ְכֶם', BARE_SUFFIXES.type1['2mp'])).toBe('correct');
    expect(gradeCell('ֵיהֶם', BARE_SUFFIXES.type1['2mp'])).toBe('wrong');
  });

  it('labels every tab', () => {
    expect(categoryTabLabel('pronouns')).toBe('Pronouns');
    expect(categoryTabLabel('ladder')).toBe('Suffix ladder');
    expect(categoryTabLabel('suffixes')).toBe('Noun suffixes');
    expect(categoryTabLabel('qatal')).toBe('Qal Qatal (Perfect)');
  });

  it('gives every table a unique id and a labelled category', () => {
    expect(new Set(tables.map((t) => t.id)).size).toBe(tables.length);
    for (const table of tables) expect(CATEGORY_LABELS[table.category]).toBeTruthy();
  });

  it('keeps every row as wide as the header', () => {
    for (const table of tables) {
      for (const row of table.rows) {
        expect(row.answers, table.id).toHaveLength(table.cols.length);
        expect(row.ids, table.id).toHaveLength(table.cols.length);
      }
    }
  });
});

// ─── Pronouns and demonstratives (#222) ────────────────────────────────────────

describe('the pronoun tables', () => {
  const tables = buildTableModels();
  const pronouns = buildPronounTable();
  const demos = buildDemonstrativeTable();
  const everyday = personalPronouns.filter((p) => !p.pgn.endsWith('-alt'));

  it('puts the two tables in a Pronouns tab, before the noun suffixes', () => {
    expect(ALL_CATEGORIES.indexOf('pronouns')).toBe(ALL_CATEGORIES.indexOf('suffixes') - 1);
    expect(isConjugation('pronouns')).toBe(false);
    expect(tables.filter((t) => t.category === 'pronouns').map((t) => t.id)).toEqual([
      pronouns.id,
      demos.id,
    ]);
  });

  it('lays the pronouns out 1c to 3f, singular and plural, from the grammar page', () => {
    expect(pronouns.cols).toEqual(['Singular', 'Plural']);
    expect(pronouns.rows.map((r) => r.label)).toEqual(['1c', '2m', '2f', '3m', '3f']);
    const cells = getQuizCells(pronouns);
    expect(cells).toHaveLength(10);
    // Down the singular column, then the plural: 1cs through 3fp.
    const byColumn = [...cells].sort((a, b) => a.colIndex - b.colIndex || a.rowIndex - b.rowIndex);
    expect(byColumn.map((c) => c.id?.split(':')[1])).toEqual([
      '1cs',
      '2ms',
      '2fs',
      '3ms',
      '3fs',
      '1cp',
      '2mp',
      '2fp',
      '3mp',
      '3fp',
    ]);
    for (const c of cells) {
      const entry = everyday.find((p) => c.id === `pronoun-independent:${p.pgn}`);
      expect(entry, c.id).toBeDefined();
      expect(c.answer).toBe(entry?.hebrew.normalize('NFC'));
    }
  });

  it('asks for the everyday forms', () => {
    const answers = getQuizCells(pronouns).map((c) => c.answer);
    expect(answers).toContain('אֲנִי'.normalize('NFC'));
    expect(answers).toContain('הֵם'.normalize('NFC'));
    expect(answers).not.toContain('אָנֹכִי'.normalize('NFC'));
    expect(answers).not.toContain('הֵמָּה'.normalize('NFC'));
  });

  it('shares its cells with the ladder’s pronoun rung, so a pronoun is one card', () => {
    const rung = tables.find((t) => t.id === 'ladder-pronouns') ?? fail();
    const ids = new Set(getQuizCells(rung).map((c) => c.id));
    for (const c of getQuizCells(pronouns)) expect(ids.has(c.id), c.id).toBe(true);
  });

  it('lays the demonstratives out near and far, by gender and number', () => {
    expect(demos.cols).toEqual(['Near', 'Far']);
    expect(demos.rows.map((r) => r.label)).toEqual(['ms', 'fs', 'mp', 'fp']);
    const at = (row: number) => demos.rows[row].answers;
    expect(at(0)).toEqual(['זֶה', 'הוּא'].map((f) => f.normalize('NFC')));
    expect(at(1)).toEqual(['זֹאת', 'הִיא'].map((f) => f.normalize('NFC')));
    // אֵלֶּה serves both genders: written once, on the mp row.
    expect(at(2)).toEqual(['אֵלֶּה', 'הֵם'].map((f) => f.normalize('NFC')));
    expect(at(3)).toEqual([null, 'הֵנָּה'.normalize('NFC')]);
    expect(demos.rows[2].ids).toEqual(['demonstrative-near:cp', 'demonstrative-far:mp']);
  });

  it('asks every demonstrative on the grammar page, once each', () => {
    const answers = getQuizCells(demos).map((c) => c.answer);
    expect(answers.sort()).toEqual(demonstratives.map((d) => d.hebrew.normalize('NFC')).sort());
  });

  it('marks every pronoun and demonstrative right when typed as the answer', () => {
    for (const table of [pronouns, demos]) {
      for (const c of getQuizCells(table))
        expect(gradeCell(c.answer, c.answer), c.id).toBe('correct');
    }
  });

  it('also counts the longer alternate, wherever its everyday form is the answer', () => {
    const alt = (pgn: string) => personalPronouns.find((p) => p.pgn === pgn)?.hebrew ?? '';
    const answer = (
      table: { rows: { ids?: (string | null)[]; answers: (string | null)[] }[] },
      id: string,
    ) => {
      for (const row of table.rows) {
        const i = row.ids?.indexOf(id) ?? -1;
        if (i >= 0) return row.answers[i] ?? '';
      }
      return fail();
    };
    expect(gradeCell(alt('1cs-alt'), answer(pronouns, 'pronoun-independent:1cs'))).toBe('correct');
    expect(gradeCell(alt('3mp-alt'), answer(pronouns, 'pronoun-independent:3mp'))).toBe('correct');
    expect(gradeCell(alt('3mp-alt'), answer(demos, 'demonstrative-far:mp'))).toBe('correct');
    // A pointing slip in the alternate is still only a pointing slip.
    expect(gradeCell('הֵמָה', answer(pronouns, 'pronoun-independent:3mp'))).toBe('dagesh-only');
    // The alternate belongs to its own person: אָנֹכִי is not “we”.
    expect(gradeCell(alt('1cs-alt'), answer(pronouns, 'pronoun-independent:1cp'))).toBe('wrong');
  });
});

describe('gradeCell', () => {
  it('passes a correctly typed form', () => {
    expect(gradeCell('קָטַלְתָּ', 'קָטַלְתָּ')).toBe('correct');
  });

  it('grades against the stored form even when it carries a stress mark', () => {
    expect(gradeCell('קָטַלְתָּ', 'קָטַ֫לְתָּ')).toBe('correct');
  });

  it('accepts a last letter the keyboard has not yet turned into its final form', () => {
    expect(gradeCell('בְּנִיתֶמ', 'בְּנִיתֶם')).toBe('correct');
  });

  it('separates a missing dagesh from a wrong vowel from a wrong consonant', () => {
    expect(gradeCell('כָתַב', 'כָּתַב')).toBe('dagesh-only');
    expect(gradeCell('כָּתֵב', 'כָּתַב')).toBe('nikud-only');
    expect(gradeCell('קָטַל', 'כָּתַב')).toBe('wrong');
  });

  it('marks an empty cell wrong', () => {
    expect(gradeCell('  ', 'קָטַל')).toBe('wrong');
  });
});

describe('countsAsCorrect', () => {
  it('forgives pointing when lenient and nothing when strict', () => {
    expect(countsAsCorrect('nikud-only', false)).toBe(true);
    expect(countsAsCorrect('dagesh-only', false)).toBe(true);
    expect(countsAsCorrect('nikud-only', true)).toBe(false);
    expect(countsAsCorrect('dagesh-only', true)).toBe(false);
  });

  it('never forgives a wrong consonant and always passes an exact answer', () => {
    expect(countsAsCorrect('wrong', false)).toBe(false);
    expect(countsAsCorrect('correct', true)).toBe(true);
  });
});
