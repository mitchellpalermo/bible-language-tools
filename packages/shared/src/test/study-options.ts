// Test helper: open the Study options panel (#295), where the flashcard pages
// keep direction, Flip / Type, the card-face switches, the frequency and the
// filters. Idempotent, so a test can call it before every use of a setting,
// including after the page has been through an empty state and back.

import { fireEvent, screen } from '@testing-library/react';

export function openStudyOptions(): void {
  const button = screen.getByRole('button', { name: /^Study options/ });
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button);
}

/** Close it again, for a test that then reads the card and not the chips. */
export function closeStudyOptions(): void {
  const button = screen.getByRole('button', { name: /^Study options/ });
  if (button.getAttribute('aria-expanded') === 'true') fireEvent.click(button);
}
