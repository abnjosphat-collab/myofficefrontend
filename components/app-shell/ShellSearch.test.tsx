// components/app-shell/ShellSearch.test.tsx — entity groups (owner Q1 phase 2):
// people/equipment/documents from GET /api/search merge under the static
// module matches; a failed lookup leaves static search working.
import { fireEvent, render, screen } from '@testing-library/react';
import { Users } from '@/components/ui-system/foundations/glyphs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const push = vi.fn();

vi.mock('@/lib/apiClient', () => ({ api: { get: (...args: unknown[]) => get(...args) } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import { ShellSearch } from './ShellSearch';

const CATEGORIES = [{
  id: 'core', title: 'Core', description: 'Core modules', icon: Users,
  modules: [{ icon: Users, title: 'Personnel', description: 'People register', href: '/employees', tags: ['people'] }],
}];

function renderSearch(value: string) {
  render(<ShellSearch value={value} onValueChange={() => {}} visibleCategories={CATEGORIES} />);
  fireEvent.focus(screen.getByPlaceholderText('Search modules and pages'));
}

beforeEach(() => { get.mockReset(); push.mockReset(); });

describe('ShellSearch entities', () => {
  it('merges entity groups and routes a person to the register search', async () => {
    get.mockResolvedValue({
      people: [{ id: 7, label: 'Pam Moyo', sublabel: 'C1001 · Fitter', employee_id: 'C1001', designation: 'Fitter', department: 'Engineering', phone: '0772111222' }],
      equipment: [{ id: 3, label: 'Crusher One', sublabel: 'EQ-01 · operational' }],
      documents: [{ id: 'd1', label: 'Crusher manual.pdf', sublabel: 'PDF' }],
    });
    renderSearch('pam');
    expect(await screen.findByText('Pam Moyo')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/api/search?q=pam', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    fireEvent.click(screen.getByText('Pam Moyo'));
    // First click expands the quick view; Open navigates to the register.
    expect(await screen.findByText('0772111222')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open employee page/ }));
    expect(push).toHaveBeenCalledWith('/employees?department=Engineering&q=C1001');
  });

  it('does not call the entity endpoint under two characters', async () => {
    renderSearch('p');
    await new Promise(r => setTimeout(r, 450));
    expect(get).not.toHaveBeenCalled();
  });

  it('links a person into their own department register', async () => {
    get.mockResolvedValue({
      people: [{ id: 9, label: 'Pam Miner', sublabel: 'C9001 · Fitter', department: 'Mining' }],
      equipment: [], documents: [],
    });
    renderSearch('miner');
    fireEvent.click(await screen.findByText('Pam Miner'));
    fireEvent.click(await screen.findByRole('button', { name: /Open employee page/ }));
    expect(push).toHaveBeenCalledWith('/employees?department=Mining&q=Pam%20Miner');
  });

  it('keeps static matches when the entity lookup fails', async () => {
    get.mockRejectedValue(new Error('offline'));
    renderSearch('personnel');
    expect(await screen.findByText('Personnel')).toBeInTheDocument();
  });
});