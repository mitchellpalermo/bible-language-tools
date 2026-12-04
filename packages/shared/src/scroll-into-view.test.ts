import { render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ScrollIntoView from './components/ScrollIntoView';
import { isFullyInView, scrollIntoViewIfNeeded } from './scroll-into-view';

/** An element at a given place on screen, with a scrollIntoView to watch. */
function placed(top: number, bottom: number) {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ top, bottom }) as DOMRect;
  el.scrollIntoView = vi.fn();
  return el;
}

/** A window of a given height, with or without a visual viewport and reduced motion. */
function fakeWindow({
  innerHeight = 664,
  visual,
  reduced = false,
}: {
  innerHeight?: number;
  visual?: number;
  reduced?: boolean;
} = {}) {
  return {
    innerHeight,
    visualViewport: visual === undefined ? null : { height: visual },
    matchMedia: () => ({ matches: reduced }),
  } as unknown as Window;
}

describe('isFullyInView', () => {
  it('is true only when the top and bottom are both on screen', () => {
    expect(isFullyInView({ top: 0, bottom: 664 }, 664)).toBe(true);
    expect(isFullyInView({ top: 600, bottom: 665 }, 664)).toBe(false);
    expect(isFullyInView({ top: -1, bottom: 60 }, 664)).toBe(false);
  });
});

describe('scrollIntoViewIfNeeded', () => {
  it('leaves an element that is already on screen alone', () => {
    const el = placed(500, 560);
    expect(scrollIntoViewIfNeeded(el, fakeWindow())).toBe(false);
    expect(el.scrollIntoView).not.toHaveBeenCalled();
  });

  it('scrolls the least it can to show an element below the fold', () => {
    const el = placed(900, 960);
    expect(scrollIntoViewIfNeeded(el, fakeWindow())).toBe(true);
    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
  });

  it('jumps rather than glides when the student asked for reduced motion', () => {
    const el = placed(900, 960);
    scrollIntoViewIfNeeded(el, fakeWindow({ reduced: true }));
    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' });
  });

  it('measures against the visual viewport where there is one', () => {
    // A phone's browser bar can cover the bottom of the layout viewport.
    const el = placed(560, 620);
    expect(scrollIntoViewIfNeeded(el, fakeWindow({ innerHeight: 664, visual: 600 }))).toBe(true);
  });

  it('does nothing where there is no scrollIntoView', () => {
    const el = placed(900, 960) as Partial<HTMLElement>;
    el.scrollIntoView = undefined;
    expect(scrollIntoViewIfNeeded(el as Element, fakeWindow())).toBe(false);
  });
});

describe('<ScrollIntoView>', () => {
  const original = HTMLElement.prototype.scrollIntoView;
  afterEach(() => {
    vi.restoreAllMocks();
    HTMLElement.prototype.scrollIntoView = original;
  });

  it('brings what it wraps into view when it mounts', () => {
    const scroll = vi.fn();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 2000,
      bottom: 2060,
    } as DOMRect);
    HTMLElement.prototype.scrollIntoView = scroll;
    const { getByText } = render(createElement(ScrollIntoView, null, 'Again'));
    expect(getByText('Again')).toBeTruthy();
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});
