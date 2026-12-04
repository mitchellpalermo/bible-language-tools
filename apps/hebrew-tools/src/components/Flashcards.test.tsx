import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { closeStudyOptions, openStudyOptions } from '@tools/shared/test/study-options';
import posthog from 'posthog-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSRSStore, loadStats, newCard, normalizeKey, saveSRSStore } from '../data/srs';
import { chapterStats, TEXTBOOKS, wordsInChapters } from '../data/textbooks';
import { cardKey, type HebrewVocabWord, vocabulary } from '../data/vocabulary';
import { customDeckStore, deckKey } from '../lib/custom-decks';
import { saveSelection } from '../lib/deck-selection';
import Flashcards, { FREQ_FILTERS, GENDER_LABELS, matchFreq } from './Flashcards';

// ─── Mocks ────────────────────────────────────────────────────────────────────

// The book list and books are fetched only for a deck built from the text or
// the builder's "From a book"; those are covered in Flashcards.source.test.tsx.
vi.mock('../data/morphhb', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../data/morphhb')>()),
  fetchBooks: vi.fn(async () => []),
  fetchBook: vi.fn(async () => ({})),
  fetchLemmas: vi.fn(async () => ({})),
}));

vi.mock('posthog-js', () => ({
  default: { capture: vi.fn(), init: vi.fn(), identify: vi.fn(), captureException: vi.fn() },
}));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

function renderFlashcards() {
  return render(<Flashcards />);
}

function getCard() {
  // "tap to reveal" is a single, unique span shown only while unflipped —
  // unlike the OR'd regex used elsewhere, it can't match two elements at once.
  return screen.getByText('tap to reveal').closest('.cursor-pointer') as HTMLElement;
}

function getStudyAllButton() {
  return screen.getByRole('button', { name: 'Study All' });
}

/**
 * Put one card at the front of the SRS queue, so a test can assert about a
 * *chosen* card rather than a dealt one.
 *
 * `buildQueue` puts due cards ahead of new ones, and a store holding exactly one
 * card leaves exactly one due — so the shuffle inside each group has nothing to
 * reorder.
 */
function seedDueCard(word: HebrewVocabWord) {
  const key = normalizeKey(cardKey(word));
  saveSRSStore({ [key]: newCard(key) });
}

// ─── matchFreq ────────────────────────────────────────────────────────────────

describe('matchFreq', () => {
  it('"all" matches every frequency', () => {
    expect(matchFreq(1, 'all')).toBe(true);
    expect(matchFreq(1_000_000, 'all')).toBe(true);
  });

  it('"2000+" matches only frequencies >= 2000', () => {
    expect(matchFreq(2000, '2000+')).toBe(true);
    expect(matchFreq(1999, '2000+')).toBe(false);
  });

  it('"500-1999" matches the band inclusively at the low end', () => {
    expect(matchFreq(500, '500-1999')).toBe(true);
    expect(matchFreq(1999, '500-1999')).toBe(true);
    expect(matchFreq(2000, '500-1999')).toBe(false);
    expect(matchFreq(499, '500-1999')).toBe(false);
  });

  it('"100-499" matches the band inclusively at the low end', () => {
    expect(matchFreq(100, '100-499')).toBe(true);
    expect(matchFreq(499, '100-499')).toBe(true);
    expect(matchFreq(500, '100-499')).toBe(false);
  });

  it('"<100" matches only frequencies below 100', () => {
    expect(matchFreq(99, '<100')).toBe(true);
    expect(matchFreq(100, '<100')).toBe(false);
  });
});

describe('FREQ_FILTERS', () => {
  it('exports the five expected bands in order', () => {
    expect(FREQ_FILTERS.map((f) => f.filter)).toEqual([
      'all',
      '2000+',
      '500-1999',
      '100-499',
      '<100',
    ]);
  });
});

// ─── Rendering ────────────────────────────────────────────────────────────────

