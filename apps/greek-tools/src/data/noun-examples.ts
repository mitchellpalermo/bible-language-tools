/**
 * Other example words for the noun patterns.
 *
 * A noun pattern (`nounParadigms` in `grammar.ts`) is shown with one word, and
 * a student whose course or textbook teaches the pattern with another word can
 * pick that one instead, on the Grammar page and in the paradigm quiz.
 *
 * Things to know before changing this list:
 *
 * - **Every form is written out in full, by hand.** Nothing is built from a
 *   stem: the accent moves (ἄνθρωπος, ἀνθρώπου; θεός, θεοῦ) and a generated
 *   form gets that wrong without looking wrong. Nothing is taken from MorphGNT
 *   either, which lacks many plurals and vocatives.
 * - **Each word is checked against the Greek New Testament**
 *   (`noun-examples.test.ts`). A form the text does not use is listed there by
 *   name, so a typo cannot pass as an unattested form.
 * - **The pattern id never changes with the word.** Ladder progress and the
 *   attempt log (`paradigm/noun-<id>/r<row>c<col>`) are stored under the
 *   pattern, so writing καρδία counts for the ἡμέρα rung, and the rows and
 *   columns are the same whatever word fills them.
 * - **The pattern's own word comes first and is the default.** A word is named
 *   by its lexical form (its nominative singular), which is also what the
 *   stored choice holds (`src/lib/noun-example-choice.ts`). Never respell one:
 *   a stored choice that no longer matches falls back to the default.
 * - A pattern with no entry here (νεανίας) shows no picker.
 */

import { CASES, type CaseKey, type NounParadigm, nounParadigms } from './grammar';

/** One word a noun pattern can be shown with. */
export type NounExample = Omit<NounParadigm, 'id' | 'declension'> & {
  /** The lexical form: what the picker lists and the stored choice holds. */
  lemma: string;
};

/** Singular form, its ending, plural form, its ending. */
type Row = readonly [string, string, string, string];

function forms(rows: Record<CaseKey, Row>): NounParadigm['forms'] {
  return Object.fromEntries(
    CASES.map((c) => {
      const [sg, sgEnding, pl, plEnding] = rows[c];
      return [c, { sg: { full: sg, ending: sgEnding }, pl: { full: pl, ending: plEnding } }];
    }),
  ) as NounParadigm['forms'];
}

