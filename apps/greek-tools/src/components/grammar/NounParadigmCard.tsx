import { useCallback, useState } from 'react';
import {
  CASE_DESCRIPTIONS,
  CASE_LABELS,
  CASES,
  type CaseKey,
  getArticle,
  type NounParadigm,
  NUM_LABELS,
  type NumKey,
} from '../../data/grammar';
import { nounExamples } from '../../data/noun-examples';
import DescriptionBar from './DescriptionBar';
import EndingsToggle from './EndingsToggle';
import NounExamplePicker from './NounExamplePicker';

/** The picker in its own strip under the header, for a pattern that has other words. */
function NounExamplePickerRow(props: Parameters<typeof NounExamplePicker>[0]) {
  if (nounExamples(props.patternId).length < 2) return null;
  return (
    <div
      className="px-4 py-2"
      style={{ background: 'rgba(30,58,95,0.06)', borderBottom: '1px solid #e5e7eb' }}
    >
      <NounExamplePicker {...props} />
    </div>
  );
}

interface NounParadigmCardProps {
  /** The pattern as shown: `nounParadigmWith(pattern, lemma)`. */
  paradigm: NounParadigm;
  /** The example word picked for the pattern, if any. */
  exampleLemma?: string;
  /** Omit to draw no picker. */
  onExampleChange?: (lemma: string) => void;
}

/**
 * One noun pattern on the Grammar page: the table, the full forms / endings
 * toggle, and, where the pattern has other example words, a picker for them.
 */
export default function NounParadigmCard({
  paradigm,
  exampleLemma,
  onExampleChange,
}: NounParadigmCardProps) {
  const [showEndings, setShowEndings] = useState(false);
  const [description, setDescription] = useState<string | null>(null);

  const handleCell = useCallback((caseKey: CaseKey, numKey: NumKey) => {
    setDescription(
      `${CASE_DESCRIPTIONS[caseKey].split(' — ')[0]} ${NUM_LABELS[numKey]} — ${CASE_DESCRIPTIONS[caseKey].split(' — ')[1]}`,
    );
  }, []);

  return (
    <div className="rounded-xl overflow-hidden shadow-sm" style={{ border: '1px solid #e5e7eb' }}>
      <div
        className="px-4 py-2.5 flex items-center justify-between"
        style={{ background: 'var(--color-primary)' }}
      >
        <span className="text-sm font-semibold text-white">{paradigm.name}</span>
        <EndingsToggle showEndings={showEndings} onToggle={() => setShowEndings((v) => !v)} />
      </div>

      {onExampleChange && (
        <NounExamplePickerRow
          patternId={paradigm.id}
          value={exampleLemma}
          onChange={onExampleChange}
        />
      )}

      <div className="overflow-x-auto" style={{ background: 'var(--color-bg-card)' }}>
        <table className="w-full text-sm">
          <thead>
            <tr style={{ background: 'rgba(30,58,95,0.06)' }}>
              <th
                className="px-3 py-2 text-left font-semibold text-xs uppercase tracking-wider"
                style={{ color: 'var(--color-text-muted)', width: '4rem' }}
              />
              <th
                className="px-4 py-2 text-center font-semibold text-xs uppercase tracking-wider"
                style={{ color: 'var(--color-text-muted)' }}
              >
                Singular
              </th>
              <th
                className="px-4 py-2 text-center font-semibold text-xs uppercase tracking-wider"
                style={{ color: 'var(--color-text-muted)' }}
              >
                Plural
              </th>
            </tr>
          </thead>
          <tbody>
            {CASES.map((c, i) => {
              const sgForm = paradigm.forms[c].sg;
              const plForm = paradigm.forms[c].pl;
              return (
                <tr
                  key={c}
                  style={{
                    background: i % 2 === 0 ? 'var(--color-bg-card)' : 'rgba(30,58,95,0.03)',
                  }}
                >
                  <td
                    className="px-3 py-2 font-semibold text-xs uppercase tracking-wider cursor-default"
                    style={{ color: 'var(--color-text-muted)' }}
                    onMouseEnter={() => setDescription(CASE_DESCRIPTIONS[c])}
                    onMouseLeave={() => setDescription(null)}
                  >
                    {CASE_LABELS[c]}
                  </td>
                  {(
                    [
                      ['sg', sgForm],
                      ['pl', plForm],
                    ] as [NumKey, typeof sgForm][]
                  ).map(([numKey, form]) => {
                    const article = !showEndings ? getArticle(c, numKey, paradigm.gender) : null;
                    return (
                      <td
                        key={numKey}
                        className="px-4 py-2 text-center font-greek text-base cursor-default rounded transition-colors"
                        style={{ color: 'var(--color-greek)' }}
                        onMouseEnter={() => handleCell(c, numKey)}
                        onMouseLeave={() => setDescription(null)}
                        onClick={() => handleCell(c, numKey)}
                      >
                        {showEndings ? (
                          form.ending
                        ) : (
                          <>
                            {article && (
                              <span
                                style={{ color: 'var(--color-text-muted)', marginRight: '0.2em' }}
                              >
                                {article}
                              </span>
                            )}
                            {form.full}
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="px-3 pb-3 pt-1" style={{ background: 'var(--color-bg-card)' }}>
        <DescriptionBar text={description} />
      </div>
    </div>
  );
}
