// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { stripAccentMarks } from '../lib/greek-input';
import { buildTableModels, type TableModel } from '../lib/paradigm-quiz';
import { corpusWords, hasCorpus } from '../test/corpus';
import { attestedAfterAll, unattestedForms } from '../test/paradigm-attestation';
import { CASES, NUMBERS, nounParadigms } from './grammar';
import { NOUN_ALTERNATES, nounExamples, nounParadigmWith } from './noun-examples';
import { LADDER_RUNG_IDS } from './paradigm-ladder';

const ALTERNATES = Object.entries(NOUN_ALTERNATES).flatMap(([id, list]) =>
  list.map((example) => ({ id, example })),
);

/** The quiz table for one pattern shown with one word. */
function tableWith(id: string, lemma: string): TableModel {
  return buildTableModels({ [id]: lemma }).find((t) => t.id === `noun-${id}`) as TableModel;
}

describe('the example words as data', () => {
  it('lists words only for patterns that exist, and never a pattern’s own word again', () => {
    for (const [id, list] of Object.entries(NOUN_ALTERNATES)) {
      const pattern = nounParadigms.find((p) => p.id === id);
      expect(pattern, id).toBeDefined();
      const lemmas = nounExamples(id).map((e) => e.lemma);
      expect(new Set(lemmas).size, id).toBe(lemmas.length);
      expect(list.length, id).toBeGreaterThan(0);
      expect(lemmas.length, `${id}: 3–5 words in all`).toBeLessThanOrEqual(5);
    }
  });

  it('names each word by its nominative singular, and in its title', () => {
    for (const { id, example } of ALTERNATES) {
      expect(example.forms.nom.sg.full, `${id}/${example.lemma}`).toBe(example.lemma);
      expect(example.name, `${id}/${example.lemma}`).toContain(example.lemma);
    }
  });

  it('writes every form out, and each ends in the ending it shows', () => {
    // A stop before σ is written ξ or ψ, so σαρξί(ν) shows the ending σί(ν).
    const bare = (s: string) => stripAccentMarks(s.normalize('NFC'));
    for (const { id, example } of ALTERNATES) {
      for (const c of CASES) {
        for (const n of NUMBERS) {
          const { full, ending } = example.forms[c][n];
          const ok =
            bare(full).endsWith(bare(ending)) ||
            (/^σ/.test(ending) && /[ξψ]$/.test(bare(full).slice(0, -bare(ending).length + 1)));
          expect(ok, `${id}/${example.lemma} ${c} ${n}: ${full} / ${ending}`).toBe(true);
        }
      }
    }
  });
});

describe('a pattern shown with another word', () => {
  it('keeps the pattern’s id and declension, and takes the word’s name, gender and forms', () => {
    const pattern = nounParadigms.find((p) => p.id === '3-mute');
    if (!pattern) throw new Error('3-mute is missing');
    const shown = nounParadigmWith(pattern, 'πούς');
    expect(shown.id).toBe('3-mute');
    expect(shown.declension).toBe('3rd');
    expect(shown.gender).toBe('masculine');
    expect(shown.forms.gen.sg.full).toBe('ποδός');
  });

  it('falls back to the pattern’s own word for a word it does not have', () => {
    const pattern = nounParadigms[0];
    expect(nounParadigmWith(pattern, undefined)).toBe(pattern);
    expect(nounParadigmWith(pattern, 'λόγος')).toBe(pattern);
  });

  it('knows no words for an unknown pattern', () => {
    expect(nounExamples('no-such-pattern')).toEqual([]);
  });

  it('builds the quiz table under the same id and shape, so ladder progress carries over', () => {
    const own = buildTableModels();
    for (const { id, example } of ALTERNATES) {
      const before = own.find((t) => t.id === `noun-${id}`) as TableModel;
      const after = tableWith(id, example.lemma);
      expect(after.id).toBe(before.id);
      expect(after.label).toBe(example.name);
      expect(after.rows.map((r) => r.label)).toEqual(before.rows.map((r) => r.label));
      expect(after.cols).toEqual(before.cols);
      expect(after.rows[0].answers[0]).toBe(example.lemma);
    }
    // And a word picked for one pattern leaves the others alone.
    const picked = buildTableModels({ '2m-os': 'κύριος' });
    expect(picked.find((t) => t.id === 'noun-2n-on')?.rows[0].answers[0]).toBe('ἔργον');
  });

  it('offers words on every noun rung of the ladder', () => {
    for (const rung of LADDER_RUNG_IDS.filter((r) => r.startsWith('noun-'))) {
      expect(nounExamples(rung.replace(/^noun-/, '')).length, rung).toBeGreaterThan(1);
    }
  });
});

// ─── Against the Greek New Testament ──────────────────────────────────────────
//
// Checked the way the ladder's own words are (`paradigm-ladder.test.ts`): each
// form is looked up for its lemma, case and number, and a form the text does
// not use is named here. These are regular forms the New Testament happens not
// to use; a Greek instructor should confirm them. A form not listed and not in
// the text is what a typo looks like.

/** `<pattern id>/<lemma>` → the forms the text lacks, as `<case>/<number>=<form>`. */
const UNATTESTED: Record<string, string[]> = {
  '1f-eta/ἀρχή': ['Gen/Plural=ἀρχῶν'],
  '1f-alpha-impure/θάλασσα': [
    'Nom/Plural=θάλασσαι',
    'Gen/Plural=θαλασσῶν',
    'Dat/Plural=θαλάσσαις',
    'Acc/Plural=θαλάσσας',
    'Voc/Plural=θάλασσαι',
  ],
  '2m-os/κύριος': ['Acc/Plural=κυρίους'],
  '2m-os/θεός': ['Gen/Plural=θεῶν'],
  '2n-on/πλοῖον': ['Dat/Plural=πλοίοις'],
  '2n-on/δαιμόνιον': ['Dat/Singular=δαιμονίῳ'],
  '3-mute/νύξ': ['Nom/Plural=νύκτες', 'Gen/Plural=νυκτῶν', 'Dat/Plural=νυξίν', 'Voc/Plural=νύκτες'],
  '3-mute/πούς': ['Dat/Singular=ποδί'],
  '3-i-stem/πόλις': ['Voc/Singular=πόλι'],
  '3-i-stem/δύναμις': ['Voc/Singular=δύναμι'],
  '3-u-stem/ἀρχιερεύς': ['Voc/Singular=ἀρχιερεῦ'],
  '3-u-stem/ἱερεύς': ['Gen/Singular=ἱερέως', 'Voc/Singular=ἱερεῦ'],
  '3-s-stem/ἔτος': ['Nom/Singular=ἔτος', 'Gen/Singular=ἔτους'],
};

describe.skipIf(!hasCorpus)('the example words against the Greek New Testament', () => {
  const words = hasCorpus ? corpusWords() : [];

  for (const { id, example } of ALTERNATES) {
    const key = `${id}/${example.lemma}`;
    it(`${key}: every form is attested in its case and number, or named as unattested`, () => {
      expect(unattestedForms(words, example.lemma, tableWith(id, example.lemma))).toEqual(
        UNATTESTED[key] ?? [],
      );
    });
  }

  it('keeps UNATTESTED honest: every entry names a word, and a form the text lacks', () => {
    for (const [key, listed] of Object.entries(UNATTESTED)) {
      const [id, lemma] = key.split('/');
      expect(
        NOUN_ALTERNATES[id]?.some((e) => e.lemma === lemma),
        key,
      ).toBe(true);
      expect(attestedAfterAll(words, lemma, tableWith(id, lemma), listed), key).toEqual([]);
    }
  });
});