/** The other words, by pattern id. The pattern's own word is not repeated here. */
export const NOUN_ALTERNATES: Readonly<Record<string, readonly NounExample[]>> = {
  '1f-alpha-pure': [
    {
      lemma: 'καρδία',
      name: '1st Decl. Feminine — καρδία (α-pure)',
      gender: 'feminine',
      forms: forms({
        nom: ['καρδία', 'α', 'καρδίαι', 'αι'],
        gen: ['καρδίας', 'ας', 'καρδιῶν', 'ων'],
        dat: ['καρδίᾳ', 'ᾳ', 'καρδίαις', 'αις'],
        acc: ['καρδίαν', 'αν', 'καρδίας', 'ας'],
        voc: ['καρδία', 'α', 'καρδίαι', 'αι'],
      }),
    },
    {
      lemma: 'ἐκκλησία',
      name: '1st Decl. Feminine — ἐκκλησία (α-pure)',
      gender: 'feminine',
      forms: forms({
        nom: ['ἐκκλησία', 'α', 'ἐκκλησίαι', 'αι'],
        gen: ['ἐκκλησίας', 'ας', 'ἐκκλησιῶν', 'ων'],
        dat: ['ἐκκλησίᾳ', 'ᾳ', 'ἐκκλησίαις', 'αις'],
        acc: ['ἐκκλησίαν', 'αν', 'ἐκκλησίας', 'ας'],
        voc: ['ἐκκλησία', 'α', 'ἐκκλησίαι', 'αι'],
      }),
    },
    {
      lemma: 'ἁμαρτία',
      name: '1st Decl. Feminine — ἁμαρτία (α-pure)',
      gender: 'feminine',
      forms: forms({
        nom: ['ἁμαρτία', 'α', 'ἁμαρτίαι', 'αι'],
        gen: ['ἁμαρτίας', 'ας', 'ἁμαρτιῶν', 'ων'],
        dat: ['ἁμαρτίᾳ', 'ᾳ', 'ἁμαρτίαις', 'αις'],
        acc: ['ἁμαρτίαν', 'αν', 'ἁμαρτίας', 'ας'],
        voc: ['ἁμαρτία', 'α', 'ἁμαρτίαι', 'αι'],
      }),
    },
  ],
  '1f-eta': [
    {
      lemma: 'γραφή',
      name: '1st Decl. Feminine — γραφή (η)',
      gender: 'feminine',
      forms: forms({
        nom: ['γραφή', 'ή', 'γραφαί', 'αί'],
        gen: ['γραφῆς', 'ῆς', 'γραφῶν', 'ῶν'],
        dat: ['γραφῇ', 'ῇ', 'γραφαῖς', 'αῖς'],
        acc: ['γραφήν', 'ήν', 'γραφάς', 'άς'],
        voc: ['γραφή', 'ή', 'γραφαί', 'αί'],
      }),
    },
    {
      lemma: 'ἀρχή',
      name: '1st Decl. Feminine — ἀρχή (η)',
      gender: 'feminine',
      forms: forms({
        nom: ['ἀρχή', 'ή', 'ἀρχαί', 'αί'],
        gen: ['ἀρχῆς', 'ῆς', 'ἀρχῶν', 'ῶν'],
        dat: ['ἀρχῇ', 'ῇ', 'ἀρχαῖς', 'αῖς'],
        acc: ['ἀρχήν', 'ήν', 'ἀρχάς', 'άς'],
        voc: ['ἀρχή', 'ή', 'ἀρχαί', 'αί'],
      }),
    },
    {
      lemma: 'ψυχή',
      name: '1st Decl. Feminine — ψυχή (η)',
      gender: 'feminine',
      forms: forms({
        nom: ['ψυχή', 'ή', 'ψυχαί', 'αί'],
        gen: ['ψυχῆς', 'ῆς', 'ψυχῶν', 'ῶν'],
        dat: ['ψυχῇ', 'ῇ', 'ψυχαῖς', 'αῖς'],
        acc: ['ψυχήν', 'ήν', 'ψυχάς', 'άς'],
        voc: ['ψυχή', 'ή', 'ψυχαί', 'αί'],
      }),
    },
  ],
  '1f-alpha-impure': [
    {
      lemma: 'γλῶσσα',
      name: '1st Decl. Feminine — γλῶσσα (α-impure)',
      gender: 'feminine',
      forms: forms({
        nom: ['γλῶσσα', 'α', 'γλῶσσαι', 'αι'],
        gen: ['γλώσσης', 'ης', 'γλωσσῶν', 'ων'],
        dat: ['γλώσσῃ', 'ῃ', 'γλώσσαις', 'αις'],
        acc: ['γλῶσσαν', 'αν', 'γλώσσας', 'ας'],
        voc: ['γλῶσσα', 'α', 'γλῶσσαι', 'αι'],
      }),
    },
    {
      lemma: 'θάλασσα',
      name: '1st Decl. Feminine — θάλασσα (α-impure)',
      gender: 'feminine',
      forms: forms({
        nom: ['θάλασσα', 'α', 'θάλασσαι', 'αι'],
        gen: ['θαλάσσης', 'ης', 'θαλασσῶν', 'ων'],
        dat: ['θαλάσσῃ', 'ῃ', 'θαλάσσαις', 'αις'],
        acc: ['θάλασσαν', 'αν', 'θαλάσσας', 'ας'],
        voc: ['θάλασσα', 'α', 'θάλασσαι', 'αι'],
      }),
    },
  ],
  '2m-os': [
    {
      lemma: 'ἄνθρωπος',
      name: '2nd Decl. Masculine — ἄνθρωπος',
      gender: 'masculine',
      forms: forms({
        nom: ['ἄνθρωπος', 'ος', 'ἄνθρωποι', 'οι'],
        gen: ['ἀνθρώπου', 'ου', 'ἀνθρώπων', 'ων'],
        dat: ['ἀνθρώπῳ', 'ῳ', 'ἀνθρώποις', 'οις'],
        acc: ['ἄνθρωπον', 'ον', 'ἀνθρώπους', 'ους'],
        voc: ['ἄνθρωπε', 'ε', 'ἄνθρωποι', 'οι'],
      }),
    },
    {
      lemma: 'κύριος',
      name: '2nd Decl. Masculine — κύριος',
      gender: 'masculine',
      forms: forms({
        nom: ['κύριος', 'ος', 'κύριοι', 'οι'],
        gen: ['κυρίου', 'ου', 'κυρίων', 'ων'],
        dat: ['κυρίῳ', 'ῳ', 'κυρίοις', 'οις'],
        acc: ['κύριον', 'ον', 'κυρίους', 'ους'],
        voc: ['κύριε', 'ε', 'κύριοι', 'οι'],
      }),
    },
    {
      // Accented on the ending, so the endings carry the accent, as φωνή's do.
      lemma: 'θεός',
      name: '2nd Decl. Masculine — θεός',
      gender: 'masculine',
      forms: forms({
        nom: ['θεός', 'ός', 'θεοί', 'οί'],
        gen: ['θεοῦ', 'οῦ', 'θεῶν', 'ῶν'],
        dat: ['θεῷ', 'ῷ', 'θεοῖς', 'οῖς'],
        acc: ['θεόν', 'όν', 'θεούς', 'ούς'],
        voc: ['θεέ', 'έ', 'θεοί', 'οί'],
      }),
    },
  ],
  '2n-on': [
    {
      lemma: 'τέκνον',
      name: '2nd Decl. Neuter — τέκνον',
      gender: 'neuter',
      forms: forms({
        nom: ['τέκνον', 'ον', 'τέκνα', 'α'],
        gen: ['τέκνου', 'ου', 'τέκνων', 'ων'],
        dat: ['τέκνῳ', 'ῳ', 'τέκνοις', 'οις'],
        acc: ['τέκνον', 'ον', 'τέκνα', 'α'],
        voc: ['τέκνον', 'ον', 'τέκνα', 'α'],
      }),
    },
    {
      lemma: 'πλοῖον',
      name: '2nd Decl. Neuter — πλοῖον',
      gender: 'neuter',
      forms: forms({
        nom: ['πλοῖον', 'ον', 'πλοῖα', 'α'],
        gen: ['πλοίου', 'ου', 'πλοίων', 'ων'],
        dat: ['πλοίῳ', 'ῳ', 'πλοίοις', 'οις'],
        acc: ['πλοῖον', 'ον', 'πλοῖα', 'α'],
        voc: ['πλοῖον', 'ον', 'πλοῖα', 'α'],
      }),
    },
    {
      lemma: 'δαιμόνιον',
      name: '2nd Decl. Neuter — δαιμόνιον',
      gender: 'neuter',
      forms: forms({
        nom: ['δαιμόνιον', 'ον', 'δαιμόνια', 'α'],
        gen: ['δαιμονίου', 'ου', 'δαιμονίων', 'ων'],
        dat: ['δαιμονίῳ', 'ῳ', 'δαιμονίοις', 'οις'],
        acc: ['δαιμόνιον', 'ον', 'δαιμόνια', 'α'],
        voc: ['δαιμόνιον', 'ον', 'δαιμόνια', 'α'],
      }),
    },
  ],
  '3-mute': [
    {
      lemma: 'νύξ',
      name: '3rd Decl. Mute Stem — νύξ (κτ-stem)',
      gender: 'feminine',
      forms: forms({
        nom: ['νύξ', 'ξ', 'νύκτες', 'ες'],
        gen: ['νυκτός', 'ός', 'νυκτῶν', 'ῶν'],
        dat: ['νυκτί', 'ί', 'νυξί(ν)', 'σί(ν)'],
        acc: ['νύκτα', 'α', 'νύκτας', 'ας'],
        voc: ['νύξ', 'ξ', 'νύκτες', 'ες'],
      }),
    },
    {
      // Masculine, so the Grammar page gives it the masculine article.
      lemma: 'πούς',
      name: '3rd Decl. Mute Stem — πούς (δ-stem)',
      gender: 'masculine',
      forms: forms({
        nom: ['πούς', 'ς', 'πόδες', 'ες'],
        gen: ['ποδός', 'ός', 'ποδῶν', 'ῶν'],
        dat: ['ποδί', 'ί', 'ποσί(ν)', 'σί(ν)'],
        acc: ['πόδα', 'α', 'πόδας', 'ας'],
        voc: ['πούς', 'ς', 'πόδες', 'ες'],
      }),
    },
  ],
  '3-i-stem': [
    {
      lemma: 'πόλις',
      name: '3rd Decl. i-Stem — πόλις',
      gender: 'feminine',
      forms: forms({
        nom: ['πόλις', 'ις', 'πόλεις', 'εις'],
        gen: ['πόλεως', 'εως', 'πόλεων', 'εων'],
        dat: ['πόλει', 'ει', 'πόλεσι(ν)', 'εσι(ν)'],
        acc: ['πόλιν', 'ιν', 'πόλεις', 'εις'],
        voc: ['πόλι', 'ι', 'πόλεις', 'εις'],
      }),
    },
    {
      lemma: 'δύναμις',
      name: '3rd Decl. i-Stem — δύναμις',
      gender: 'feminine',
      forms: forms({
        nom: ['δύναμις', 'ις', 'δυνάμεις', 'εις'],
        gen: ['δυνάμεως', 'εως', 'δυνάμεων', 'εων'],
        dat: ['δυνάμει', 'ει', 'δυνάμεσι(ν)', 'εσι(ν)'],
        acc: ['δύναμιν', 'ιν', 'δυνάμεις', 'εις'],
        voc: ['δύναμι', 'ι', 'δυνάμεις', 'εις'],
      }),
    },
  ],
  '3-u-stem': [
    {
      lemma: 'ἀρχιερεύς',
      name: '3rd Decl. υ-Stem — ἀρχιερεύς',
      gender: 'masculine',
      forms: forms({
        nom: ['ἀρχιερεύς', 'ς', 'ἀρχιερεῖς', 'εῖς'],
        gen: ['ἀρχιερέως', 'ως', 'ἀρχιερέων', 'ων'],
        dat: ['ἀρχιερεῖ', 'ῖ', 'ἀρχιερεῦσι(ν)', 'σι(ν)'],
        acc: ['ἀρχιερέα', 'α', 'ἀρχιερεῖς', 'εῖς'],
        voc: ['ἀρχιερεῦ', 'ῦ', 'ἀρχιερεῖς', 'εῖς'],
      }),
    },
    {
      lemma: 'ἱερεύς',
      name: '3rd Decl. υ-Stem — ἱερεύς',
      gender: 'masculine',
      forms: forms({
        nom: ['ἱερεύς', 'ς', 'ἱερεῖς', 'εῖς'],
        gen: ['ἱερέως', 'ως', 'ἱερέων', 'ων'],
        dat: ['ἱερεῖ', 'ῖ', 'ἱερεῦσι(ν)', 'σι(ν)'],
        acc: ['ἱερέα', 'α', 'ἱερεῖς', 'εῖς'],
        voc: ['ἱερεῦ', 'ῦ', 'ἱερεῖς', 'εῖς'],
      }),
    },
  ],
  '3-s-stem': [
    {
      lemma: 'ἔθνος',
      name: '3rd Decl. Neuter s-Stem — ἔθνος',
      gender: 'neuter',
      forms: forms({
        nom: ['ἔθνος', 'ος', 'ἔθνη', 'η'],
        gen: ['ἔθνους', 'ους', 'ἐθνῶν', 'ῶν'],
        dat: ['ἔθνει', 'ει', 'ἔθνεσι(ν)', 'εσι(ν)'],
        acc: ['ἔθνος', 'ος', 'ἔθνη', 'η'],
        voc: ['ἔθνος', 'ος', 'ἔθνη', 'η'],
      }),
    },
    {
      lemma: 'ἔτος',
      name: '3rd Decl. Neuter s-Stem — ἔτος',
      gender: 'neuter',
      forms: forms({
        nom: ['ἔτος', 'ος', 'ἔτη', 'η'],
        gen: ['ἔτους', 'ους', 'ἐτῶν', 'ῶν'],
        dat: ['ἔτει', 'ει', 'ἔτεσι(ν)', 'εσι(ν)'],
        acc: ['ἔτος', 'ος', 'ἔτη', 'η'],
        voc: ['ἔτος', 'ος', 'ἔτη', 'η'],
      }),
    },
  ],
};

/** A pattern's own word, as an example: its nominative singular names it. */
function ownExample(p: NounParadigm): NounExample {
  return { lemma: p.forms.nom.sg.full, name: p.name, gender: p.gender, forms: p.forms };
}

/** Every word a pattern can be shown with, its own first. Empty for an unknown id. */
export function nounExamples(patternId: string): NounExample[] {
  const pattern = nounParadigms.find((p) => p.id === patternId);
  if (!pattern) return [];
  return [ownExample(pattern), ...(NOUN_ALTERNATES[patternId] ?? [])];
}

/**
 * The pattern as shown with `lemma`: the same id and declension, with that
 * word's name, gender and forms. An unknown or missing lemma gives the
 * pattern's own word, so a stale stored choice shows the default.
 */
export function nounParadigmWith(pattern: NounParadigm, lemma: string | undefined): NounParadigm {
  const example = (NOUN_ALTERNATES[pattern.id] ?? []).find((e) => e.lemma === lemma);
  if (!example) return pattern;
  return {
    id: pattern.id,
    declension: pattern.declension,
    name: example.name,
    gender: example.gender,
    forms: example.forms,
  };
}