describe('Flashcards', () => {
  it('renders a Hebrew word on the front of the card', () => {
    renderFlashcards();
    const hebrewTerms = new Set(vocabulary.map((w) => w.hebrew));
    const shown = screen.getAllByText(
      (_, el) => el?.tagName === 'P' && hebrewTerms.has(el.textContent ?? ''),
    );
    expect(shown.length).toBeGreaterThan(0);
  });

  it('does not reveal the gloss before the card is flipped', () => {
    renderFlashcards();
    expect(screen.queryByText(/root/i)).not.toBeInTheDocument();
  });

  it('reveals the gloss and transliteration after clicking the card', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getCard());
    // The grade buttons only appear once flipped
    expect(screen.getByRole('button', { name: /^good/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^again/i })).toBeInTheDocument();
  });

  it('renders the transliteration without the uppercase transform', async () => {
    // This used to click the "2000+" band, on the reasoning that only curated
    // words carried a frequency and only curated words carry a transliteration —
    // so any band but "all" had to deal a card with one. Re-sourcing the textbook
    // vocabulary from OSHB (#109) put real counts on 382 textbook entries, none
    // of which have a transliteration, so the band stopped implying anything and
    // the test failed on whichever shuffle dealt one of them first. Seed the card
    // instead of hoping for it.
    const word = vocabulary.find((w) => w.transliteration !== undefined);
    expect(word, 'no vocabulary entry carries a transliteration').toBeDefined();
    seedDueCard(word as HebrewVocabWord);

    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getCard());

    // CSS text-transform leaves textContent untouched, so the class list is the
    // only observable signal that SBL romanization is being visually uppercased.
    // Asserting on it is deliberate here — the defect is purely presentational.
    const shown = screen.getByText(word?.transliteration as string);
    expect(shown.className).not.toMatch(/\buppercase\b/);
    expect(shown.className).toMatch(/\bitalic\b/);
  });

  it('flips via the space key', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.keyboard(' ');
    expect(screen.getByRole('button', { name: /^good/i })).toBeInTheDocument();
  });

  it('advances to the next card after answering Got it', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    const cardIndicatorBefore = screen.getByTestId('card-progress').textContent;
    await user.click(getCard());
    await user.click(screen.getByRole('button', { name: /^got it/i }));
    const cardIndicatorAfter = screen.getByTestId('card-progress').textContent;
    expect(cardIndicatorAfter).not.toBe(cardIndicatorBefore);
  });

  it('advances to the next card via the right arrow key once flipped', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    const before = screen.getByTestId('card-progress').textContent;
    await user.click(getCard());
    await user.keyboard('{ArrowRight}');
    const after = screen.getByTestId('card-progress').textContent;
    expect(after).not.toBe(before);
  });

  it('records a review in the SRS store after grading Good', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getCard());
    await user.click(screen.getByRole('button', { name: /^good/i }));
    const store = loadSRSStore();
    expect(Object.keys(store).length).toBe(1);
  });

  it("counts a new card's first review as study, not toward accuracy (#246)", async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getCard());
    await user.click(screen.getByRole('button', { name: /^again/i }));
    const stats = loadStats();
    expect(stats.cardsStudiedToday).toBe(1);
    expect(stats.totalReviewed).toBe(0);
    expect(stats.totalCorrect).toBe(0);
  });

  it('shows the session complete screen after the last card in "Study All" mode', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    // Narrowed to a band: walking the whole vocabulary is hundreds of clicks and
    // exercises nothing the band does not.
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^2000\+/ }));
    const deckSize = vocabulary.filter((w) => matchFreq(w.frequency, '2000+')).length;
    for (let i = 0; i < deckSize; i++) {
      await user.click(screen.getByText('tap to reveal'));
      await user.click(screen.getByRole('button', { name: /^got it/i }));
    }
    expect(screen.getByText('Session Complete')).toBeInTheDocument();
  });

  it('filters the deck by frequency band', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    const lowBand = FREQ_FILTERS.find((f) => f.filter === '100-499')!;
    const expectedCount = vocabulary.filter((w) => matchFreq(w.frequency, '100-499')).length;
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: new RegExp(`^${lowBand.label}`) }));
    expect(screen.getByTestId('card-progress').textContent).toBe(`1/${expectedCount}`);
  });

  // The empty-filter state is covered in Flashcards.empty-state.test.tsx, which
  // stubs the vocabulary module — asserting it here would mean betting that some
  // frequency band stays permanently empty as words are added.

  // The reset moved to the account page (ResetProgress.test.tsx covers it).
  // What is left here is the way to it — and that no one-tap reset remains.
  it('links to the account page reset instead of offering one here', () => {
    renderFlashcards();

    expect(screen.getByRole('link', { name: 'Manage SRS progress' })).toHaveAttribute(
      'href',
      '/account#reset-progress',
    );
    expect(screen.queryByRole('button', { name: /reset/i })).not.toBeInTheDocument();
  });

  it('shows "study ahead anyway" when SRS mode has nothing due', () => {
    renderFlashcards();
    // Fresh store: every card counts as "new", not "due", so SRS mode still has cards.
    // Simulate a fully-reviewed, not-yet-due store by pre-seeding localStorage.
    const store: Record<string, unknown> = {};
    for (const w of vocabulary) {
      store[cardKey(w)] = {
        key: cardKey(w),
        interval: 30,
        repetition: 3,
        easeFactor: 2.5,
        dueDate: '2999-01-01',
        lastReviewed: '2020-01-01',
      };
    }
    localStorage.setItem('hebrew-tools-srs-v1', JSON.stringify(store));

    renderFlashcards();
    expect(screen.getByText(/all caught up/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /study ahead anyway/i })).toBeInTheDocument();
  });

  it('switches to "Study All" from the empty SRS state', async () => {
    const user = userEvent.setup();
    const store: Record<string, unknown> = {};
    for (const w of vocabulary) {
      store[cardKey(w)] = {
        key: cardKey(w),
        interval: 30,
        repetition: 3,
        easeFactor: 2.5,
        dueDate: '2999-01-01',
        lastReviewed: '2020-01-01',
      };
    }
    localStorage.setItem('hebrew-tools-srs-v1', JSON.stringify(store));

    renderFlashcards();
    await user.click(screen.getByRole('button', { name: /study ahead anyway/i }));
    expect(screen.getByText('tap to reveal')).toBeInTheDocument();
  });

  it('renders the accuracy stat once a counted review has been recorded', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    expect(screen.queryByText(/Accuracy:/)).not.toBeInTheDocument();
    // A new card's first SRS review is left out of accuracy (#246)...
    await user.click(getCard());
    await user.click(screen.getByRole('button', { name: /^good/i }));
    expect(screen.queryByText(/Accuracy:/)).not.toBeInTheDocument();
    // ...but a drill answer counts.
    await user.click(getStudyAllButton());
    await user.click(getCard());
    await user.click(screen.getByRole('button', { name: /^got it/i }));
    expect(screen.getByText(/Accuracy:/)).toBeInTheDocument();
  });

  it('restarts the session when "Restart session" is clicked', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    await user.click(getCard());
    await user.click(screen.getByRole('button', { name: /^got it/i }));
    await user.click(screen.getByRole('button', { name: /restart session/i }));
    expect(screen.getByTestId('card-progress').textContent).toMatch(/^1\//);
  });
});

