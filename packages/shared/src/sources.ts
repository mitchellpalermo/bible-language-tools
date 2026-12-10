/**
 * The credits each app owes its sources, drawn by `components/SourcesList.astro`
 * on each app's `/sources` page (Dec 2026).
 *
 * A credit here is what a license asks for, in its words where it names them
 * (OSHB's "Original work of ..."; MorphGNT's citation). Public-domain sources
 * are credited too, as a courtesy, and say so. Each app keeps its own list in
 * `src/data/sources.ts`; its test runs `sourceProblems` over it.
 */

export type SourceGroup = 'text' | 'textbooks' | 'lessons' | 'fonts';

export interface Source {
  group: SourceGroup;
  name: string;
  /** Where the source is, for a reader who wants it. */
  url: string;
  /** What the app uses it for, in a sentence. */
  use: string;
  /** The credit line, as the license or project asks for it. */
  credit: string;
  /** null for a source with no license of its own (a textbook used for facts). */
  license: { name: string; url: string | null } | null;
}

export const SOURCE_GROUPS: { id: SourceGroup; title: string }[] = [
  { id: 'text', title: 'Text and data' },
  { id: 'textbooks', title: 'Textbooks' },
  { id: 'lessons', title: 'Daily lessons' },
  { id: 'fonts', title: 'Fonts' },
];

/** The licenses a credit may name, with their deeds, so a URL cannot drift. */
export const LICENSES = {
  ccBy4: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
  ccBySa3: { name: 'CC BY-SA 3.0', url: 'https://creativecommons.org/licenses/by-sa/3.0/' },
  publicDomain: { name: 'Public domain', url: null },
  ofl: { name: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
} as const;

/** Every problem with a list of sources, as sentences; empty when it is fine. */
export function sourceProblems(sources: Source[]): string[] {
  const problems: string[] = [];
  const names = new Set<string>();
  for (const s of sources) {
    if (names.has(s.name)) problems.push(`${s.name} is listed twice`);
    names.add(s.name);
    if (!/^https:\/\//.test(s.url)) problems.push(`${s.name}: url is not https: ${s.url}`);
    for (const field of ['name', 'use', 'credit'] as const) {
      if (s[field].trim() === '') problems.push(`${s.name || '(unnamed)'}: ${field} is empty`);
    }
    if (s.license?.url && !/^https:\/\//.test(s.license.url)) {
      problems.push(`${s.name}: license url is not https: ${s.license.url}`);
    }
  }
  return problems;
}

/** The sources in one group, in list order. */
export function sourcesIn(sources: Source[], group: SourceGroup): Source[] {
  return sources.filter((s) => s.group === group);
}
