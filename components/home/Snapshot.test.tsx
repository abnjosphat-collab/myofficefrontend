import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Snapshot } from './Snapshot';
import type { DashboardStats } from '@/components/app-shell';

const stats = (patch: Partial<DashboardStats>): DashboardStats => ({
  approvalsAsked: true,
  pendingOvertime: 2,
  pendingLeave: 1,
  ppeDue: 3,
  ppeNearDue: 4,
  ...patch,
} as DashboardStats);

const hrefOf = (label: string) => screen.getByText(label).closest('a')?.getAttribute('href');

describe('Snapshot PPE tiles', () => {
  it('opens the Due items view on the matching screen: overdue for Expired, expiring soon for Expiring soon', () => {
    render(<Snapshot stats={stats({})} loading={false} />);
    expect(hrefOf('Expired')).toBe('/ppe?view=due&standing=overdue');
    expect(hrefOf('Expiring soon')).toBe('/ppe?view=due&standing=soon');
  });

  it('groups both PPE figures under one PPE card', () => {
    render(<Snapshot stats={stats({})} loading={false} />);
    expect(screen.getByText('PPE', { exact: true })).toBeInTheDocument();
    // Both briefs sit side by side inside the one PPE card, with plain status labels.
    const ppeCard = screen.getByText('PPE', { exact: true }).closest('li');
    expect(ppeCard).not.toBeNull();
    expect(ppeCard?.contains(screen.getByText('Expired').closest('a'))).toBe(true);
    expect(ppeCard?.contains(screen.getByText('Expiring soon').closest('a'))).toBe(true);
    expect(ppeCard?.textContent).toContain('3');
    expect(ppeCard?.textContent).toContain('4');
    expect(ppeCard?.textContent).not.toContain('Already expired');
    expect(ppeCard?.textContent).not.toContain('PPE due');
    // Exactly one helmet: the heading icon plus one chevron per brief link (3 svgs in the card),
    // asserted by count only, never by glyph path data.
    expect(ppeCard?.querySelectorAll('svg')).toHaveLength(3);
  });

  it('keeps the approval tiles on their filtered lists, behind the manager gate', () => {
    render(<Snapshot stats={stats({})} loading={false} />);
    expect(hrefOf('Overtime waiting')).toBe('/overtime?status=pending');
    expect(hrefOf('Leave waiting')).toBe('/leaves?status=pending');
  });

  it('hides the approval tiles when approvals were not asked, and shows No data (never zero) for unanswered figures', () => {
    render(<Snapshot stats={stats({ approvalsAsked: false, ppeDue: null })} loading={false} />);
    expect(screen.queryByText('Overtime waiting')).toBeNull();
    expect(screen.getByText('No data')).toBeInTheDocument();
  });
});