// ─── Textbook chapter decks ───────────────────────────────────────────────────

describe('Flashcards chapter decks', () => {
  const book = TEXTBOOKS['garrett-derouchie'];
  const stats = chapterStats('garrett-derouchie');

  function selectTextbook(user: ReturnType<typeof userEvent.setup>) {
    return user.click(screen.getByRole('button', { name: book.shortTitle }));
  }

  function openPicker(user: ReturnType<typeof userEvent.setup>) {
    return user.click(
      screen
        .getAllByRole('button', { expanded: false })
        .find((b) => b.hasAttribute('aria-controls')) as HTMLElement,
    );
  }

  function chapterButton(chapter: number) {
    return screen.getByRole('button', { name: new RegExp(`^${book.unitLabel} ${chapter} —`) });
  }

  it('defaults to the whole vocabulary', () => {
    renderFlashcards();
    expect(screen.getByRole('button', { name: /^All vocabulary/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('offers one chip per textbook rather than one per chapter', () => {
    renderFlashcards();
    expect(screen.getByRole('button', { name: book.shortTitle })).toBeInTheDocument();
    // The old flat chip row put every chapter in the deck bar; the picker
    // replaces it, so no bare chapter chip should be reachable while collapsed.
    expect(screen.queryByRole('button', { name: `${book.unitLabel} 2` })).not.toBeInTheDocument();
  });

  it('scopes the session to the textbook, core vocabulary by default', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    await selectTextbook(user);

    const expected = wordsInChapters('garrett-derouchie', [], ['core']).length;
    expect(screen.getByTestId('card-progress').textContent).toBe(`1/${expected}`);
  });

  it('narrows to a single chapter through the picker', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    await selectTextbook(user);
    await openPicker(user);
    await user.click(chapterButton(2));

    const expected = wordsInChapters('garrett-derouchie', [2], ['core']).length;
    expect(screen.getByTestId('card-progress').textContent).toBe(`1/${expected}`);
  });

  it('only draws cards from the selected chapter', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    await selectTextbook(user);
    await openPicker(user);
    await user.click(chapterButton(2));

    const words = wordsInChapters('garrett-derouchie', [2], ['core']);
    const inDeck = new Set(words.map((w) => w.hebrew));
    for (let i = 0; i < words.length; i++) {
      const front = screen.getByText((_, el) => el?.getAttribute('dir') === 'rtl');
      expect(inDeck.has(front.textContent ?? '')).toBe(true);
      await user.click(screen.getByText('tap to reveal'));
      await user.click(screen.getByRole('button', { name: /^got it/i }));
    }
    expect(screen.getByText('Session Complete')).toBeInTheDocument();
  });

  it('"Through Ch. N" selects every chapter up to the furthest one picked', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    await selectTextbook(user);
    await openPicker(user);
    await user.click(chapterButton(4));
    await user.click(screen.getByRole('button', { name: `Through ${book.unitLabel} 4` }));

    const expected = wordsInChapters('garrett-derouchie', [1, 2, 3, 4], ['core']).length;
    expect(screen.getByTestId('card-progress').textContent).toBe(`1/${expected}`);
  });

  it('"All chapters" clears the narrowing without emptying the deck', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    await selectTextbook(user);
    await openPicker(user);
    await user.click(chapterButton(2));
    await user.click(screen.getByRole('button', { name: 'All chapters' }));

    const expected = wordsInChapters('garrett-derouchie', [], ['core']).length;
    expect(screen.getByTestId('card-progress').textContent).toBe(`1/${expected}`);
  });

  it('adds a category to the study set when its chip is switched on', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    await selectTextbook(user);
    await user.click(screen.getByRole('button', { name: /^Proper names/ }));

    const expected = wordsInChapters('garrett-derouchie', [], ['core', 'proper']).length;
    expect(screen.getByTestId('card-progress').textContent).toBe(`1/${expected}`);
  });

  it('refuses to switch off the last remaining category', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    await selectTextbook(user);

    const before = screen.getByTestId('card-progress').textContent;
    await user.click(screen.getByRole('button', { name: /^Core/ }));
    expect(screen.getByTestId('card-progress').textContent).toBe(before);
    expect(screen.getByRole('button', { name: /^Core/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('replaces the frequency bands with the chapter summary', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    openStudyOptions();
    expect(screen.getByRole('button', { name: /^2000\+/ })).toBeInTheDocument();
    await selectTextbook(user);
    openStudyOptions();
    expect(screen.queryByRole('button', { name: /^2000\+/ })).not.toBeInTheDocument();
    expect(screen.getAllByText(/All chapters/).length).toBeGreaterThan(0);
  });

  it('returns to the whole vocabulary via the "All vocabulary" chip', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    await selectTextbook(user);
    await user.click(screen.getByRole('button', { name: /^All vocabulary/ }));
    expect(screen.getByTestId('card-progress').textContent).toBe(`1/${vocabulary.length}`);
  });

  it('restores the previous selection on a later visit', async () => {
    const user = userEvent.setup();
    const { unmount } = renderFlashcards();
    await user.click(getStudyAllButton());
    await selectTextbook(user);
    await openPicker(user);
    await user.click(chapterButton(3));
    unmount();

    renderFlashcards();
    await user.click(getStudyAllButton());
    const expected = wordsInChapters('garrett-derouchie', [3], ['core']).length;
    expect(screen.getByTestId('card-progress').textContent).toBe(`1/${expected}`);
  });

  it('labels every chapter cell with its word count', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await selectTextbook(user);
    await openPicker(user);
    for (const { chapter, total } of stats) {
      expect(
        screen.getByRole('button', { name: `${book.unitLabel} ${chapter} — ${total} words` }),
      ).toBeInTheDocument();
    }
  });

  // The deck is shuffled, so which card comes up first is not knowable from the
  // test. Asserting "gender is on screen" therefore only held when the shuffle
  // happened to deal a noun — chapter 2's core list is 9 nouns and 3 particles,
  // which made this fail one run in four. The invariant that does hold for every
  // card is that the line appears exactly when the word has a gender, so the
  // expectation is read off whichever card was dealt.
  it('shows gender on the back of a card exactly when the word has one', async () => {
    const deck = wordsInChapters('garrett-derouchie', [2], ['core']);
    // guards against the test passing vacuously if the chapter's data changes
    expect(deck.some((w) => w.gender)).toBe(true);
    expect(deck.some((w) => !w.gender)).toBe(true);

    const user = userEvent.setup();
    renderFlashcards();
    await selectTextbook(user);
    await openPicker(user);
    await user.click(chapterButton(2));

    const card = getCard();
    const hebrew = card.querySelector('p[dir="rtl"]')?.textContent;
    const matches = deck.filter((w) => w.hebrew === hebrew);
    // a homograph would make the lookup ambiguous rather than merely wrong
    expect(matches).toHaveLength(1);
    const { gender } = matches[0];

    await user.click(card);

    if (gender) {
      expect(screen.getByText(GENDER_LABELS[gender], { exact: false })).toBeInTheDocument();
    } else {
      expect(screen.queryByText(/masculine|feminine/)).not.toBeInTheDocument();
    }
  });
});

