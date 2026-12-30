// app/ppe/budget/BudgetView.test.tsx — the Budget tab renders tiles, the forecast and
// settings sub-tabs, the manager gate, and per-person-per-month recalculation; saving
// and downloads are covered by budgetApi/downloads tests and the route spec.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmProvider } from '@/components/ui-system';
import { BudgetView } from './BudgetView';
import type { BudgetSettings } from './budgetCalc';

vi.mock('./budgetApi', () => ({
  fetchBudget: vi.fn(),
  saveBudget: vi.fn(),
}));

import { fetchBudget } from './budgetApi';

const SETTINGS: BudgetSettings = {
  lines: [
    { key: 'dust_masks', item: 'Dust masks', rule: 'per_working_day', qty_per_person: 1, who: { kind: 'everyone', sections: [], text: '' }, unit_price: 2, buffer_pct: 0 },
  ],
  confirmed: { count: 5, start_month: 1, boilermakers: 0 },
  provisional: { count: 5, start_month: 1, boilermakers: 0 },
  starter_kit: [],
  add_gaps_in_january: false,
  show_provisional: true,
};

const CALENDAR = {
  year: 2027,
  months: [20, 20, 21, 22, 20, 22, 22, 20, 21, 21, 22, 22].map((working_days, i) => ({ month: i + 1, working_days, weeks: 4, holidays: [] as { date: string; name: string }[] })),
  total_working_days: 253,
  total_weeks: 52,
};

const PEOPLE = [
  { employee_id: 'C1', employee_name: 'Ann Alpha', position: 'Fitter', department: 'Engineering', section: 'Mechanical' },
  { employee_id: 'C2', employee_name: 'Bob Beta', position: 'Boilermaker', department: 'Engineering', section: 'Mechanical' },
];

const RECORDS = [
  { id: '1', employee_id: 'C1', employee_name: 'Ann Alpha', position: 'Fitter', department: 'Engineering', ppe_type: 'worksuit', item_name: 'Overall', size: 'L', issue_date: '2026-08-10', expiry_date: null, condition: 'good' as const, status: 'active' as const, notes: '', issued_by: '', location: '', mine_section: '' },
];

function mockFetch() {
  vi.mocked(fetchBudget).mockResolvedValue({ year: 2027, settings: SETTINGS, defaults: SETTINGS, calendar: CALENDAR, updated_at: null });
}

function show(ui: React.ReactElement) {
  return render(<ConfirmProvider>{ui}</ConfirmProvider>);
}

describe('BudgetView', () => {
  it('renders tiles and the forecast, with allocations under Settings and the grid under Monthly detail', async () => {
    const user = userEvent.setup();
    mockFetch();
    show(<BudgetView people={PEOPLE} records={RECORDS} matrix={{ worksuit: 6 }} canManage />);
    await waitFor(() => expect(screen.getByText('Total cost')).toBeInTheDocument());
    // Forecast is the landing sub-tab: what we expect to use, by item.
    const forecast = screen.getByRole('table', { name: 'Forecast by item' });
    expect(within(forecast).getByText('Dust masks')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /What we expect to use/ })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Settings/ }));
    const allocations = await screen.findByRole('table', { name: 'Allocations' });
    expect(within(allocations).getByText('Dust masks')).toBeInTheDocument();
    // The save controls live with the settings they save.
    expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Monthly detail/ }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Month by month' })).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Saved' })).not.toBeInTheDocument();
  });

  it('recalculates every total when what one person needs per month is adjusted', async () => {
    const user = userEvent.setup();
    mockFetch();
    show(<BudgetView people={PEOPLE} records={RECORDS} matrix={{ worksuit: 6 }} canManage />);
    await waitFor(() => expect(screen.getByText('Total cost')).toBeInTheDocument());
    // 2 staff + 10 starters at 1 dust mask per working day (253 days) + 2 worksuit dues.
    await waitFor(() => expect(screen.getAllByText('3,038').length).toBeGreaterThan(0));

    await user.click(screen.getByRole('tab', { name: /Settings/ }));
    const input = await screen.findByLabelText('Dust masks per person per month');
    fireEvent.change(input, { target: { value: '2' } });

    // ~2 masks per person per month on the per-working-day shape, rounded up
    // monthly: 294 masks across the year, + 2 worksuit dues.
    await waitFor(() => expect(screen.getAllByText('296').length).toBeGreaterThan(0));
    expect(input).toHaveValue(2);
  });

  it('hides editing from non-managers', async () => {
    mockFetch();
    show(<BudgetView people={PEOPLE} records={RECORDS} matrix={{ worksuit: 6 }} canManage={false} />);
    await waitFor(() => expect(screen.getByText('Total cost')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Saved' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a line' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument();
  });
});
