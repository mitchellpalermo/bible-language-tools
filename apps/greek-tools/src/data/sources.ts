import { LICENSES, type Source } from '@tools/shared/sources';
import { TEXTBOOKS } from './textbooks';

const beginning = TEXTBOOKS['beginning-with-nt-greek'];

/** What greek.tools owes its sources, shown on /sources. See `@tools/shared/sources`. */
export const sources: Source[] = [
  {
    group: 'text',
    name: 'SBL Greek New Testament (SBLGNT)',
    url: 'https://github.com/LogosBible/SBLGNT',
    use: 'The Greek text in the reader, the daily verse, parsing practice, focus passages and the export.',
    credit: 'Copyright 2010 by the Society of Biblical Literature and Logos Bible Software.',
    license: LICENSES.ccBy4,
  },
  {
    group: 'text',
    name: 'MorphGNT: SBLGNT Edition',
    url: 'https://github.com/morphgnt/sblgnt',
    use: 'Each word’s parsing and lemma. This site reformats it into one file per book (/data/morphgnt/), which is shared under the same license.',
    credit:
      'Tauber, J. K., ed. (2017) MorphGNT: SBLGNT Edition. Version 6.12 [Data set]. https://github.com/morphgnt/sblgnt DOI: 10.5281/zenodo.376200',
    license: LICENSES.ccBySa3,
  },
  {
    group: 'text',
    name: 'Dodson Greek–English Lexicon',
    url: 'https://github.com/biblicalhumanities/Dodson-Greek-Lexicon',
    use: 'Vocabulary glosses.',
    credit:
      'Jeff Dodson’s lexicon of the Greek New Testament, as published by the Biblical Humanities project.',
    license: LICENSES.publicDomain,
  },
  {
    group: 'textbooks',
    name: beginning.title,
    url: 'https://www.bhpublishinggroup.com/',
    use: 'Which chapter each word belongs to in the textbook decks, and the glosses of three headwords MorphGNT files under other lemmas (ἱερόν, δεῖ, ἐὰν μή).',
    credit: `${beginning.authors}. Not affiliated with this site.`,
    license: null,
  },
  {
    group: 'lessons',
    name: 'Daily Dose of Greek',
    url: 'https://dailydoseofscripture.com',
    use: 'Which verse is the daily verse, and the link to its video lesson.',
    credit: 'Daily Dose of Scripture. Not affiliated with this site.',
    license: null,
  },
  {
    group: 'fonts',
    name: 'Noto Sans',
    url: 'https://fonts.google.com/noto/specimen/Noto+Sans',
    use: 'Greek text on the site and in the export.',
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
