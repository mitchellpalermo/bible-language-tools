import { sourceProblems } from '@tools/shared/sources';
import { describe, expect, it } from 'vitest';
import { sources } from './sources';

describe('sources', () => {
  it('are complete, with https links and no repeats', () => {
    expect(sourceProblems(sources)).toEqual([]);
  });

  it('credit every text and data source with a license', () => {
    for (const s of sources.filter((x) => x.group === 'text' || x.group === 'fonts')) {
      expect(s.license, s.name).not.toBeNull();
    }
  });
});
