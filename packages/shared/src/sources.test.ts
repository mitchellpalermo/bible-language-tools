import { describe, expect, it } from 'vitest';
import { LICENSES, type Source, sourceProblems, sourcesIn } from './sources';

const ok: Source = {
  group: 'text',
  name: 'A text',
  url: 'https://example.org/text',
  use: 'The reader.',
  credit: 'Credit line.',
  license: LICENSES.ccBy4,
};

describe('sourceProblems', () => {
  it('accepts a good list', () => {
    expect(sourceProblems([ok, { ...ok, name: 'Another', group: 'fonts', license: null }])).toEqual(
      [],
    );
  });

  it('refuses a repeated name', () => {
    expect(sourceProblems([ok, ok])).toEqual(['A text is listed twice']);
  });

  it('refuses a url that is not https', () => {
    expect(sourceProblems([{ ...ok, url: 'http://example.org' }])).toHaveLength(1);
    expect(sourceProblems([{ ...ok, license: { name: 'X', url: 'ftp://x' } }])).toHaveLength(1);
  });

  it('refuses an empty use or credit', () => {
    expect(sourceProblems([{ ...ok, use: ' ', credit: '' }])).toHaveLength(2);
    expect(sourceProblems([{ ...ok, name: '' }])).toEqual(['(unnamed): name is empty']);
  });
});

describe('sourcesIn', () => {
  it('keeps list order within a group', () => {
    const b = { ...ok, name: 'B' };
    const font = { ...ok, name: 'F', group: 'fonts' as const };
    expect(sourcesIn([ok, font, b], 'text').map((s) => s.name)).toEqual(['A text', 'B']);
  });
});
