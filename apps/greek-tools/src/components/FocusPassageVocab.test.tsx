/**
 * A focus passage's Vocab tab (#292): the passage's words, studied on the same
 * session, card and controls as /flashcards. The session rules themselves are
 * tested once, in the shared `use-flashcard-session.test.ts`; this checks the
 * passage's wiring and what it draws.
 */

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { closeStudyOptions, openStudyOptions } from '@tools/shared/test/study-options';
import posthog from 'posthog-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FocusPassage } from '../data/focusPassages';
import { fetchBook, type MorphBook, type MorphWord } from '../data/morphgnt';
import { loadSRSStore, loadStats } from '../data/srs';
import { FLASHCARD_SETTINGS_KEY, loadFlashcardSettings } from '../lib/flashcard-settings';
import FocusPassageVocab from './FocusPassageVocab';

vi.mock('posthog-js', () => ({
  default: { capture: vi.fn(), init: vi.fn(), captureException: vi.fn() },
}));

vi.mock('../data/morphgnt', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../data/morphgnt')>()),
  fetchBook: vi.fn(),
}));

// A small vocabulary: three words occur in the passage, two do not.
vi.mock('../data/vocabulary', () => ({
  vocabulary: [
    { greek: 'καί', gloss: 'and, also', frequency: 9164, partOfSpeech: 'conjunction' },
    { greek: 'εἰμί', gloss: 'I am', frequency: 2460, partOfSpeech: 'verb' },
    { greek: 'λόγος', gloss: 'word', frequency: 330, partOfSpeech: 'noun' },
    { greek: 'θεός', gloss: 'God', frequency: 1317, partOfSpeech: 'noun' },
    { greek: 'ἀρχή', gloss: 'beginning', frequency: 55, partOfSpeech: 'noun' },
  ],
}));

const mockFetchBook = vi.mocked(fetchBook);

const w = (lemma: string, text = lemma): MorphWord => ({ text, lemma, pos: 'N-', parsing: '' });

/** John 1:1–2 and a verse after the passage, so θεός is in the book and not the range. */
const JOHN: MorphBook = {
  '1': {
    '1': [w('ἐν', 'Ἐν'), w('ἀρχή', 'ἀρχῇ'), w('εἰμί', 'ἦν'), w('λόγος', 'λόγος,')],
    '2': [w('καί', 'καὶ'), w('λόγος', 'λόγος')],
    '3': [w('θεός', 'θεοῦ.')],
  },
};

const PASSAGE: FocusPassage = {
  id: 'vocab-test-1',
  book: 'JHN',
  startChapter: 1,
  startVerse: 1,
  endChapter: 1,
  endVerse: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
};

/** A schedule that is not due, so SRS Review has nothing to deal. */
const notDue = (key: string) => ({
  key,
  interval: 7,
  repetition: 3,
  easeFactor: 2.5,
  dueDate: '2099-12-31',
  lastReviewed: '2026-06-01',
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mockFetchBook.mockResolvedValue(JOHN);
});

/** The Greek word on the card's front, whichever of the passage's words was dealt. */
async function frontWord(): Promise<string> {
  const card = await screen.findByText(/^(καί|εἰμί|λόγος|ἀρχή)$/);
  return card.textContent ?? '';
}

async function renderLoaded() {
  const user = userEvent.setup();
  render(<FocusPassageVocab passage={PASSAGE} />);
  await frontWord();
  return user;
}

describe('loading', () => {
  it('shows a loading state until the passage has loaded', () => {
    mockFetchBook.mockReturnValue(new Promise(() => {}));
    render(<FocusPassageVocab passage={PASSAGE} />);
    expect(screen.getByText(/loading vocabulary/i)).toBeInTheDocument();
  });

  it('says so when no vocabulary word occurs in the passage', async () => {
    mockFetchBook.mockResolvedValue({ '1': { '1': [w('ἐν')], '2': [w('ἐν')] } });
    render(<FocusPassageVocab passage={PASSAGE} />);
    expect(await screen.findByText(/no vocabulary words found/i)).toBeInTheDocument();
  });

  it('says the same when the passage fails to load', async () => {
    mockFetchBook.mockRejectedValue(new Error('offline'));
    render(<FocusPassageVocab passage={PASSAGE} />);
    expect(await screen.findByText(/no vocabulary words found/i)).toBeInTheDocument();
  });
});

