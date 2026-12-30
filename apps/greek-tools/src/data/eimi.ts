/**
 * εἰμί, "I am", in every tense and mood the New Testament uses.
 *
 * Kept apart from `verbParadigms`, which the paradigm and parse quizzes read as
 * a list of λύω tables. Every form here is checked against the Greek New
 * Testament in `eimi.test.ts`.
 */

import type { PersonNum } from './grammar';

export interface EimiColumn {
  id: string;
  tense: 'Present' | 'Imperfect' | 'Future';
  mood: 'Indicative' | 'Subjunctive' | 'Imperative';
  /** What the first form of the column means. */
  gloss: string;
  /** undefined = the form does not exist (1st person imperative) */
  forms: Partial<Record<PersonNum, string>>;
  /** A second spelling the New Testament also uses for the same parse. */
  alternates?: Partial<Record<PersonNum, string>>;
}

/** In reading order: the indicative tenses, then the other moods. */
export const eimiColumns: EimiColumn[] = [
  {
    id: 'pres-ind',
    tense: 'Present',
    mood: 'Indicative',
    gloss: 'I am',
    forms: {
      '1sg': 'εἰμί',
      '2sg': 'εἶ',
      '3sg': 'ἐστί(ν)',
      '1pl': 'ἐσμέν',
      '2pl': 'ἐστέ',
      '3pl': 'εἰσί(ν)',
    },
  },
  {
    id: 'impf-ind',
    tense: 'Imperfect',
    mood: 'Indicative',
    gloss: 'I was',
    forms: {
      '1sg': 'ἤμην',
      '2sg': 'ἦς',
      '3sg': 'ἦν',
      '1pl': 'ἦμεν',
      '2pl': 'ἦτε',
      '3pl': 'ἦσαν',
    },
    alternates: { '2sg': 'ἦσθα', '1pl': 'ἤμεθα' },
  },
  {
    id: 'fut-ind',
    tense: 'Future',
    mood: 'Indicative',
    gloss: 'I will be',
    forms: {
      '1sg': 'ἔσομαι',
      '2sg': 'ἔσῃ',
      '3sg': 'ἔσται',
      '1pl': 'ἐσόμεθα',
      '2pl': 'ἔσεσθε',
      '3pl': 'ἔσονται',
    },
  },
  {
    id: 'pres-subj',
    tense: 'Present',
    mood: 'Subjunctive',
    gloss: 'I may be',
    forms: {
      '1sg': 'ὦ',
      '2sg': 'ᾖς',
      '3sg': 'ᾖ',
      '1pl': 'ὦμεν',
      '2pl': 'ἦτε',
      '3pl': 'ὦσι(ν)',
    },
  },
  {
    id: 'pres-imp',
    tense: 'Present',
    mood: 'Imperative',
    gloss: 'be!',
    forms: { '2sg': 'ἴσθι', '3sg': 'ἔστω', '2pl': 'ἔστε', '3pl': 'ἔστωσαν' },
    alternates: { '3sg': 'ἤτω' },
  },
];

export interface EimiOtherForm {
  label: string;
  form: string;
  gloss: string;
}

/** The forms with no person and number, and the one optative in use. */
export const eimiOtherForms: EimiOtherForm[] = [
  { label: 'Present infinitive', form: 'εἶναι', gloss: 'to be' },
  { label: 'Future infinitive', form: 'ἔσεσθαι', gloss: 'to be about to be' },
  { label: 'Present participle, nom. sg.', form: 'ὤν, οὖσα, ὄν', gloss: 'being' },
  { label: 'Present participle, gen. sg.', form: 'ὄντος, οὔσης, ὄντος', gloss: 'being' },
  { label: 'Present optative, 3rd sg.', form: 'εἴη', gloss: 'may it be, might be' },
];

export interface EimiLookAlike {
  /** The spellings that get confused, each with its meaning. */
  forms: { form: string; meaning: string }[];
}

/** Same letters, different word: only the breathing, accent or iota subscript differs. */
export const eimiLookAlikes: EimiLookAlike[] = [
  {
    forms: [
      { form: 'εἶ', meaning: 'you are' },
      { form: 'εἰ', meaning: 'if' },
    ],
  },
  {
    forms: [
      { form: 'ἦν', meaning: 'he, she, it was' },
      { form: 'ἥν', meaning: 'whom, which (relative)' },
    ],
  },
  {
    forms: [
      { form: 'ἦς', meaning: 'you were' },
      { form: 'ᾖς', meaning: 'you may be' },
      { form: 'ἧς', meaning: 'of whom, of which (relative)' },
    ],
  },
  {
    forms: [
      { form: 'ᾖ', meaning: 'he, she, it may be' },
      { form: 'ἤ', meaning: 'or, than' },
      { form: 'ἡ', meaning: 'the (feminine)' },
      { form: 'ᾗ', meaning: 'to whom, to which (relative)' },
    ],
  },
  {
    forms: [
      { form: 'ὤν', meaning: 'being' },
      { form: 'ὧν', meaning: 'of whom, of which (relative)' },
    ],
  },
];