// ─── Part of speech on the card front ─────────────────────────────────────────

describe('part of speech', () => {
  /**
   * A card whose part of speech is worth asserting on. `particle` is chosen
   * because nothing else on the page says it — the deck, category and frequency
   * chips share no vocabulary with the part-of-speech labels, so a match is the
   * card and not the chrome.
   */
  function seedParticle(): HebrewVocabWord {
    const word = vocabulary.find((w) => w.partOfSpeech === 'particle');
    expect(word, 'no vocabulary entry is a particle').toBeDefined();
    seedDueCard(word as HebrewVocabWord);
    return word as HebrewVocabWord;
  }

  function toggle() {
    openStudyOptions();
    return screen.getByRole('switch', { name: 'Part of speech' });
  }

  /** Flip the switch and fold the panel away, so its chips do not read as the card. */
  async function flipSwitch(user: ReturnType<typeof userEvent.setup>) {
    await user.click(toggle());
    closeStudyOptions();
  }

  it('is hidden on the front by default', () => {
    const word = seedParticle();
    renderFlashcards();
    expect(screen.queryByText(word.partOfSpeech)).not.toBeInTheDocument();
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
  });

  it('is still revealed with the answer while hidden from the front', async () => {
    const word = seedParticle();
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getCard());
    // Hiding it withholds a hint, not the information.
    expect(screen.getByText(word.partOfSpeech)).toBeInTheDocument();
  });

  it('appears on the front once the toggle is switched on', async () => {
    const word = seedParticle();
    const user = userEvent.setup();
    renderFlashcards();
    await flipSwitch(user);
    expect(screen.getByText(word.partOfSpeech)).toBeInTheDocument();
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    // Still on the front — the card was never flipped.
    expect(screen.getByText('tap to reveal')).toBeInTheDocument();
  });

  it('hides it again on a second press', async () => {
    const word = seedParticle();
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(toggle());
    await flipSwitch(user);
    expect(screen.queryByText(word.partOfSpeech)).not.toBeInTheDocument();
  });

  it('remembers the choice across a remount', async () => {
    const word = seedParticle();
    const user = userEvent.setup();
    const { unmount } = renderFlashcards();
    await user.click(toggle());
    unmount();

    renderFlashcards();
    expect(screen.getByText(word.partOfSpeech)).toBeInTheDocument();
  });

  it('does not restart the session when toggled', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getStudyAllButton());
    const before = getCard().querySelector('p[dir="rtl"]')?.textContent;
    await user.click(toggle());
    // A display preference must not reshuffle the queue out from under a card
    // the student is part-way through recalling.
    expect(getCard().querySelector('p[dir="rtl"]')?.textContent).toBe(before);
  });
});

