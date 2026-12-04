// A wrapper that brings its contents into view when it mounts (#295).
//
// Both flashcard pages wrap the answer row in it. The row mounts when a card is
// revealed and unmounts on the next card, so mounting is exactly "a card was
// revealed". Nothing moves when the row is already on screen.

import { type ReactNode, useEffect, useRef } from 'react';
import { scrollIntoViewIfNeeded } from '../scroll-into-view';

export default function ScrollIntoView({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) scrollIntoViewIfNeeded(ref.current);
  }, []);
  // The margin leaves a little room below the row, and keeps a fractional
  // layout from stopping the scroll a part of a pixel short.
  return (
    <div ref={ref} style={{ scrollMarginBottom: '0.75rem', scrollMarginTop: '0.75rem' }}>
      {children}
    </div>
  );
}
