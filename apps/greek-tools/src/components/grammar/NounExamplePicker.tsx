import { useId } from 'react';
import { nounExamples } from '../../data/noun-examples';

interface NounExamplePickerProps {
  /** The noun pattern's id in `nounParadigms` (`1f-eta`), not the quiz table's. */
  patternId: string;
  /** The lemma chosen, or undefined for the pattern's own word. */
  value: string | undefined;
  onChange: (lemma: string) => void;
}

/**
 * "Example word": which word a noun pattern is shown with. Draws nothing for a
 * pattern with only its own word. A native select, so it is the platform's own
 * picker on a phone or a tablet.
 */
export default function NounExamplePicker({ patternId, value, onChange }: NounExamplePickerProps) {
  const id = useId();
  const examples = nounExamples(patternId);
  if (examples.length < 2) return null;
  const selected = examples.some((e) => e.lemma === value) ? value : examples[0].lemma;

  return (
    <div className="flex items-center gap-2">
      <label
        htmlFor={id}
        className="text-xs font-semibold uppercase tracking-wider"
        style={{ color: 'var(--color-text-muted)' }}
      >
        Example word
      </label>
      <select
        id={id}
        value={selected}
        onChange={(e) => onChange(e.target.value)}
        className="font-greek text-base rounded-lg px-2 py-1"
        style={{
          background: 'var(--color-bg-card)',
          color: 'var(--color-greek)',
          border: '1px solid #e5e7eb',
        }}
      >
        {examples.map((e) => (
          <option key={e.lemma} value={e.lemma}>
            {e.lemma}
          </option>
        ))}
      </select>
    </div>
  );
}
