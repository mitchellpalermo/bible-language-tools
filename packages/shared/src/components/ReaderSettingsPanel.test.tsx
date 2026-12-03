import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import ReaderSettingsPanel, {
  NOTICE_WIDTH,
  PANEL_MARGIN,
  PANEL_WIDTH,
  panelBox,
  popupSettingsGroup,
  type ReaderSettingGroup,
} from './ReaderSettingsPanel';

const ACCENT = 'var(--color-primary, #15803D)';

function Harness({ onPageClick = () => {} }: { onPageClick?: () => void }) {
  const [on, setOn] = useState({ glosses: false, popupParsing: true });
  const groups: ReaderSettingGroup[] = [
    { title: 'Text', items: [{ key: 'glosses', label: 'Gloss line', on: on.glosses }] },
    {
      title: 'Word popup',
      description: 'What a tapped word shows',
      items: [{ key: 'popupParsing', label: 'Parsing', on: on.popupParsing }],
    },
  ];
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: test page
    // biome-ignore lint/a11y/noStaticElementInteractions: test page
    <div onClick={onPageClick}>
      <ReaderSettingsPanel
        groups={groups}
        accent={ACCENT}
        onToggle={(key) => setOn((s) => ({ ...s, [key]: !s[key as keyof typeof s] }))}
      />
      <p>Outside</p>
    </div>
  );
}

describe('ReaderSettingsPanel', () => {
  it('opens and closes on its button, and says so through aria-expanded', async () => {
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Reader settings' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('region')).toBeNull();

    await userEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const panel = screen.getByRole('region', { name: 'Reader settings' });
    expect(button.getAttribute('aria-controls')).toBe(panel.id);

    await userEvent.click(button);
    expect(screen.queryByRole('region')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('draws each group with its title and its switches', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Reader settings' }));
    expect(screen.getByRole('group', { name: 'Text' })).not.toBeNull();
    expect(screen.getByRole('group', { name: 'Word popup' })).not.toBeNull();
    expect(screen.getByText('What a tapped word shows')).not.toBeNull();
    expect(screen.getByRole('switch', { name: 'Gloss line' }).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('flips a switch in place, without closing or reaching the page', async () => {
    const onPageClick = vi.fn();
    render(<Harness onPageClick={onPageClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Reader settings' }));
    await userEvent.click(screen.getByRole('switch', { name: 'Parsing' }));
    expect(screen.getByRole('switch', { name: 'Parsing' }).getAttribute('aria-checked')).toBe(
      'false',
    );
    expect(screen.getByRole('region')).not.toBeNull();
    // The readers close the word popup on a click that reaches the page.
    expect(onPageClick).not.toHaveBeenCalled();
  });

  it('closes on Escape and gives focus back to the button', async () => {
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Reader settings' });
    await userEvent.click(button);
    screen.getByRole('switch', { name: 'Parsing' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('closes on a press outside it', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Reader settings' }));
    fireEvent.pointerDown(screen.getByText('Outside'));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('can be keyboard-driven: Enter opens it, Tab reaches the switches, Space flips one', async () => {
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Reader settings' });
    button.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole('switch', { name: 'Gloss line' }));
    await userEvent.keyboard(' ');
    expect(screen.getByRole('switch', { name: 'Gloss line' }).getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('opens at once with defaultOpen', () => {
    render(<ReaderSettingsPanel groups={[]} accent={ACCENT} onToggle={() => {}} defaultOpen />);
    expect(screen.getByRole('region')).not.toBeNull();
  });
});

describe('panelBox', () => {
  it('puts its right edge under the button where there is room', () => {
    // Button 900..1000 inside a wrapper starting at 900, on a 1280 viewport.
    expect(panelBox({ left: 900, right: 1000 }, 900, 1280)).toEqual({
      left: 1000 - PANEL_WIDTH - 900,
      width: PANEL_WIDTH,
    });
  });

  it('slides right to stay inside the left edge', () => {
    const box = panelBox({ left: 20, right: 120 }, 20, 1280);
    expect(box.left + 20).toBe(PANEL_MARGIN);
  });

  it('fills a phone less its margins, wherever the button is', () => {
    // 320px wide (the narrowest phone), the button in a wrapped toolbar.
    const box = panelBox({ left: 150, right: 280 }, 150, 320);
    expect(box.width).toBe(320 - PANEL_MARGIN * 2);
    expect(box.left + 150).toBe(PANEL_MARGIN);
  });
});

describe('the notice', () => {
  function WithNotice({ onDismiss }: { onDismiss: () => void }) {
    const [shown, setShown] = useState(true);
    return (
      <ReaderSettingsPanel
        groups={[]}
        accent={ACCENT}
        onToggle={() => {}}
        notice={
          shown
            ? {
                text: 'Glosses moved here',
                onDismiss: () => {
                  onDismiss();
                  setShown(false);
                },
              }
            : null
        }
      />
    );
  }

  it('points at the button, and describes it', () => {
    render(<WithNotice onDismiss={() => {}} />);
    const note = screen.getByRole('note');
    expect(note.textContent).toContain('Glosses moved here');
    expect(
      screen.getByRole('button', { name: 'Reader settings' }).getAttribute('aria-describedby'),
    ).toBe(note.id);
  });

  it('goes away, as seen, when its ✕ is pressed', async () => {
    const onDismiss = vi.fn();
    render(<WithNotice onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('goes away, as seen, when the panel is opened', async () => {
    const onDismiss = vi.fn();
    render(<WithNotice onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole('button', { name: 'Reader settings' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByRole('region')).not.toBeNull();
  });

  it('is sized to fit a phone', () => {
    expect(panelBox({ left: 100, right: 230 }, 100, 280, NOTICE_WIDTH).width).toBe(
      280 - PANEL_MARGIN * 2,
    );
    expect(panelBox({ left: 900, right: 1000 }, 900, 1280, NOTICE_WIDTH).width).toBe(NOTICE_WIDTH);
  });
});

describe('popupSettingsGroup', () => {
  it('is the Word popup group, its switches in order and set from the settings', () => {
    expect(
      popupSettingsGroup({ popupParsing: true, popupGloss: false, popupFrequency: true }),
    ).toEqual({
      title: 'Word popup',
      description: 'What a tapped word shows',
      items: [
        { key: 'popupParsing', label: 'Parsing', on: true },
        { key: 'popupGloss', label: 'Gloss', on: false },
        { key: 'popupFrequency', label: 'Frequency', on: true },
      ],
    });
  });
});
