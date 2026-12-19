import { describe, expect, it } from 'vitest';
import type { MorphWord } from '../data/morphgnt';
import type { GNTParseItem } from './gnt-parse';
import {
  emptyReaderAnswer,
  gradeLexicalForm,
  gradeReaderAnswer,
  readerParseConcept,
  readerVerbAt,
  STARTER_PASSAGES,
} from './reader-parse';

const WORDS: MorphWord[] = [
  { text: 'Ἐν', lemma: 'ἐν', pos: 'P-', parsing: '--------' },
  { text: 'ἦν', lemma: 'εἰμί', pos: 'V-', parsing: '3IAI-S--' },
  { text: 'λέγων,', lemma: 'λέγω', pos: 'V-', parsing: '-PAPNSM-' },
  { text: 'ἔστω', lemma: 'εἰμί', pos: 'V-', parsing: '??????--' },
];

describe('readerVerbAt', () => {
  it('finds the verb at a position, as /parse/gnt would ask it', () => {
    const item = readerVerbAt(WORDS, 'John 1:1', 1);
    expect(item).toMatchObject({
      type: 'finite',
      form: 'ἦν',
      lemma: 'εἰμί',
      verseRef: 'John 1:1',
      wordIndex: 1,
      tense: 'imperfect',
    });
    expect(readerVerbAt(WORDS, 'John 1:1', 2)).toMatchObject({ type: 'participle', form: 'λέγων' });
  });

  it('is null for a word that is not a parsable verb', () => {
    expect(readerVerbAt(WORDS, 'John 1:1', 0)).toBeNull();
    expect(readerVerbAt(WORDS, 'John 1:1', 3)).toBeNull();
    expect(readerVerbAt(WORDS, 'John 1:1', 9)).toBeNull();
  });
});

describe('gradeLexicalForm', () => {
  it('compares letters, not accents or breathings', () => {
    expect(gradeLexicalForm('εἰμί', 'εἰμί')).toBe(true);
    expect(gradeLexicalForm('ειμι', 'εἰμί')).toBe(true);
    expect(gradeLexicalForm(' ΕΙΜΙ ', 'εἰμί')).toBe(true);
  });

  it('applies final sigma to what was typed', () => {
    expect(gradeLexicalForm('λογοσ', 'λόγος')).toBe(true);
  });

  it('marks another word, or nothing, wrong', () => {
    expect(gradeLexicalForm('λεγω', 'εἰμί')).toBe(false);
    expect(gradeLexicalForm('', 'εἰμί')).toBe(false);
    expect(gradeLexicalForm('  ', 'εἰμί')).toBe(false);
  });
});

describe('gradeReaderAnswer', () => {
  const item = readerVerbAt(WORDS, 'John 1:1', 1) as GNTParseItem;
  const parse = {
    tense: 'imperfect',
    voice: 'active',
    mood: 'indicative',
    person: '3rd',
    number: 'singular',
  } as const;

  it('is all correct only with the parse and the lexical form', () => {
    const right = gradeReaderAnswer(item, { ...emptyReaderAnswer(), ...parse, lexical: 'ειμι' });
    expect(right).toMatchObject({
      allCorrect: true,
      parseCorrect: true,
      lexical: true,
      tense: true,
    });

    const noLexical = gradeReaderAnswer(item, { ...emptyReaderAnswer(), ...parse });
    expect(noLexical).toMatchObject({
      allCorrect: false,
      parseCorrect: true,
      lexical: false,
      tense: true,
    });

    const wrongTense = gradeReaderAnswer(item, {
      ...emptyReaderAnswer(),
      ...parse,
      tense: 'aorist',
      lexical: 'ειμι',
    });
    expect(wrongTense).toMatchObject({
      allCorrect: false,
      parseCorrect: false,
      lexical: true,
      tense: false,
    });
  });
});

describe('readerParseConcept', () => {
  it('is the kind of form under the reader namespace', () => {
    expect(readerParseConcept({ tense: 'aorist', voice: 'passive', mood: 'participle' })).toBe(
      'parse/reader/aorist-passive-participle',
    );
  });
});

describe('STARTER_PASSAGES', () => {
  it('names chapters by MorphGNT book code', () => {
    expect(STARTER_PASSAGES.map((p) => `${p.book}.${p.chapter}`)).toEqual([
      '1JN.1',
      'JHN.1',
      'MRK.1',
    ]);
  });
});
