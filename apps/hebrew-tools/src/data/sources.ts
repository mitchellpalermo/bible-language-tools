import { LICENSES, type Source } from '@tools/shared/sources';
import { TEXTBOOKS } from './textbooks';

const garrett = TEXTBOOKS['garrett-derouchie'];

/** What hebrew.tools owes its sources, shown on /sources. See `@tools/shared/sources`. */
export const sources: Source[] = [
  {
    group: 'text',
    name: 'Westminster Leningrad Codex',
    url: 'https://github.com/openscriptures/morphhb',
    use: 'The Hebrew text in the reader, the daily verse, parsing practice, focus passages and the export.',
    credit:
      'The text of the Westminster Leningrad Codex, as published by the Open Scriptures Hebrew Bible project.',
    license: LICENSES.publicDomain,
  },
  {
    group: 'text',
    name: 'Open Scriptures Hebrew Bible (OSHB)',
    url: 'https://github.com/openscriptures/morphhb',
    use: 'Each word’s lemma and parsing, word frequencies, and the answers in parsing practice. This site reformats it into one file per book.',
    credit:
      'Original work of the Open Scriptures Hebrew Bible available at https://github.com/openscriptures/morphhb',
    license: LICENSES.ccBy4,
  },
  {
    group: 'text',
    name: 'OSHB Hebrew Lexicon',
    url: 'https://github.com/openscriptures/HebrewLexicon',
    use: 'Brown–Driver–Briggs glosses in the word popup and the reader’s gloss line, and the Strong’s numbers that join a word to its entry.',
    credit:
      'Open Scriptures Hebrew Bible Project. The text of Brown, Driver, Briggs and of Strong’s Hebrew dictionary is in the public domain.',
    license: LICENSES.ccBy4,
  },
  {
    group: 'text',
    name: 'STEPBible Data (TBESH)',
    url: 'https://github.com/STEPBible/STEPBible-Data',
    use: 'A second opinion when checking which Brown–Driver–Briggs sense a word’s gloss is drawn from. It is not shown on the site.',
    credit: 'STEP Bible, https://www.STEPBible.org',
    license: LICENSES.ccBy4,
  },
  {
    group: 'textbooks',
    name: garrett.title,
    url: 'https://www.bhpublishinggroup.com/',
    use: 'Which chapter each word belongs to in the textbook decks, and the wording of the vocabulary glosses.',
    credit: `${garrett.authors}. Not affiliated with this site.`,
    license: null,
  },
  {
    group: 'lessons',
    name: 'Daily Dose of Hebrew',
    url: 'https://dailydoseofscripture.com',
    use: 'Which verse is the daily verse, and the link to its video lesson.',
    credit: 'Daily Dose of Scripture. Not affiliated with this site.',
    license: null,
  },
  {
    group: 'fonts',
    name: 'Noto Sans Hebrew',
    url: 'https://fonts.google.com/noto/specimen/Noto+Sans+Hebrew',
    use: 'Hebrew text on the site and in the export.',
    credit: 'Copyright the Noto Project Authors.',
    license: LICENSES.ofl,
  },
  {
    group: 'fonts',
    name: 'Noto Sans',
    url: 'https://fonts.google.com/noto/specimen/Noto+Sans',
    use: 'English text in the export.',
    credit: 'Copyright the Noto Project Authors.',
    license: LICENSES.ofl,
  },
  {
    group: 'fonts',
    name: 'Plus Jakarta Sans',
    url: 'https://fonts.google.com/specimen/Plus+Jakarta+Sans',
    use: 'English text on the site.',
    credit: 'Copyright the Plus Jakarta Sans Project Authors.',
    license: LICENSES.ofl,
  },
];
