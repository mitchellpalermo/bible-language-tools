import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { eimiColumns } from '../../data/eimi';
import EimiSection from './EimiSection';

const grid = () => screen.getByRole('table', { name: 'εἰμί in every tense and mood' });

describe('EimiSection', () => {
  it('shows every form of every tense at once, with nothing to select', () => {
    render(<EimiSection />);
    for (const form of eimiColumns.flatMap((c) => Object.values(c.forms))) {
      expect(within(grid()).getAllByText(form).length).toBeGreaterThan(0);
    }
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('groups the tenses under their moods', () => {
    render(<EimiSection />);
    const header = (name: string | RegExp) => within(grid()).getByRole('columnheader', { name });
    expect(header('Indicative')).toHaveAttribute('colspan', '3');
    expect(header('Subjunctive')).toHaveAttribute('colspan', '1');
    expect(header(/Imperfect/)).toHaveTextContent('I was');
  });

  it('has a dash where the imperative has no first person', () => {
    render(<EimiSection />);
    expect(within(grid()).getAllByText('—')).toHaveLength(2);
  });

  it('parses a form on hover and clears it on leaving', async () => {
    const user = userEvent.setup();
    render(<EimiSection />);
    const cell = within(grid()).getByText('ἔσται');
    await user.hover(cell);
    expect(screen.getByText('Future Indicative — 3rd Person Singular')).toBeInTheDocument();
    await user.unhover(cell);
    expect(screen.queryByText(/Future Indicative —/)).not.toBeInTheDocument();
  });

  it('parses a form on tap, naming its second spelling', async () => {
    const user = userEvent.setup();
    render(<EimiSection />);
    await user.click(within(grid()).getByText('ἦμεν'));
    expect(screen.getByText(/^Imperfect Indicative — .*also spelled ἤμεθα/)).toBeInTheDocument();
  });

  it('is reachable at #eimi', () => {
    render(<EimiSection />);
    expect(screen.getByRole('heading', { level: 2 })).toHaveAttribute('id', 'eimi');
  });
});
