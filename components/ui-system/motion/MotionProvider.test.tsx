// MotionProvider: reducedMotion="user" + the smooth default transition, with
// an opt-in "always" for the gallery's simulated reduce-motion switch, and the
// Settings Motion choice ("Reduce") forcing reduced motion app-wide.
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { setMotionPref } from '@/lib/prefs';

const seen: Array<{ reducedMotion?: string; transition?: unknown }> = [];
vi.mock('framer-motion', async (importOriginal) => {
  const orig = await importOriginal<typeof import('framer-motion')>();
  const Capturing = ({ children, ...rest }: { children: ReactNode }) => {
    seen.push(rest as { reducedMotion?: string });
    const Orig = orig.MotionConfig;
    return <Orig {...rest}>{children}</Orig>;
  };
  return { ...orig, MotionConfig: Capturing };
});

import { MotionProvider } from './MotionProvider';

describe('MotionProvider', () => {
  it('follows the OS with the smooth default', () => {
    seen.length = 0;
    render(<MotionProvider>app</MotionProvider>);
    expect(seen[0].reducedMotion).toBe('user');
    expect(seen[0].transition).toEqual({ type: 'spring', visualDuration: 0.3, bounce: 0 });
  });

  it('forces reduced motion when asked (gallery simulation)', () => {
    seen.length = 0;
    render(<MotionProvider motion="always">preview</MotionProvider>);
    expect(seen[0].reducedMotion).toBe('always');
  });

  afterEach(() => { setMotionPref('auto'); document.documentElement.dataset.moMotion = ''; });

  it('honours the Settings Reduce-motion choice at the root', () => {
    setMotionPref('reduce');
    seen.length = 0;
    render(<MotionProvider>app</MotionProvider>);
    expect(seen[0].reducedMotion).toBe('always');
    expect(document.documentElement.dataset.moMotion).toBe('reduce');
  });

  it('leaves the dataset to the gallery under motion="always"', () => {
    setMotionPref('reduce');
    document.documentElement.dataset.moMotion = '';
    render(<MotionProvider motion="always">preview</MotionProvider>);
    expect(document.documentElement.dataset.moMotion).toBe('');
  });
});