// ─── Verb parse on the card back ──────────────────────────────────────────────

describe('verb parse', () => {
  function seed(hebrew: string) {
    const word = vocabulary.find((w) => w.hebrew === hebrew) as HebrewVocabWord;
    seedDueCard(word);
    return word;
  }

  it('is withheld from the front — naming the conjugation is part of the answer', () => {
    seed('כָּתַב');
    renderFlashcards();
    expect(screen.queryByTestId('verb-parse')).not.toBeInTheDocument();
  });

  it('labels a citation form as a qatal once the card is flipped', async () => {
    seed('כָּתַב');
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getCard());
    expect(screen.getByTestId('verb-parse')).toHaveTextContent('Qal qatal');
  });

  it.each([
    ['יִבְחַר', 'Qal yiqtol'],
    ['וַיֹּאמֶר', 'Qal wayyiqtol'],
    ['הִמְלִיךְ', 'Hiphil qatal'],
  ])('labels the inflected form %s as %s', async (hebrew, label) => {
    seed(hebrew);
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getCard());
    expect(screen.getByTestId('verb-parse')).toHaveTextContent(label);
  });

  it('prints nothing on a card that is not a verb', async () => {
    const word = vocabulary.find((w) => w.partOfSpeech === 'noun') as HebrewVocabWord;
    seedDueCard(word);
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getCard());
    expect(screen.queryByTestId('verb-parse')).not.toBeInTheDocument();
  });
});

