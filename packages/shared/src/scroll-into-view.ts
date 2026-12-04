// Bring an element fully into view, but only when it is not already (#295).
//
// The flashcard pages call this on the answer row when a card is revealed: on
// a phone the row sits below the fold, and every card would otherwise need a
// scroll before it can be answered. A row already on screen is left alone, so
// a page that fits never moves.

/** The height of what is visible: the visual viewport where there is one. */
function viewportHeight(win: Window): number {
  return win.visualViewport?.height ?? win.innerHeight;
}

/** Whether the whole of `rect` is inside a viewport `height` pixels tall. */
export function isFullyInView(rect: { top: number; bottom: number }, height: number): boolean {
  return rect.top >= 0 && rect.bottom <= height;
}

/**
 * Scroll `el` just far enough to show all of it (`block: 'nearest'`), unless
 * it is already in view. Smooth unless the student asked for reduced motion.
 * Returns whether it scrolled. Does nothing where there is no layout to scroll
 * (a test DOM without `scrollIntoView`).
 */
export function scrollIntoViewIfNeeded(el: Element, win: Window = window): boolean {
  if (typeof el.scrollIntoView !== 'function') return false;
  if (isFullyInView(el.getBoundingClientRect(), viewportHeight(win))) return false;
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  el.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  return true;
}
