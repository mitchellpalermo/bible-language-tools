import { useState } from 'react';
import { type EimiColumn, eimiColumns, eimiLookAlikes, eimiOtherForms } from '../../data/eimi';
import { PERSON_FULL_LABELS, PERSON_LABELS, PERSONS, type PersonNum } from '../../data/grammar';
import DescriptionBar from './DescriptionBar';
import ParadigmHeading from './ParadigmHeading';
import SectionHeading from './SectionHeading';

const MUTED = { color: 'var(--color-text-muted)' };
const CARD_BORDER = { border: '1px solid #e5e7eb' };
const rowBackground = (i: number) => (i % 2 === 0 ? 'var(--color-bg-card)' : 'rgba(30,58,95,0.03)');

/** Each mood once, with how many tense columns sit under it. */
const MOOD_SPANS = eimiColumns.reduce<{ mood: EimiColumn['mood']; span: number }[]>((spans, c) => {
  const last = spans.at(-1);
  if (last?.mood === c.mood) last.span += 1;
  else spans.push({ mood: c.mood, span: 1 });
  return spans;
}, []);

/** A rule marks where one mood ends and the next begins. */
const startsMood = (i: number) => i === 0 || eimiColumns[i - 1].mood !== eimiColumns[i].mood;
const moodRule = (i: number) => (startsMood(i) ? { borderLeft: '1px solid #e5e7eb' } : undefined);

function describe(column: EimiColumn, person: PersonNum): string {
  const alternate = column.alternates?.[person];
  const parse = `${column.tense} ${column.mood} — ${PERSON_FULL_LABELS[person]}`;
  return alternate ? `${parse} (also spelled ${alternate})` : parse;
}

/** Every tense and mood of εἰμί on one screen: nothing to select or open. */
function EimiGrid() {
  const [description, setDescription] = useState<string | null>(null);

  return (
    <div className="rounded-xl overflow-hidden shadow-sm" style={CARD_BORDER}>
      <div className="px-4 py-2.5" style={{ background: 'var(--color-primary)' }}>
        <span className="text-sm font-semibold text-white">
          <span className="font-greek">εἰμί</span> in every tense
        </span>
      </div>
      <div className="overflow-x-auto" style={{ background: 'var(--color-bg-card)' }}>
        <table className="w-full text-center" aria-label="εἰμί in every tense and mood">
          <thead>
            <tr style={{ background: 'rgba(30,58,95,0.06)' }}>
              <td />
              {MOOD_SPANS.map(({ mood, span }) => (
                <th
                  key={mood}
                  colSpan={span}
                  scope="colgroup"
                  className="px-0.5 sm:px-1 py-2 text-[10px] sm:text-xs font-semibold"
                  style={{ ...MUTED, borderLeft: '1px solid #e5e7eb' }}
                >
                  {mood}
                </th>
              ))}
            </tr>
            <tr style={{ background: 'rgba(30,58,95,0.03)' }}>
              <td />
              {eimiColumns.map((c, i) => (
                <th
                  key={c.id}
                  scope="col"
                  className="px-0.5 sm:px-1 py-1.5 text-[11px] sm:text-xs font-semibold align-top"
                  style={{ color: 'var(--color-text)', ...moodRule(i) }}
                >
                  {c.tense}
                  <span className="block font-normal" style={MUTED}>
                    {c.gloss}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERSONS.map((p, row) => (
              <tr key={p} style={{ background: rowBackground(row) }}>
                <th
                  scope="row"
                  className="px-1 sm:px-4 py-2 text-left text-xs font-medium whitespace-nowrap"
                  style={MUTED}
                >
                  {PERSON_LABELS[p]}
                </th>
                {eimiColumns.map((c, i) => {
                  const form = c.forms[p];
                  if (!form) {
                    return (
                      <td key={c.id} className="px-1 py-2" style={{ ...MUTED, ...moodRule(i) }}>
                        —
                      </td>
                    );
                  }
                  const alternate = c.alternates?.[p];
                  return (
                    <td
                      key={c.id}
                      className="px-0.5 sm:px-1 py-2 font-greek text-sm sm:text-lg cursor-default whitespace-nowrap"
                      style={{ color: 'var(--color-greek)', ...moodRule(i) }}
                      onMouseEnter={() => setDescription(describe(c, p))}
                      onMouseLeave={() => setDescription(null)}
                      onClick={() => setDescription(describe(c, p))}
                    >
                      {form}
                      {alternate && (
                        <span className="block text-xs sm:text-sm" style={MUTED}>
                          {alternate}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-3 pb-3 pt-1" style={{ background: 'var(--color-bg-card)' }}>
        <DescriptionBar text={description} />
      </div>
    </div>
  );
}

export default function EimiSection() {
  return (
    <section className="mb-16">
      <SectionHeading id="eimi">
        <span className="font-greek">εἰμί</span> — I am
      </SectionHeading>
      <p className="text-sm mb-6" style={MUTED}>
        The most common verb in the New Testament, and an irregular one. It has no aorist or
        perfect, so these are all its tenses. A smaller form under another is a second spelling the
        New Testament also uses.
      </p>

      <EimiGrid />

      <div className="mt-8 grid md:grid-cols-2 gap-6 items-start">
        <div>
          <ParadigmHeading>Infinitives, participle, optative</ParadigmHeading>
          <div className="rounded-xl overflow-hidden shadow-sm" style={CARD_BORDER}>
            <table className="w-full text-sm" style={{ background: 'var(--color-bg-card)' }}>
              <tbody>
                {eimiOtherForms.map(({ label, form, gloss }, i) => (
                  <tr key={label} style={{ background: rowBackground(i) }}>
                    <th
                      scope="row"
                      className="px-4 py-2 text-left text-xs font-normal"
                      style={MUTED}
                    >
                      {label}
                    </th>
                    <td className="px-4 py-2">
                      <span
                        className="font-greek text-base"
                        style={{ color: 'var(--color-greek)' }}
                      >
                        {form}
                      </span>
                      <span className="block text-xs" style={MUTED}>
                        {gloss}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <ParadigmHeading>Easy to confuse</ParadigmHeading>
          <div
            className="rounded-xl p-4 shadow-sm text-sm"
            style={{ ...CARD_BORDER, background: 'var(--color-bg-card)' }}
          >
            <p className="mb-3">
              <span className="font-greek" style={{ color: 'var(--color-greek)' }}>
                ἦτε
              </span>{' '}
              is both imperfect (you were) and subjunctive (you may be). Look for{' '}
              <span className="font-greek">ἵνα</span> or <span className="font-greek">ἐάν</span>{' '}
              nearby: they point to the subjunctive.
            </p>
            <ul className="space-y-2">
              {eimiLookAlikes.map(({ forms }) => (
                <li key={forms[0].form} className="flex flex-wrap gap-x-4 gap-y-1">
                  {forms.map(({ form, meaning }) => (
                    <span key={form}>
                      <span
                        className="font-greek text-base"
                        style={{ color: 'var(--color-greek)' }}
                      >
                        {form}
                      </span>{' '}
                      <span className="text-xs" style={MUTED}>
                        {meaning}
                      </span>
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