// ─── Endless mode (#164) ──────────────────────────────────────────────────────

describe('endless mode', () => {
  // The session rules themselves — the reshuffle, the round boundary, the store
  // left untouched — are tested once, in @tools/shared's
  // use-flashcard-session.test.ts. These check this app's wiring of them.

  /** Narrow to a small band: a whole-vocabulary round is hundreds of clicks. */
  async function startEndless(user: ReturnType<typeof userEvent.setup>) {
    renderFlashcards();
    await user.click(screen.getByRole('button', { name: 'Endless' }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^2000\+/ }));
    return vocabulary.filter((w) => matchFreq(w.frequency, '2000+')).length;
  }

  async function gotIt(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByText('tap to reveal'));
    await user.click(screen.getByRole('button', { name: /^got it/i }));
  }

  it('counts reviews across rounds instead of showing "Card x/y"', async () => {
    const user = userEvent.setup();
    const deckSize = await startEndless(user);
    expect(screen.queryByTestId('card-progress')).not.toBeInTheDocument();
    expect(screen.getByTestId('session-reviewed').textContent).toBe('0');

    for (let i = 0; i < deckSize + 2; i++) await gotIt(user);

    expect(screen.getByTestId('session-reviewed').textContent).toBe(String(deckSize + 2));
    expect(loadStats().totalReviewed).toBe(deckSize + 2);
  });

  it('starts over from the top on "Restart session"', async () => {
    const user = userEvent.setup();
    await startEndless(user);
    await gotIt(user);
    await gotIt(user);
    await user.click(screen.getByRole('button', { name: 'Restart session' }));
    expect(screen.getByTestId('session-reviewed').textContent).toBe('0');
    expect(screen.getByRole('button', { name: 'Endless' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('records the study mode on the session-started event', async () => {
    const user = userEvent.setup();
    await startEndless(user);
    expect(posthog.capture).toHaveBeenLastCalledWith(
      'hebrew_flashcard_session_started',
      expect.objectContaining({ study_mode: 'endless' }),
    );
  });
});

// ─── Drill answers: Missed / Got it ───────────────────────────────────────────

describe('drill answers', () => {
  // The re-queue gap, first-attempt scoring and the never-write rule are
  // tested in @tools/shared's use-flashcard-session.test.ts. These check what
  // this app draws from them.

  const BAND = vocabulary.filter((w) => matchFreq(w.frequency, '2000+'));

  function frontWord() {
    return document.querySelector('p[dir="rtl"].text-5xl')?.textContent ?? '';
  }

  async function startStudyAll(user: ReturnType<typeof userEvent.setup>) {
    renderFlashcards();
    await user.click(getStudyAllButton());
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^2000\+/ }));
    closeStudyOptions();
  }

  async function answer(user: ReturnType<typeof userEvent.setup>, which: 'missed' | 'got it') {
    await user.click(screen.getByText('tap to reveal'));
    await user.click(screen.getByRole('button', { name: new RegExp(`^${which}`, 'i') }));
  }

  it('replaces the SRS grades with Missed and Got it, with no interval previews', async () => {
    const user = userEvent.setup();
    await startStudyAll(user);
    await user.click(getCard());
    expect(screen.getByRole('button', { name: /^missed/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^got it/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^good/i })).not.toBeInTheDocument();
    for (const name of [/^missed/i, /^got it/i]) {
      expect(screen.getByRole('button', { name }).textContent).not.toMatch(/\d+(\.\d)?(d|wk|mo|y)/);
    }
  });

  it('keeps the four SRS grades in SRS Review', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(getCard());
    expect(screen.getByRole('button', { name: /^good/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^got it/i })).not.toBeInTheDocument();
  });

  it('scores only the first attempt at each card', async () => {
    const user = userEvent.setup();
    await startStudyAll(user);
    await answer(user, 'missed');
    for (let i = 0; i < BAND.length; i++) await answer(user, 'got it');
    expect(screen.getByText(`${BAND.length - 1} got it · 1 still learning`)).toBeInTheDocument();
    expect(loadStats().totalReviewed).toBe(BAND.length);
    expect(loadStats().totalCorrect).toBe(BAND.length - 1);
  });

  it('answers from the keyboard: 1 is Missed, 2 is Got it', async () => {
    const user = userEvent.setup();
    await startStudyAll(user);
    await user.keyboard(' ');
    await user.keyboard('1');
    expect(screen.getByTestId('card-progress').textContent).toBe(`2/${BAND.length + 1}`);
    await user.keyboard(' ');
    await user.keyboard('2');
    expect(screen.getByTestId('card-progress').textContent).toBe(`3/${BAND.length + 1}`);
  });

  describe('adding missed words to SRS Review', () => {
    it('offers the missed words at the end of a pass, and adds them as due today', async () => {
      const user = userEvent.setup();
      await startStudyAll(user);
      const missed = frontWord();
      await answer(user, 'missed');
      for (let i = 0; i < BAND.length; i++) await answer(user, 'got it');

      await user.click(screen.getByRole('button', { name: 'Add 1 to SRS Review' }));

      const word = BAND.find((w) => w.hebrew === missed) as HebrewVocabWord;
      const key = normalizeKey(cardKey(word));
      expect(loadSRSStore()).toEqual({ [key]: newCard(key) });
      expect(screen.getByRole('status')).toHaveTextContent('Added 1 word to SRS Review');
      expect(screen.queryByRole('button', { name: /to srs review/i })).not.toBeInTheDocument();
    });

    it('offers nothing when no card was missed', async () => {
      const user = userEvent.setup();
      await startStudyAll(user);
      for (let i = 0; i < BAND.length; i++) await answer(user, 'got it');
      expect(screen.getByText('Session Complete')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /to srs review/i })).not.toBeInTheDocument();
    });

    it('is reached from Endless through "Finish session"', async () => {
      const user = userEvent.setup();
      renderFlashcards();
      await user.click(screen.getByRole('button', { name: 'Endless' }));
      await answer(user, 'missed');
      await user.click(screen.getByRole('button', { name: 'Finish session' }));
      expect(screen.getByText('Session Complete')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Add 1 to SRS Review' })).toBeInTheDocument();
    });
  });
});

