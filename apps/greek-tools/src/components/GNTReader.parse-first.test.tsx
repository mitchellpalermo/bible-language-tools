// Parse first in the GNT reader (#204): with the mode on, tapping a verb asks
// for its parsing and lexical form before anything shows it.

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import posthog from 'posthog-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MorphBook } from '../data/morphgnt';
import { loadAttempts } from '../lib/attempt-log';
import GNTReader from './GNTReader';

vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

vi.mock('../data/morphgnt', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../data/morphgnt')>();
  return { ...actual, fetchBooks: vi.fn(), fetchBook: vi.fn() };
});

import { fetchBook, fetchBooks } from '../data/morphgnt';

const BOOK: MorphBook = {
  '1': {
    '1': [
      { text: 'Ἐν', lemma: 'ἐν', pos: 'P-', parsing: '--------' },
      { text: 'ἀρχῇ', lemma: 'ἀρχή', pos: 'N-', parsing: '----DSF-' },
      { text: 'ἦν', lemma: 'εἰμί', pos: 'V-', parsing: '3IAI-S--' },
      { text: 'ὁ', lemma: 'ὁ', pos: 'RA', parsing: '----NSM-' },
      { text: 'λόγος,', lemma: 'λόγος', pos: 'N-', parsing: '----NSM-' },
    ],
  },
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(fetchBooks).mockResolvedValue([
    { code: 'JHN', name: 'John', chapters: 21 },
    { code: '1JN', name: '1 John', chapters: 5 },
  ]);
  vi.mocked(fetchBook).mockResolvedValue(BOOK);
});

async function renderReader() {
  render(<GNTReader />);
  await screen.findByText('λόγος');
}

const toggle = () => screen.getByRole('button', { name: 'Parse first' });
const question = () => screen.getByRole('dialog', { name: 'Parse first' });

async function parseImperfect(user: ReturnType<typeof userEvent.setup>, lexical: string) {
  const q = within(question());
  await user.selectOptions(q.getByLabelText('Tense'), 'imperfect');
  await user.selectOptions(q.getByLabelText('Voice'), 'active');
  await user.selectOptions(q.getByLabelText('Mood'), 'indicative');
  await user.selectOptions(q.getByLabelText('Person'), '3rd');
  await user.selectOptions(q.getByLabelText('Number'), 'singular');
  if (lexical) await user.type(q.getByRole('textbox', { name: 'Lexical form' }), lexical);
  await user.click(q.getByRole('button', { name: 'Submit' }));
}

describe('GNTReader parse first', () => {
  it('is off on every visit, so a verb opens its popup', async () => {
    const user = userEvent.setup();
    await renderReader();
    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByText('ἦν'));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Imperfect/);
    expect(screen.queryByRole('dialog', { name: 'Parse first' })).not.toBeInTheDocument();
  });

  it('asks for the parsing first, marks the answer, then opens the popup on the next tap', async () => {
    const user = userEvent.setup();
    await renderReader();
    await user.click(toggle());
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
    expect(posthog.capture).toHaveBeenCalledWith('gnt_reader_parse_first_toggled', {
      on: true,
      book: 'JHN',
      chapter: 1,
    });

    await user.click(screen.getByText('ἦν'));
    expect(question()).toHaveTextContent('John 1:1');
    // The word being asked is marked in the text, and nothing shows its parse yet.
    expect(screen.getAllByText('ἦν').some((el) => el.dataset.highlighted === 'true')).toBe(true);
    expect(question()).not.toHaveTextContent('Imperfect Active Indicative');

    await parseImperfect(user, 'eimi');
    const q = within(question());
    expect(q.getByText('Correct!')).toBeInTheDocument();
    expect(q.getByText('Lexical form')).toBeInTheDocument();
    expect(loadAttempts()).toEqual([
      expect.objectContaining({
        concept: 'parse/reader/imperfect-active-indicative',
        correct: true,
      }),
    ]);
    expect(posthog.capture).toHaveBeenCalledWith(
      'gnt_reader_parse_answered',
      expect.objectContaining({
        book: 'JHN',
        chapter: 1,
        verse: 1,
        correct: true,
        lexical_correct: true,
        shown: false,
      }),
    );

    await user.click(q.getByRole('button', { name: 'Back to reading' }));
    expect(screen.queryByRole('dialog', { name: 'Parse first' })).not.toBeInTheDocument();

    // Attempted this visit: the popup opens as usual now.
    await user.click(screen.getByText('ἦν'));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Imperfect/);
    expect(screen.queryByRole('dialog', { name: 'Parse first' })).not.toBeInTheDocument();
  });

  it('marks a wrong lexical form as a miss and shows the lemma', async () => {
    const user = userEvent.setup();
    await renderReader();
    await user.click(toggle());
    await user.click(screen.getByText('ἦν'));
    await parseImperfect(user, 'lego');
    const q = within(question());
    expect(q.getByText(/Not quite/)).toBeInTheDocument();
    expect(q.getByText('λεγο')).toBeInTheDocument();
    expect(q.getAllByText('εἰμί').length).toBeGreaterThan(0);
    // The log records the parse, which was right; the endings are what Today's drill ranks.
    expect(loadAttempts()[0]).toMatchObject({ correct: true });
    expect(posthog.capture).toHaveBeenCalledWith(
      'gnt_reader_parse_answered',
      expect.objectContaining({ correct: false, lexical_correct: false }),
    );
  });

  it('"Show me" reveals the parsing and counts as a miss', async () => {
    const user = userEvent.setup();
    await renderReader();
    await user.click(toggle());
    await user.click(screen.getByText('ἦν'));
    await user.click(within(question()).getByRole('button', { name: 'Show me' }));
    expect(question()).toHaveTextContent('3rd Imperfect Active Indicative Singular');
    expect(loadAttempts()[0]).toMatchObject({ correct: false });
    expect(posthog.capture).toHaveBeenCalledWith(
      'gnt_reader_parse_answered',
      expect.objectContaining({ correct: false, shown: true }),
    );
  });

  it('asks again after the question is closed unanswered', async () => {
    const user = userEvent.setup();
    await renderReader();
    await user.click(toggle());
    await user.click(screen.getByText('ἦν'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Parse first' })).not.toBeInTheDocument();
    expect(loadAttempts()).toEqual([]);
    await user.click(screen.getByText('ἦν'));
    expect(question()).toBeInTheDocument();
  });

  it('leaves words that are not verbs to the popup', async () => {
    const user = userEvent.setup();
    await renderReader();
    await user.click(toggle());
    await user.click(screen.getByText('λόγος'));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/Noun/);
    expect(screen.queryByRole('dialog', { name: 'Parse first' })).not.toBeInTheDocument();
  });

  it('offers first-year chapters while it is on, and opens one', async () => {
    const user = userEvent.setup();
    await renderReader();
    expect(screen.queryByText(/Good first chapters/)).not.toBeInTheDocument();
    await user.click(toggle());
    expect(screen.getByText(/Tap a verb to parse it/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '1 John 1' }));
    expect(fetchBook).toHaveBeenLastCalledWith('1JN');
    await user.click(toggle());
    expect(screen.queryByText(/Good first chapters/)).not.toBeInTheDocument();
  });
});
