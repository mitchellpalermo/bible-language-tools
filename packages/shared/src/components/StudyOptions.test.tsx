import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StudyOptions, { summaryText } from './StudyOptions';

const ACCENT = 'var(--color-grape, #7C3AED)';

function renderOptions(summary: (string | false | null | undefined)[] = ['Greek → English']) {
  return render(
    <StudyOptions summary={summary} accent={ACCENT} leading={<span>SRS Review</span>}>
      <button type="button">Type</button>
    </StudyOptions>,
  );
}

const optionsButton = () => screen.getByRole('button', { name: /^Study options/ });

describe('summaryText', () => {
  it('joins the parts that are set, in order, and skips the rest', () => {
    expect(summaryText(['Greek → English', 'Flip', false, null, undefined, '', 'Top 100'])).toBe(
      'Greek → English · Flip · Top 100',
    );
  });

  it('is empty when nothing is set', () => {
    expect(summaryText([false, null])).toBe('');
  });
});

describe('StudyOptions', () => {
  it('starts closed, with the summary on the button and the controls not on the page', () => {
    renderOptions(['Greek → English', 'Flip', false, 'Top 100']);
    expect(optionsButton().getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByTestId('study-options-summary').textContent).toBe(
      'Greek → English · Flip · Top 100',
    );
    expect(optionsButton().getAttribute('title')).toBe('Greek → English · Flip · Top 100');
    expect(screen.queryByRole('button', { name: 'Type' })).toBeNull();
    // What comes before the button stays in view.
    expect(screen.getByText('SRS Review')).toBeTruthy();
  });

  it('opens the panel it controls, and closes it again', async () => {
    const user = userEvent.setup();
    renderOptions();
    await user.click(optionsButton());
    expect(optionsButton().getAttribute('aria-expanded')).toBe('true');
    const panel = screen.getByRole('region', { name: 'Study options' });
    expect(optionsButton().getAttribute('aria-controls')).toBe(panel.id);
    expect(screen.getByRole('button', { name: 'Type' })).toBeTruthy();

    await user.click(optionsButton());
    expect(optionsButton().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Type' })).toBeNull();
  });

  it('closes on Escape and gives the focus back to the button', async () => {
    const user = userEvent.setup();
    renderOptions();
    await user.click(optionsButton());
    screen.getByRole('button', { name: 'Type' }).focus();
    await user.keyboard('{Escape}');
    expect(optionsButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(optionsButton());
  });

  it('leaves Escape alone while closed', () => {
    renderOptions();
    fireEvent.keyDown(optionsButton(), { key: 'Escape' });
    expect(optionsButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('carries no summary title when nothing is set', () => {
    renderOptions([]);
    expect(optionsButton().getAttribute('title')).toBeNull();
  });

  describe('the flashcard keyboard', () => {
    // The flashcard session listens on the window for Space and Enter.
    const onWindowKey = vi.fn();
    afterEach(() => {
      window.removeEventListener('keydown', onWindowKey);
      onWindowKey.mockClear();
      vi.restoreAllMocks();
    });

    it('keeps Space and Enter inside when the control was reached by keyboard', () => {
      window.addEventListener('keydown', onWindowKey);
      renderOptions();
      const button = optionsButton();
      fireEvent.focus(button);
      fireEvent.keyDown(button, { key: ' ' });
      fireEvent.keyDown(button, { key: 'Enter' });
      expect(onWindowKey).not.toHaveBeenCalled();
    });

    it('lets them through after a click, so Space still flips the card', () => {
      window.addEventListener('keydown', onWindowKey);
      renderOptions();
      const button = optionsButton();
      fireEvent.pointerDown(button);
      fireEvent.focus(button);
      fireEvent.keyDown(button, { key: ' ' });
      expect(onWindowKey).toHaveBeenCalledTimes(1);
    });

    it('takes them back once the focus moves on by keyboard', async () => {
      window.addEventListener('keydown', onWindowKey);
      renderOptions();
      const button = optionsButton();
      fireEvent.pointerDown(button);
      fireEvent.focus(button);
      fireEvent.click(button);
      // Tab to the control inside the panel: a focus with no press before it.
      const inside = screen.getByRole('button', { name: 'Type' });
      fireEvent.focus(inside);
      fireEvent.keyDown(inside, { key: ' ' });
      expect(onWindowKey).not.toHaveBeenCalled();
    });

    it('lets other keys through, so the number keys still answer', () => {
      window.addEventListener('keydown', onWindowKey);
      renderOptions();
      const button = optionsButton();
      fireEvent.focus(button);
      fireEvent.keyDown(button, { key: '1' });
      expect(onWindowKey).toHaveBeenCalledTimes(1);
    });
  });
});
