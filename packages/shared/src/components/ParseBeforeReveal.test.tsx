import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { useParseFirstSession, wordKey } from '../parse-before-reveal';
import { ParseBeforeReveal, type ParseBeforeRevealProps } from './ParseBeforeReveal';

// A question with no language in it: the item is a word, the answer is that
// word typed back.
interface Result {
  allCorrect: boolean;
}

function renderDialog(props: Partial<ParseBeforeRevealProps<string, string, Result>> = {}) {
  const handlers = { onAnswer: vi.fn(), onClose: vi.fn() };
  render(
    <ParseBeforeReveal<string, string, Result>
      item="alpha"
      emptyAnswer={() => ''}
      grade={(item, answer) => ({ allCorrect: answer === item })}
      renderQuestion={({ item, answer, onChange, onSubmit }) => (
        <div>
          <p>Ask {item}</p>
          <input aria-label="Answer" value={answer} onChange={(e) => onChange(e.target.value)} />
          <button type="button" onClick={onSubmit}>
            Check
          </button>
        </div>
      )}
      renderFeedback={({ item, answer, result, shown, onDone }) => (
        <div>
          <p>
            {item}: {result.allCorrect ? 'right' : 'wrong'} ({answer || 'blank'})
            {shown ? ' shown' : ''}
          </p>
          <button type="button" onClick={onDone}>
            Back to reading
          </button>
        </div>
      )}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe('ParseBeforeReveal', () => {
  it('asks first, then grades once and shows the feedback', async () => {
    const user = userEvent.setup();
    const { onAnswer, onClose } = renderDialog();
    expect(screen.getByRole('dialog', { name: 'Parse this word' })).toBeTruthy();
    expect(screen.getByText('Ask alpha')).toBeTruthy();
    await user.type(screen.getByRole('textbox', { name: 'Answer' }), 'alpha');
    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText('alpha: right (alpha)')).toBeTruthy();
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith('alpha', { allCorrect: true }, false);
    // Show me is gone once answered.
    expect(screen.queryByRole('button', { name: 'Show me' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Back to reading' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('counts a wrong answer as a miss', async () => {
    const user = userEvent.setup();
    const { onAnswer } = renderDialog();
    await user.type(screen.getByRole('textbox', { name: 'Answer' }), 'beta');
    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(screen.getByText('alpha: wrong (beta)')).toBeTruthy();
    expect(onAnswer).toHaveBeenCalledWith('alpha', { allCorrect: false }, false);
  });

  it('"Show me" grades the empty answer and counts it as a miss', async () => {
    const user = userEvent.setup();
    const { onAnswer } = renderDialog();
    await user.type(screen.getByRole('textbox', { name: 'Answer' }), 'alph');
    await user.click(screen.getByRole('button', { name: 'Show me' }));
    expect(screen.getByText('alpha: wrong (blank) shown')).toBeTruthy();
    expect(onAnswer).toHaveBeenCalledWith('alpha', { allCorrect: false }, true);
  });

  it('closing before checking reports nothing', async () => {
    const user = userEvent.setup();
    const { onAnswer, onClose } = renderDialog();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('closes on Escape and on the backdrop, not on a click inside', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    await user.click(screen.getByText('Ask alpha'));
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByTestId('parse-first-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('takes focus, and gives it back when it closes', () => {
    const before = document.createElement('button');
    document.body.appendChild(before);
    before.focus();
    const view = render(
      <ParseBeforeReveal<string, string, Result>
        item="alpha"
        emptyAnswer={() => ''}
        grade={() => ({ allCorrect: true })}
        renderQuestion={() => <p>Ask</p>}
        renderFeedback={() => <p>Done</p>}
        onClose={() => {}}
        label="Parse first"
        showMeLabel="Reveal"
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Parse first' });
    expect(document.activeElement).toBe(dialog);
    expect(screen.getByRole('button', { name: 'Reveal' })).toBeTruthy();
    view.unmount();
    expect(document.activeElement).toBe(before);
    before.remove();
  });
});

describe('useParseFirstSession', () => {
  it('starts off, toggles, and remembers attempted words for the visit', () => {
    const { result } = renderHook(() => useParseFirstSession());
    expect(result.current.on).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.on).toBe(true);

    const key = wordKey('JHN', 1, 1, 2);
    expect(key).toBe('JHN.1.1.2');
    expect(result.current.isAttempted(key)).toBe(false);
    act(() => result.current.markAttempted(key));
    expect(result.current.isAttempted(key)).toBe(true);

    // Marking it again changes nothing, and turning the mode off and on keeps it.
    const before = result.current.isAttempted;
    act(() => result.current.markAttempted(key));
    expect(result.current.isAttempted).toBe(before);
    act(() => result.current.toggle());
    act(() => result.current.toggle());
    expect(result.current.isAttempted(key)).toBe(true);
  });
});
