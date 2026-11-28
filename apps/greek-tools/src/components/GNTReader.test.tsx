// The reader's settings panel (#290): the gloss line, the studied-word
// underline and the word popup's lines, in one place, remembered and stamped so they sync.

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import posthog from 'posthog-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MorphBook } from '../data/morphgnt';
import { READER_SETTINGS_KEY } from '../lib/reader-settings';
import GNTReader from './GNTReader';

vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

vi.mock('../data/morphgnt', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../data/morphgnt')>();
  return {
    ...actual,
    fetchBooks: vi.fn(),
    fetchBook: vi.fn(),
  };
});

import { fetchBook, fetchBooks } from '../data/morphgnt';

const BOOK: MorphBook = {
  '1': {
    '1': [
      { text: 'Ἐν', lemma: 'ἐν', pos: 'P-', parsing: '--------' },
      { text: 'ἀρχῇ', lemma: 'ἀρχή', pos: 'N-', parsing: '----DSF-' },
      { text: 'ἦν', lemma: 'εἰμί', pos: 'V-', parsing: '3IAISF--' },
      { text: 'ὁ', lemma: 'ὁ', pos: 'RA', parsing: '----NSM-' },
      { text: 'λόγος,', lemma: 'λόγος', pos: 'N-', parsing: '----NSM-' },
    ],
  },
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(fetchBooks).mockResolvedValue([{ code: 'JHN', name: 'John', chapters: 21 }]);
  vi.mocked(fetchBook).mockResolvedValue(BOOK);
});

async function renderReader() {
  render(<GNTReader />);
  await screen.findByText('λόγος');
}

async function setting(user: ReturnType<typeof userEvent.setup>, name: string) {
  if (!screen.queryByTestId('reader-settings-panel')) {
    await user.click(screen.getByRole('button', { name: 'Reader settings' }));
  }
  return within(screen.getByTestId('reader-settings-panel')).getByRole('switch', { name });
}

const stored = () => JSON.parse(localStorage.getItem(READER_SETTINGS_KEY) ?? '{}');

describe('GNTReader settings', () => {
  it('starts with the gloss line off, studied words underlined and every popup line on', async () => {
    const user = userEvent.setup();
    await renderReader();
    expect(screen.queryByRole('button', { name: /glosses/i })).not.toBeInTheDocument();
    expect(await setting(user, 'Gloss line')).toHaveAttribute('aria-checked', 'false');
    expect(await setting(user, 'Studied words')).toHaveAttribute('aria-checked', 'true');
    for (const name of ['Parsing', 'Gloss', 'Frequency']) {
      expect(await setting(user, name)).toHaveAttribute('aria-checked', 'true');
    }
  });

  it('turns the gloss line on, remembers it, and reports it', async () => {
    const user = userEvent.setup();
    await renderReader();
    expect(screen.queryByText('word')).not.toBeInTheDocument();
    await user.click(await setting(user, 'Gloss line'));
    // The line takes a gloss's first sense.
    expect(screen.getByText('word')).toBeInTheDocument();
    expect(stored()).toMatchObject({ glosses: true, updatedAt: expect.any(String) });
    expect(posthog.capture).toHaveBeenCalledWith('gnt_reader_pref_toggled', {
      pref: 'glosses',
      on: true,
    });
  });

  it('changes an open popup in place, without closing it', async () => {
    const user = userEvent.setup();
    await renderReader();
    await user.click(screen.getByText('λόγος'));
    const popup = within(await screen.findByRole('dialog'));
    expect(popup.getByText('word, message, reason')).toBeInTheDocument();
    expect(popup.getByText('330× in GNT')).toBeInTheDocument();
    expect(popup.getByText(/Noun/)).toBeInTheDocument();

    await user.click(await setting(user, 'Gloss'));
    await user.click(await setting(user, 'Frequency'));
    await user.click(await setting(user, 'Parsing'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(popup.queryByText('word, message, reason')).not.toBeInTheDocument();
    expect(popup.queryByText('330× in GNT')).not.toBeInTheDocument();
    expect(popup.queryByText(/Noun/)).not.toBeInTheDocument();
    expect(popup.getByText('Study in Flashcards →')).toBeInTheDocument();
  });

  it('underlines studied words until the Studied words switch is turned off', async () => {
    localStorage.setItem(
      'greek-tools-srs-v2',
      JSON.stringify({
        λόγος: { interval: 1, repetition: 1, efactor: 2.5, dueDate: '2026-11-29' },
      }),
    );
    const user = userEvent.setup();
    await renderReader();
    const word = () => screen.getByText('λόγος');
    expect(word().className).toContain('decoration-dotted');
    expect(screen.getByText(/word you've studied in Flashcards/)).toBeInTheDocument();

    expect(await setting(user, 'Studied words')).toHaveAttribute('aria-checked', 'true');
    await user.click(await setting(user, 'Studied words'));
    expect(word().className).not.toContain('decoration-dotted');
    expect(screen.queryByText(/word you've studied in Flashcards/)).not.toBeInTheDocument();
    expect(stored()).toMatchObject({ studied: false, updatedAt: expect.any(String) });
  });

  it('opens with what it was left on', async () => {
    localStorage.setItem(READER_SETTINGS_KEY, JSON.stringify({ glosses: true, popupGloss: false }));
    const user = userEvent.setup();
    await renderReader();
    await waitFor(() => expect(screen.getByText('word')).toBeInTheDocument());
    await user.click(screen.getByText('λόγος'));
    const popup = within(await screen.findByRole('dialog'));
    expect(popup.queryByText('word, message, reason')).not.toBeInTheDocument();
  });
});

describe('the "moved here" tip', () => {
  it('points a returning reader at Reader settings, and goes once they open it', async () => {
    localStorage.setItem('greek-tools-reader-last', 'ROM.8');
    const user = userEvent.setup();
    await renderReader();
    expect(screen.getByRole('note')).toHaveTextContent('Show glosses is in Reader settings now');
    await user.click(screen.getByRole('button', { name: 'Reader settings' }));
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(stored().notices?.['settings-moved']).toEqual(expect.any(String));
    // Seeing it is not a settings change, so it cannot outrank one from another device.
    expect(stored().updatedAt).toBeUndefined();
  });

  it('is never shown on a first visit', async () => {
    await renderReader();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