describe('the passage’s words', () => {
  it('deals every vocabulary word in the range, and none outside it', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Study All' }));
    expect(screen.getByTestId('card-progress')).toHaveTextContent('1/4');
  });

  it('starts the frequency filter on All, not Top 100', async () => {
    await renderLoaded();
    openStudyOptions();
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    openStudyOptions();
    expect(screen.getByRole('button', { name: /^Top 100/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('counts the presets over the passage, not the whole vocabulary', async () => {
    await renderLoaded();
    // καί and εἰμί are the passage's 500+ words; θεός is outside it.
    openStudyOptions();
    expect(screen.getByRole('button', { name: /^Top 100/ })).toHaveTextContent('(2)');
    openStudyOptions();
    expect(screen.getByRole('button', { name: /^301–500/ })).toHaveTextContent('(1)');
  });

  it('a preset narrows the session and deals a new one', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Study All' }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^Top 100/ }));
    expect(screen.getByTestId('card-progress')).toHaveTextContent('1/2');
    expect(['καί', 'εἰμί']).toContain(await frontWord());
  });

  it('the part-of-speech chips narrow to one kind of word, counted over the passage', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Study All' }));
    openStudyOptions();
    // Two nouns in the passage (λόγος, ἀρχή); θεός is a noun outside it.
    const noun = screen.getByRole('button', { name: /^noun/ });
    expect(noun).toHaveTextContent('(2)');
    // No chip for a part of speech the passage lacks.
    expect(screen.queryByRole('button', { name: /^adjective/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^verb/ }));
    expect(screen.getByText(/words match/)).toHaveTextContent('1 words match');
    expect(screen.getByTestId('card-progress')).toHaveTextContent('1/1');
    expect(await frontWord()).toBe('εἰμί');
  });

  it('Clear filters goes back to every word, with the frequency on All', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Study All' }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^Top 100/ }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^verb/ }));
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByTestId('card-progress')).toHaveTextContent('1/4');
    openStudyOptions();
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers Clear filters when the filters leave nothing to study', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Study All' }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^Top 100/ }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^noun/ }));
    expect(screen.getByText(/no cards match the current filters/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await frontWord()).toBeTruthy();
  });
});

describe('the controls /flashcards has', () => {
  it('offers the three study modes, both directions, and Flip and Type', async () => {
    await renderLoaded();
    openStudyOptions();
    for (const name of [
      'SRS Review',
      'Study All',
      'Endless',
      'Greek → English',
      'English → Greek',
      'Flip',
      'Type',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('shows the streak in the stats bar and the keyboard hints', async () => {
    await renderLoaded();
    expect(screen.getByText(/Streak:/)).toBeInTheDocument();
    expect(screen.getByText(/Keyboard:/)).toBeInTheDocument();
  });

  it('English → Greek puts the gloss on the front', async () => {
    const user = await renderLoaded();
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^Top 100/ }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^verb/ }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: 'English → Greek' }));
    expect(screen.getByText('I am')).toBeInTheDocument();
  });
});

