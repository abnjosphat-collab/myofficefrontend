import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ModuleBrowser } from './ModuleBrowser';
import type { Category } from '@/components/app-shell/modules';

const StubIcon = () => null;
const actions = {
  favorites: new Set<string>(), onToggleFavorite: vi.fn(), onQuickView: vi.fn(),
  selectMode: false, selected: new Set<string>(), onToggleSelected: vi.fn(),
};
const categories: Category[] = [{
  id: 'hr', title: 'HR', description: '', icon: StubIcon,
  modules: [{ icon: StubIcon, title: 'Artisan Timesheets', description: 'Formal monthly timesheets', href: '/artisan-timesheets' }],
}];

describe('ModuleBrowser highlight', () => {
  beforeEach(() => localStorage.clear());
  it('marks matched words in titles and descriptions', () => {
    render(<ModuleBrowser categories={categories} view="grid" actions={actions} highlight={['artisan', 'timesheets']} />);
    const marks = screen.getAllByText((_, el) => el?.tagName === 'MARK');
    expect(marks.map(mark => mark.textContent)).toEqual(['Artisan', 'Timesheets', 'timesheets']);
  });

  it('renders plain text without highlight words', () => {
    const { container } = render(<ModuleBrowser categories={categories} view="grid" actions={actions} />);
    expect(container.querySelector('mark')).toBeNull();
    expect(screen.getByText('Artisan Timesheets')).toBeInTheDocument();
  });

  it('folds a category from its heading and unfolds it again', async () => {
    const user = userEvent.setup();
    render(<ModuleBrowser categories={categories} view="list" actions={actions} />);
    const toggle = screen.getByRole('button', { name: /HR/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Artisan Timesheets')).toBeNull();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Artisan Timesheets')).toBeInTheDocument();
  });

  it('collapses and expands every category at once', async () => {
    const user = userEvent.setup();
    const two: Category[] = [
      ...categories,
      { id: 'ops', title: 'Operations', description: '', icon: StubIcon, modules: [{ icon: StubIcon, title: 'Equipment', description: '', href: '/equipment' }] },
    ];
    const { rerender } = render(<ModuleBrowser categories={two} view="grid" actions={actions} />);
    await user.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(screen.queryByText('Artisan Timesheets')).toBeNull();
    expect(screen.queryByText('Equipment')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(screen.getByText('Artisan Timesheets')).toBeInTheDocument();
    expect(screen.getByText('Equipment')).toBeInTheDocument();
    // While searching the control steps aside (everything is forced open).
    rerender(<ModuleBrowser categories={two} view="grid" actions={actions} highlight={['artisan']} />);
    expect(screen.queryByRole('button', { name: 'Collapse all' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Expand all' })).toBeNull();
  });

  it('remembers a folded category across remounts, but search reopens it', async () => {
    const user = userEvent.setup();
    const first = render(<ModuleBrowser categories={categories} view="grid" actions={actions} />);
    await user.click(screen.getByRole('button', { name: /HR/ }));
    expect(screen.queryByText('Artisan Timesheets')).toBeNull();
    first.unmount();
    const second = render(<ModuleBrowser categories={categories} view="grid" actions={actions} />);
    expect(screen.queryByText('Artisan Timesheets')).toBeNull();
    second.rerender(<ModuleBrowser categories={categories} view="grid" actions={actions} highlight={['artisan']} />);
    expect(screen.getByRole('link', { name: /ArtisanTimesheets/ })).toBeInTheDocument();
  });
});
