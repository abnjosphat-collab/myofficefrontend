// components/app-shell/ShellSidebar.test.tsx — the sidebar never promotes,
// reorders, or hides destinations: the current page stays in its lists with
// the active fill, Recent collapses, and category states persist per device.
// Standby stands next to Shifts under Time & Attendance.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShellSidebar } from './ShellSidebar';
import { CATEGORIES } from './modules';
import { mergeFavoriteHrefs } from './useAppShellState';
import { Clock, Sun, TooltipProvider } from '@/components/ui-system';

let pathname = '/shifts';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

beforeEach(() => {
  window.localStorage.clear();
  pathname = '/shifts';
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }),
  });
});
afterEach(() => { window.localStorage.clear(); });

const shifts = { icon: Sun, title: 'Shifts', description: '', href: '/shifts' };
const standby = { icon: Clock, title: 'Standby', description: '', href: '/standby' };
const leaves = { icon: Clock, title: 'Leaves', description: '', href: '/leaves' };
const maintenance = { icon: Clock, title: 'Maintenance', description: '', href: '/maintenance' };
const categories = [
  { id: 'time', title: 'Time & Attendance', description: '', icon: Clock, modules: [leaves, shifts, standby] },
  { id: 'operations', title: 'Operations & Maintenance', description: '', icon: Clock, modules: [maintenance] },
];
const base = {
  open: false, onOpenChange: () => {}, collapsed: false, onToggleCollapsed: () => {},
  favoriteModules: [], recentModules: [], onToggleFavorite: () => {}, visibleCategories: categories,
};

describe('ShellSidebar Tools removal (owner, 16 Dec 2026; links removed 20 Dec 2026)', () => {
  it('the Tools module is out of the sidebar catalogue (route itself stays by URL)', () => {
    const tools = CATEGORIES.flatMap(c => c.modules).find(m => m.href === '/tools');
    expect(tools).toBeUndefined();
  });

  it('saved favourites lose the Tools pin and nothing is auto-seeded back', () => {
    expect(mergeFavoriteHrefs(['/tools', '/employees', '/portable-tools', '/ppe'])).toEqual(['/employees', '/ppe']);
    expect(mergeFavoriteHrefs(['/employees'])).toEqual(['/employees']);
  });
});

describe('CMMS cutover navigation (legacy Maintenance/Equipment hidden, routes kept)', () => {
  it('flags Maintenance and Equipment hidden while keeping their catalogue entries', () => {
    const all = CATEGORIES.flatMap(c => c.modules);
    const maintenance = all.find(m => m.href === '/maintenance' && m.title === 'Maintenance');
    const equipment = all.find(m => m.href === '/equipment');
    expect(maintenance?.hidden).toBe(true);
    expect(equipment?.hidden).toBe(true);
  });

  it('carries Work orders and PM templates once each in the visible CMMS group', () => {
    const cmms = CATEGORIES.find(c => c.id === 'cmms');
    const visible = (cmms?.modules ?? []).filter(m => !m.hidden);
    expect(visible.map(m => m.href)).toEqual([
      '/cmms/assets', '/maintenance', '/cmms/scheduled-work-orders',
      '/cmms/parts', '/cmms/contacts', '/cmms/assignments',
    ]);
    expect(visible.map(m => m.title)).toEqual(['Assets', 'Work orders', 'PM templates', 'Parts', 'Contacts', 'Assignments']);
    const maintenanceHrefs = CATEGORIES.flatMap(c => c.modules).filter(m => m.href === '/maintenance' && !m.hidden);
    expect(maintenanceHrefs).toHaveLength(1);
  });

  it('saved favourites lose the Maintenance and Equipment pins', () => {
    expect(mergeFavoriteHrefs(['/maintenance', '/employees', '/equipment', '/ppe']))
      .toEqual(['/employees', '/ppe']);
  });
});

describe('ShellSidebar', () => {
  it('stands Standby next to Shifts under Time & Attendance', () => {
    pathname = '/standby';
    render(<ShellSidebar {...base} visibleCategories={CATEGORIES} />);
    expect(screen.getByRole('button', { name: 'Time & Attendance' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Standby' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Operations & Maintenance' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps the current page in its lists with a static brand header', () => {
    render(<ShellSidebar {...base} favoriteModules={[{ module: shifts }]} recentModules={[shifts]} />);
    expect(screen.getByRole('link', { name: 'MyOffice home' })).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'Shifts' });
    expect(links).toHaveLength(3);
    for (const link of links) expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('collapses Recent and remembers it across remounts', async () => {
    const user = userEvent.setup();
    const first = render(<ShellSidebar {...base} recentModules={[leaves]} />);
    expect(screen.getByRole('button', { name: 'Recent' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: 'Recent' }));
    expect(screen.getByRole('button', { name: 'Recent' })).toHaveAttribute('aria-expanded', 'false');
    first.unmount();

    render(<ShellSidebar {...base} recentModules={[leaves]} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Recent' })).toHaveAttribute('aria-expanded', 'false'));
  });

  it('remembers a collapsed category even when it holds the current page', async () => {
    const user = userEvent.setup();
    const first = render(<ShellSidebar {...base} />);
    const group = () => screen.getByRole('button', { name: 'Time & Attendance' });
    expect(group()).toHaveAttribute('aria-expanded', 'true');
    await user.click(group());
    expect(group()).toHaveAttribute('aria-expanded', 'false');
    first.unmount();

    render(<ShellSidebar {...base} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Time & Attendance' })).toHaveAttribute('aria-expanded', 'false'));
  });

  it('renders the rail with Home, favourites and an expander when collapsed', () => {
    render(<TooltipProvider><ShellSidebar {...base} collapsed favoriteModules={[{ module: shifts }]} /></TooltipProvider>);
    expect(screen.getByRole('button', { name: 'All modules' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Shifts' })).toBeInTheDocument();
  });

  it('pins the search above the destinations, and hides it on the collapsed rail', () => {
    const search = <input aria-label="Search modules and pages" />;
    const full = render(<ShellSidebar {...base} search={search} />);
    expect(screen.getByRole('textbox', { name: 'Search modules and pages' })).toBeInTheDocument();
    full.unmount();
    render(<TooltipProvider><ShellSidebar {...base} collapsed search={search} /></TooltipProvider>);
    expect(screen.queryByRole('textbox', { name: 'Search modules and pages' })).not.toBeInTheDocument();
  });

  it('offers a search button on the collapsed rail that expands back to the field', async () => {
    const user = userEvent.setup();
    const onSearchExpand = vi.fn();
    render(<TooltipProvider><ShellSidebar {...base} collapsed search={<input aria-label="Search modules and pages" />} onSearchExpand={onSearchExpand} /></TooltipProvider>);
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(onSearchExpand).toHaveBeenCalledTimes(1);
  });
});
