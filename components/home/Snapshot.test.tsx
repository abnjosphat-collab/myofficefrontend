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
  it('opens the Due items view on the matching screen: overdue for PPE due, expiring soon for PPE near due', () => {
    render(<Snapshot stats={stats({})} loading={false} />);
    expect(hrefOf('PPE due')).toBe('/ppe?view=due&standing=overdue');
    expect(hrefOf('PPE near due')).toBe('/ppe?view=due&standing=soon');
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