// ─── Custom decks ─────────────────────────────────────────────────────────────

describe('Flashcards custom decks', () => {
  const words = vocabulary.slice(0, 5);
  const keys = words.map(deckKey);

  function studyAll(user: ReturnType<typeof userEvent.setup>) {
    return user.click(getStudyAllButton());
  }

  it('offers to create a deck when there are none', () => {
    renderFlashcards();
    expect(screen.getByRole('button', { name: '+ Create deck' })).toBeTruthy();
  });

  it('builds a deck, picks it, and deals exactly its words', async () => {
    const user = userEvent.setup();
    renderFlashcards();
    await user.click(screen.getByRole('button', { name: '+ Create deck' }));
    await user.click(screen.getByRole('button', { name: 'New deck' }));
    await user.type(screen.getByLabelText('Deck name'), 'My five');
    await user.type(screen.getByLabelText('Find words'), words[0].gloss);
    await user.click(screen.getByRole('button', { name: /^Add all \d+ match/ }));
    expect(screen.getByRole('status').textContent).toMatch(/selected/);
    await user.click(screen.getByRole('button', { name: 'Create deck' }));

    expect(customDeckStore.load()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Study My five' }));
    await studyAll(user);
    expect(screen.getByRole('button', { name: /My five/, pressed: true })).toBeTruthy();
    expect(screen.getByTestId('card-progress').textContent).toMatch(/^1\/\d+$/);
  });

  it('deals the words of a stored selection, and not the rest of the vocabulary', async () => {
    const user = userEvent.setup();
    const deck = customDeckStore.create('Five', keys);
    saveSelection({ deck: 'custom', customDeckId: deck.id, chapters: [], categories: ['core'] });
    renderFlashcards();
    await studyAll(user);
    const total = Number(screen.getByTestId('card-progress').textContent?.split('/')[1]);
    expect(total).toBe(wordsInDeckCount(keys));
    expect(screen.getByText(/\d+ words · Five/)).toBeTruthy();
    // The frequency bands do not apply to a custom deck.
    openStudyOptions();
    expect(screen.queryByRole('button', { name: /^2000\+/ })).toBeNull();
  });

  function wordsInDeckCount(deckKeys: string[]) {
    const set = new Set(deckKeys);
    return vocabulary.filter((w) => set.has(deckKey(w))).length;
  }

  it('falls back to the whole vocabulary when the picked deck is gone', () => {
    saveSelection({
      deck: 'custom',
      customDeckId: 'deleted-elsewhere',
      chapters: [],
      categories: ['core'],
    });
    renderFlashcards();
    // `normalizeSelection` accepts the id; the deck simply is not there.
    expect(screen.getByRole('button', { name: /All vocabulary/, pressed: true })).toBeTruthy();
  });

  it('keeps the session when a deck is renamed, and deals a new one when its words change', async () => {
    const user = userEvent.setup();
    const deck = customDeckStore.create('Five', keys);
    saveSelection({ deck: 'custom', customDeckId: deck.id, chapters: [], categories: ['core'] });
    renderFlashcards();
    await studyAll(user);
    await user.click(getCard());
    await user.click(screen.getByRole('button', { name: /^got it/i }));
    expect(screen.getByTestId('card-progress').textContent).toMatch(/^2\//);

    // Rename: same words, so the session carries on.
    await user.click(screen.getByRole('button', { name: 'Manage decks' }));
    await user.click(screen.getByRole('button', { name: 'Edit Five' }));
    await user.clear(screen.getByLabelText('Deck name'));
    await user.type(screen.getByLabelText('Deck name'), 'Renamed');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByRole('button', { name: /^Renamed \(/ })).toBeTruthy();
    expect(screen.getByTestId('card-progress').textContent).toMatch(/^2\//);

    // Change a word: a new session.
    await user.click(screen.getByRole('button', { name: 'Edit Renamed' }));
    await user.click(
      screen.getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked)[0],
    );
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByTestId('card-progress').textContent).toMatch(/^1\//);
  });

  it('deleting the picked deck returns to the whole vocabulary', async () => {
    const user = userEvent.setup();
    const deck = customDeckStore.create('Five', keys);
    saveSelection({ deck: 'custom', customDeckId: deck.id, chapters: [], categories: ['core'] });
    renderFlashcards();
    await studyAll(user);
    window.confirm = vi.fn(() => true);
    await user.click(screen.getByRole('button', { name: 'Manage decks' }));
    await user.click(screen.getByRole('button', { name: 'Delete Five' }));
    expect(screen.getByRole('button', { name: /All vocabulary/, pressed: true })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Five/ })).toBeNull();
    // Tombstoned, not erased, so the deletion syncs.
    expect(customDeckStore.loadAll()).toHaveLength(1);
  });

  it('a custom deck with no words in the vocabulary can be cleared', async () => {
    const user = userEvent.setup();
    const deck = customDeckStore.create('Ghost', ['no-such-word']);
    saveSelection({ deck: 'custom', customDeckId: deck.id, chapters: [], categories: ['core'] });
    renderFlashcards();
    await user.click(screen.getByRole('button', { name: 'Study ahead anyway' }));
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByTestId('card-progress')).toBeTruthy();
  });

  it('studying a word through a deck moves the same card as everywhere else', async () => {
    const user = userEvent.setup();
    const deck = customDeckStore.create('One', [keys[0]]);
    saveSelection({ deck: 'custom', customDeckId: deck.id, chapters: [], categories: ['core'] });
    renderFlashcards();
    await user.click(getCard());
    await user.click(screen.getByRole('button', { name: /^good/i }));
    expect(Object.keys(loadSRSStore())).toEqual([keys[0]]);
  });

  it('can pick the whole vocabulary or a textbook after a custom deck', async () => {
    const user = userEvent.setup();
    const deck = customDeckStore.create('Five', keys);
    saveSelection({ deck: 'custom', customDeckId: deck.id, chapters: [], categories: ['core'] });
    renderFlashcards();
    await studyAll(user);
    await user.click(
      screen.getByRole('button', { name: TEXTBOOKS['garrett-derouchie'].shortTitle }),
    );
    expect(JSON.parse(localStorage.getItem('hebrew-tools-deck-v1') ?? '{}')).toMatchObject({
      deck: 'garrett-derouchie',
      customDeckId: null,
    });
    await user.click(screen.getByRole('button', { name: /All vocabulary/ }));
    expect(JSON.parse(localStorage.getItem('hebrew-tools-deck-v1') ?? '{}').deck).toBe('all');
  });
});
