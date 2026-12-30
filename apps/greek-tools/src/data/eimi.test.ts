// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { bareLetters, corpusWords, hasCorpus, plainForm } from '../test/corpus';
import { type EimiColumn, eimiColumns, eimiLookAlikes, eimiOtherForms } from './eimi';
import { PERSONS, type PersonNum } from './grammar';

const MOOD_CODE: Record<EimiColumn['mood'], string> = {
  Indicative: 'I',
  Subjunctive: 'S',
  Imperative: 'D',
};

/** "ἐστί(ν)" stands for two spellings. */
const spellings = (form: string): string[] =>
  form.includes('(ν)') ? [form.replace('(ν)', ''), form.replace('(ν)', 'ν')] : [form];

/** Forms no New Testament verse uses. Regular, but the text cannot vouch for them. */
const UNATTESTED = ['pres-imp/2pl=ἔστε'];

describe('εἰμί', () => {
  it('has all six persons in every column but the imperative, which has no first person', () => {
    for (const c of eimiColumns) {
      const expected = c.mood === 'Imperative' ? PERSONS.filter((p) => p[0] !== '1') : PERSONS;
      expect(Object.keys(c.forms).sort(), c.id).toEqual([...expected].sort());
    }
  });

  it('gives an alternate only beside a form it differs from', () => {
    for (const c of eimiColumns) {
      for (const [person, alternate] of Object.entries(c.alternates ?? {})) {
        expect(c.forms[person as PersonNum]).toBeTruthy();
        expect(c.forms[person as PersonNum]).not.toBe(alternate);
      }
    }
  });

  it('lists look-alikes that share their letters and nothing else', () => {
    for (const { forms } of eimiLookAlikes) {
      expect(new Set(forms.map((f) => bareLetters(f.form))).size).toBe(1);
      expect(new Set(forms.map((f) => f.form)).size).toBe(forms.length);
    }
  });
});

describe.skipIf(!hasCorpus)('εἰμί against the Greek New Testament', () => {
  // MorphGNT also keeps text-critical signs (⸀ ⸂ ⸃) on a word.
  const clean = (s: string) =>
    plainForm(s)
      .replace(/[\u2E00-\u2E2F]/g, '')
      .toLowerCase();
  const words = hasCorpus
    ? corpusWords().map((w) => ({ form: clean(w.form), lemma: w.lemma, parsing: w.parsing }))
    : [];
  const eimi = words.filter((w) => w.lemma === 'εἰμί');

  it('attests every finite form under its own parse', () => {
    const missing: string[] = [];
    for (const c of eimiColumns) {
      for (const set of [c.forms, c.alternates ?? {}]) {
        for (const [person, form] of Object.entries(set)) {
          const found = eimi.some(
            (w) =>
              spellings(form).map(clean).includes(w.form) &&
              w.parsing[0] === person[0] &&
              w.parsing[1] === c.tense[0] &&
              w.parsing[3] === MOOD_CODE[c.mood] &&
              w.parsing[5] === (person.endsWith('sg') ? 'S' : 'P'),
          );
          if (!found) missing.push(`${c.id}/${person}=${form}`);
        }
      }
    }
    expect(missing).toEqual(UNATTESTED);
  });

  it('leaves out no finite tense and mood the text uses', () => {
    const shown = new Set(eimiColumns.map((c) => `${c.tense[0]}${MOOD_CODE[c.mood]}`));
    shown.add('PO'); // the optative εἴη, listed with the other forms
    const used = new Set(
      eimi.filter((w) => w.parsing[0] !== '-').map((w) => w.parsing[1] + w.parsing[3]),
    );
    expect(used).toEqual(shown);
  });

  it('attests the infinitives, the participle and the optative', () => {
    const parses: Record<string, string[]> = {
      'Present infinitive': ['-PAN----'],
      'Future infinitive': ['-FMN----'],
      'Present participle, nom. sg.': ['-PAPNSM-', '-PAPNSF-', '-PAPNSN-'],
      'Present participle, gen. sg.': ['-PAPGSM-', '-PAPGSF-', '-PAPGSN-'],
      'Present optative, 3rd sg.': ['3PAO-S--'],
    };
    for (const { label, form } of eimiOtherForms) {
      form.split(', ').forEach((f, i) => {
        const found = eimi.some((w) => w.form === clean(f) && w.parsing === parses[label][i]);
        expect(found, `${label}: ${f}`).toBe(true);
      });
    }
  });

  it('attests every look-alike', () => {
    for (const { form } of eimiLookAlikes.flatMap((l) => l.forms)) {
      expect(
        words.some((w) => w.form === clean(form)),
        form,
      ).toBe(true);
    }
  });
});
