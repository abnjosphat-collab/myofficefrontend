// RouteFade.test.tsx — the page-to-page fade: keyed by pathname (a query-only
// change keeps the page mounted), bare children under reduced motion and on
// the frozen /tools surface.
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ pathname: '/leaves', reduced: false }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));
vi.mock('./useMotionSafe', () => ({ useIsReducedMotion: () => nav.reduced }));

import { RouteFade } from './RouteFade';

function Probe() {
  const [count, setCount] = useState(0);
  return (
    <button type="button" onClick={() => setCount(c => c + 1)}>
      count {count}
    </button>
  );
}

describe('RouteFade', () => {
  it('renders bare children under reduced motion', () => {
    nav.reduced = true;
    nav.pathname = '/leaves';
    const { container } = render(<RouteFade><Probe /></RouteFade>);
    expect(container.firstElementChild?.tagName).toBe('BUTTON');
    nav.reduced = false;
  });

  it('renders bare children on /tools', () => {
    nav.reduced = false;
    nav.pathname = '/tools/inventory';
    const { container } = render(<RouteFade><Probe /></RouteFade>);
    expect(container.firstElementChild?.tagName).toBe('BUTTON');
  });

  it('wraps children in a fading div on normal routes', () => {
    nav.pathname = '/overtime';
    const { container } = render(<RouteFade><Probe /></RouteFade>);
    expect(container.firstElementChild?.tagName).toBe('DIV');
    expect(screen.getByRole('button', { name: 'count 0' })).toBeInTheDocument();
  });

  it('remounts on pathname change but not on a query-only rerender', async () => {
    const user = userEvent.setup();
    nav.pathname = '/leaves';
    const { rerender } = render(<RouteFade><Probe /></RouteFade>);
    await user.click(screen.getByRole('button', { name: 'count 0' }));
    expect(screen.getByRole('button', { name: 'count 1' })).toBeInTheDocument();
    // Query-only change: same pathname, state survives.
    rerender(<RouteFade><Probe /></RouteFade>);
    expect(screen.getByRole('button', { name: 'count 1' })).toBeInTheDocument();
    // New pathname: fresh mount (the fade plays), state resets.
    nav.pathname = '/overtime';
    rerender(<RouteFade><Probe /></RouteFade>);
    expect(screen.getByRole('button', { name: 'count 0' })).toBeInTheDocument();
  });
});
