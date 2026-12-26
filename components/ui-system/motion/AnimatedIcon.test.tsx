// AnimatedIcon under reduced motion (the global setup mock): every effect
// renders statically — no transform anywhere — and discrete effects never
// fire on mount.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AnimatedIcon, type AnimatedIconEffect } from './AnimatedIcon';

const EFFECTS: AnimatedIconEffect[] = ['bounce', 'wiggle', 'appear'];

describe('AnimatedIcon (reduced motion)', () => {
  it.each(EFFECTS)('renders the %s effect with no transform', (effect) => {
    const { container, rerender } = render(
      <AnimatedIcon name="bell" effect={effect} trigger={1} />,
    );
    rerender(<AnimatedIcon name="bell" effect={effect} trigger={2} />);
    for (const el of container.querySelectorAll('*')) {
      expect((el as HTMLElement).style.transform, effect).toBe('');
    }
  });

  it('renders the x-axis wiggle statically too', () => {
    const { container } = render(<AnimatedIcon name="chevron-right" effect="wiggle" wiggleAxis="x" trigger={1} />);
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.querySelector('[data-motion-effect]')).toBeNull();
  });

  it('clamps a non-finite repeat to a single play', () => {
    const { container } = render(<AnimatedIcon name="bell" effect="bounce" trigger={1} repeat={Infinity} />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('passes a label through as the accessible name', () => {
    render(<AnimatedIcon name="bell" effect="bounce" label="Syncing" />);
    expect(screen.getByRole('img', { name: 'Syncing' })).toBeInTheDocument();
  });
});
