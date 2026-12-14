// components/app-shell/useRiseKey.ts — a key that bumps only when a count
// rises: the bell bounces when notices arrive, never when they are read.
'use client';

import { useState } from 'react';

/**
 * Returns a key that starts at 0 and increments whenever `value` grows past
 * its previous high. Falls and first paint never bump it. Feed it to an
 * IconButton `bounceTrigger` (or an AnimatedIcon discrete `trigger`).
 *
 * The comparison runs during render (React's adjust-state-during-render
 * pattern): the previous value is state, so a rise is caught on the render
 * that first sees it, with no effect and no extra paint in between.
 */
export function useRiseKey(value: number): number {
  const [key, setKey] = useState(0);
  const [previous, setPrevious] = useState(value);
  if (value !== previous) {
    setPrevious(value);
    if (value > previous) setKey(k => k + 1);
  }
  return key;
}
