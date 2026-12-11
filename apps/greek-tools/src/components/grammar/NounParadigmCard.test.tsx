import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { nounParadigms } from '../../data/grammar';
import { nounParadigmWith } from '../../data/noun-examples';
import NounParadigmCard from './NounParadigmCard';

const pattern = (id: string) => {
  const p = nounParadigms.find((x) => x.id === id);
  if (!p) throw new Error(`no pattern ${id}`);
  return p;
};

/** The Grammar page's wiring: the card shows the pattern with the word picked. */
function Wired({ id, initial }: { id: string; initial?: string }) {
  const [lemma, setLemma] = useState<string | undefined>(initial);
  return (
    <NounParadigmCard
      paradigm={nounParadigmWith(pattern(id), lemma)}
      exampleLemma={lemma}
      onExampleChange={setLemma}
    />
  );
}

describe('NounParadigmCard', () => {
  it('shows the pattern’s own word, with the article, by default', () => {
    render(<Wired id="1f-eta" />);
    expect(screen.getByText('1st Decl. Feminine — φωνή (η)')).toBeInTheDocument();
    expect(screen.getByText('φωνῆς')).toBeInTheDocument();
    expect(screen.getByLabelText('Example word')).toHaveValue('φωνή');
  });

  it('lists the pattern’s own word first, then the others', () => {
    render(<Wired id="1f-eta" />);
    const options = screen.getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['φωνή', 'γραφή', 'ἀρχή', 'ψυχή']);
  });

  it('redraws the table with the word picked', async () => {
    const user = userEvent.setup();
    render(<Wired id="1f-eta" />);
    await user.selectOptions(screen.getByLabelText('Example word'), 'γραφή');
    expect(screen.getByText('1st Decl. Feminine — γραφή (η)')).toBeInTheDocument();
    expect(screen.getByText('γραφῆς')).toBeInTheDocument();
    expect(screen.queryByText('φωνῆς')).not.toBeInTheDocument();
  });

  it('gives a masculine word the masculine article, though the pattern’s word is feminine', () => {
    render(<Wired id="3-mute" initial="πούς" />);
    const genSg = screen.getByText('ποδός').closest('td');
    expect(genSg?.textContent).toBe('τοῦποδός');
  });

  it('shows the picked word’s endings in endings-only mode', async () => {
    const user = userEvent.setup();
    render(<Wired id="2m-os" initial="θεός" />);
    await user.click(screen.getByText('Full forms'));
    expect(screen.getByText('οῦ')).toBeInTheDocument();
  });

  it('draws no picker for a pattern with only its own word', () => {
    render(<Wired id="1m-as" />);
    expect(screen.queryByLabelText('Example word')).not.toBeInTheDocument();
  });

  it('draws no picker when the page gives it no way to change the word', () => {
    render(<NounParadigmCard paradigm={pattern('1f-eta')} />);
    expect(screen.queryByLabelText('Example word')).not.toBeInTheDocument();
  });

  it('shows a case description when a cell is hovered, and clears it on leave', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<NounParadigmCard paradigm={pattern('2m-os')} onExampleChange={onChange} />);
    await user.hover(screen.getByText('λόγου'));
    expect(screen.getByText(/Genitive Singular/)).toBeInTheDocument();
    await user.unhover(screen.getByText('λόγου'));
    expect(screen.queryByText(/Genitive Singular/)).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
