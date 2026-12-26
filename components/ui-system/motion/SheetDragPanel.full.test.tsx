// SheetDragPanel with full motion (real framer module, OS not asking):
// draggable from the handle on coarse pointers, plain on fine ones.
// Separate file: framer's OS-preference listener is a module singleton.
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('framer-motion', async (importOriginal) => {
  return await importOriginal<typeof import('framer-motion')>();
});

import { SheetDragPanel } from './SheetDragPanel';

const matchMediaFor = (coarse: boolean) =>
  vi.fn().mockImplementation((query: string) => ({
    matches: coarse && query.includes('pointer: coarse'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));

describe('SheetDragPanel (full motion)', () => {
  it('is draggable from the grab handle on coarse pointers', () => {
    Object.defineProperty(window, 'matchMedia', { writable: true, value: matchMediaFor(true) });
    const { container } = render(<SheetDragPanel onDismiss={vi.fn()}><p>Body</p></SheetDragPanel>);
    const panel = container.querySelector('[data-motion="drag-y"]');
    expect(panel).toBeInTheDocument();
    expect(panel?.querySelector('.cursor-grab')).toBeInTheDocument();
  });

  it('is plain on fine pointers', () => {
    Object.defineProperty(window, 'matchMedia', { writable: true, value: matchMediaFor(false) });
    const { container } = render(<SheetDragPanel onDismiss={vi.fn()} className="panel"><p>Body</p></SheetDragPanel>);
    expect(container.querySelector('[data-motion="drag-y"]')).not.toBeInTheDocument();
    expect(container.querySelector('.panel')).toBeInTheDocument();
  });
});