describe('the Part of speech switch', () => {
  it('hides the part of speech on the front by default and shows it with the answer', async () => {
    const user = await renderLoaded();
    const word = await frontWord();
    expect(screen.queryByText(/^(conjunction|verb|noun)$/)).not.toBeInTheDocument();
    await user.click(screen.getByText(word));
    expect(screen.getByText(/^(conjunction|verb|noun)$/)).toBeInTheDocument();
  });

  it('is the same stored setting as /flashcards', async () => {
    const user = await renderLoaded();
    openStudyOptions();
    const toggle = screen.getByRole('switch', { name: 'Part of speech' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    // Folded away again, so the part-of-speech chips do not read as the card.
    closeStudyOptions();
    expect(screen.getByText(/^(conjunction|verb|noun)$/)).toBeInTheDocument();
    expect(loadFlashcardSettings().showPartOfSpeech).toBe(true);
    expect(localStorage.getItem(FLASHCARD_SETTINGS_KEY)).toContain('"showPartOfSpeech":true');
  });

  it('reads the setting /flashcards saved', async () => {
    localStorage.setItem(
      FLASHCARD_SETTINGS_KEY,
      JSON.stringify({ showPartOfSpeech: true, showVerse: true }),
    );
    await renderLoaded();
    openStudyOptions();
    expect(screen.getByRole('switch', { name: 'Part of speech' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});

describe('answering', () => {
  it('SRS Review grades the same card /flashcards does, and a first review is left out of accuracy', async () => {
    const user = await renderLoaded();
    const word = await frontWord();
    await user.click(screen.getByText(word));
    await user.click(screen.getByRole('button', { name: /^good/i }));
    expect(loadSRSStore()[word]).toBeDefined();
    const stats = loadStats();
    expect(stats.cardsStudiedToday).toBe(1);
    expect(stats.totalReviewed).toBe(0);
  });

  it('Study All answers Missed / Got it and schedules nothing', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Study All' }));
    await user.click(screen.getByText(await frontWord()));
    expect(screen.queryByRole('button', { name: /^good/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /got it/i }));
    expect(loadSRSStore()).toEqual({});
  });

  it('ends a drill with the offer to add its misses to SRS Review', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Study All' }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^Top 100/ }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^verb/ }));
    // εἰμί alone: missed, then got right when it comes back.
    await user.click(screen.getByText('εἰμί'));
    await user.click(screen.getByRole('button', { name: /missed/i }));
    await user.click(screen.getByText('εἰμί'));
    await user.click(screen.getByRole('button', { name: /got it/i }));
    expect(await screen.findByText(/session complete/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add 1 to srs review/i }));
    expect(loadSRSStore()['εἰμί']).toBeDefined();
    expect(posthog.capture).toHaveBeenCalledWith('focus_vocab_missed_added_to_review', {
      count: 1,
      study_mode: 'all',
    });
  });

  it('Endless has a Finish session button that ends on the summary', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Endless' }));
    await user.click(screen.getByRole('button', { name: 'Finish session' }));
    expect(await screen.findByText(/session complete/i)).toBeInTheDocument();
  });

  it('marks a typed answer with the shared gloss rule, then waits for the student', async () => {
    const user = await renderLoaded();
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^Top 100/ }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^verb/ }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: 'Type' }));
    await user.type(screen.getByPlaceholderText(/type the english gloss/i), 'i am');
    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText('Correct!')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^good/i })).toBeInTheDocument();
  });

  it('says Not quite for a wrong typed answer', async () => {
    const user = await renderLoaded();
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: 'Type' }));
    await user.type(screen.getByPlaceholderText(/type the english gloss/i), 'xyzzy');
    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText('Not quite')).toBeInTheDocument();
  });

  it('sends the focus_vocab analytics names', async () => {
    const user = await renderLoaded();
    expect(posthog.capture).toHaveBeenCalledWith('focus_vocab_session_started', {
      deck_size: 4,
      study_mode: 'srs',
    });
    await user.click(screen.getByText(await frontWord()));
    await user.click(screen.getByRole('button', { name: /^again/i }));
    expect(posthog.capture).toHaveBeenCalledWith(
      'focus_vocab_reviewed',
      expect.objectContaining({ result: 'incorrect', grade: 'again' }),
    );
  });
});

describe('SRS Review with nothing due', () => {
  beforeEach(() => {
    localStorage.setItem(
      'greek-tools-srs-v2',
      JSON.stringify(
        Object.fromEntries(['καί', 'εἰμί', 'λόγος', 'ἀρχή'].map((k) => [k, notDue(k)])),
      ),
    );
  });

  it('says all caught up and offers to study ahead', async () => {
    const user = userEvent.setup();
    render(<FocusPassageVocab passage={PASSAGE} />);
    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /study ahead anyway/i }));
    expect(await frontWord()).toBeTruthy();
  });
});

describe('the verse on reveal', () => {
  it('shows the word in the passage once the card is revealed', async () => {
    const user = await renderLoaded();
    await user.click(screen.getByRole('button', { name: 'Study All' }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^Top 100/ }));
    openStudyOptions();
    await user.click(screen.getByRole('button', { name: /^verb/ }));
    expect(screen.queryByText('John 1:1')).not.toBeInTheDocument();
    await act(async () => {
      await user.click(screen.getByText('εἰμί'));
    });
    await waitFor(() => expect(screen.getByText('John 1:1')).toBeInTheDocument());
    expect(within(screen.getByText('ἦν').closest('p') as HTMLElement).getByText('ἦν')).toBeTruthy();
  });

  it('is left out when the Verse switch is off', async () => {
    localStorage.setItem(
      FLASHCARD_SETTINGS_KEY,
      JSON.stringify({ showPartOfSpeech: false, showVerse: false }),
    );
    const user = await renderLoaded();
    await user.click(screen.getByText(await frontWord()));
    expect(screen.queryByText(/John 1:/)).not.toBeInTheDocument();
  });
});
