// SheetDragPanel under reduced motion (the global setup mock): a plain
// panel, never draggable, no grab handle.
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SheetDragPanel } from './SheetDragPanel';

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  })),
});

describe('SheetDragPanel (reduced motion)', () => {
  it('renders a plain panel with no drag, no handle and no transform', () => {
    const { container } = render(<SheetDragPanel onDismiss={vi.fn()} className="panel"><p>Body</p></SheetDragPanel>);
    expect(container.querySelector('[data-motion="drag-y"]')).not.toBeInTheDocument();
    expect(container.querySelector('.panel')).toBeInTheDocument();
    for (const el of container.querySelectorAll('*')) {
      expect((el as HTMLElement).style.transform).toBe('');
    }
  });
});
