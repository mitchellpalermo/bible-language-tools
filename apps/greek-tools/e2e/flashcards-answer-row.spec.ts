import { expect, type Page, test } from '@playwright/test';

// The answer row is on screen once a card is revealed (#295), on a phone and a
// laptop: the study settings are folded behind "Study options", and the row is
// scrolled into view on reveal when the page is still too tall for it. Checked
// on /flashcards with the whole vocabulary and with a textbook deck, and on a
// focus passage's Vocab tab, which draws the same controls.

const VIEWPORTS = [
  { name: 'phone', width: 390, height: 664 },
  { name: 'laptop', width: 1280, height: 720 },
];

const PASSAGE = {
  id: 'gal2e2e1',
  book: 'GAL',
  startChapter: 2,
  startVerse: 11,
  endChapter: 2,
  endVerse: 21,
  createdAt: '2026-11-01T00:00:00.000Z',
};

const options = (page: Page) => page.getByRole('button', { name: /^Study options/ });

/** Reveal the card and check the whole SRS answer row is inside the viewport. */
async function revealAndCheck(page: Page) {
  await expect(page.getByText(/^Due:/)).toBeVisible();
  await page.keyboard.press('Space');
  for (const grade of ['Again', 'Hard', 'Good', 'Easy']) {
    await expect(page.getByRole('button', { name: new RegExp(`^${grade}`) })).toBeInViewport({
      ratio: 1,
    });
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`the answer row after reveal, ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('/flashcards, the whole vocabulary', async ({ page }) => {
      await page.goto('/flashcards');
      await expect(options(page)).toHaveAttribute('aria-expanded', 'false');
      await revealAndCheck(page);
    });

    test('/flashcards, a textbook deck', async ({ page }) => {
      await page.goto('/flashcards');
      await page.getByRole('button', { name: /^Beginning with NT Greek\s*\(/ }).click();
      await revealAndCheck(page);
    });

    test("a focus passage's Vocab tab", async ({ page }) => {
      await page.addInitScript((passage) => {
        localStorage.setItem('greek-tools-focus-passages-v1', JSON.stringify([passage]));
      }, PASSAGE);
      await page.goto(`/focus/${PASSAGE.id}?tab=vocab`);
      await revealAndCheck(page);
    });
  });
}

test.describe('Study options', () => {
  test('says what is set, and opens to the settings', async ({ page }) => {
    await page.goto('/flashcards');
    await expect(options(page)).toContainText('Greek → English · Flip · Top 100');
    await options(page).click();
    await page.getByRole('button', { name: 'English → Greek' }).click();
    await expect(options(page)).toContainText('English → Greek · Flip · Top 100');
  });

  test('Space still flips the card after a setting is clicked', async ({ page }) => {
    await page.goto('/flashcards');
    await options(page).click();
    await page.getByRole('switch', { name: 'Part of speech' }).click();
    await page.keyboard.press('Space');
    await expect(page.getByRole('button', { name: /^Again/ })).toBeVisible();
  });

  test('opens from the keyboard and closes on Escape', async ({ page }) => {
    await page.goto('/flashcards');
    await expect(page.getByText(/^Due:/)).toBeVisible();
    await options(page).focus();
    await page.keyboard.press('Enter');
    await expect(options(page)).toHaveAttribute('aria-expanded', 'true');
    // Enter opened the panel; it did not flip the card.
    await expect(page.getByRole('button', { name: /^Again/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(options(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(options(page)).toBeFocused();
  });
});
