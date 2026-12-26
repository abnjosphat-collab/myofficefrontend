// Skeleton: the one inline loading block. Its pulse runs on the shared
// loading token (tokens.css), not Tailwind's default, so region loading
// (LoadingPulse) and inline loading share one timing language. Reduced
// motion is the global tokens.css rule (browser-verified in the harness).
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Skeleton } from './Skeleton';

describe('Skeleton', () => {
  it('pulses on the shared loading duration token', () => {
    const { container } = render(<Skeleton className="h-9 w-16" />);
    const el = container.querySelector('span');
    expect(el?.className).toContain('animate-pulse');
    expect(el?.className).toContain('[animation-duration:var(--mo-loading-pulse-duration)]');
    expect(el?.className).toContain('h-9 w-16');
  });
});
