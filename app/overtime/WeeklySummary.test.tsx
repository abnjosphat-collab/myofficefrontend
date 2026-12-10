// app/overtime/WeeklySummary.test.tsx — the Friday reporting week default (Africa/Harare): the view opens
// on the completed Friday-to-Thursday week, manual ranges survive the Friday-midnight rollover, and the
// reset restores the default for the current Harare date. Clock frozen at the Harare Friday boundary.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ConfirmProvider } from '@/components/ui-system';
import type { EmployeeLookup } from '@/hooks/useLookups';
import { downloadWeeklySummary } from './exportWeeklySummary';
import type { OTRecord } from './types';
import { WeeklySummary } from './WeeklySummary';

vi.mock('./exportWeeklySummary', () => ({ downloadWeeklySummary: vi.fn().mockResolvedValue(undefined) }));

const employees = [{ id: 1, employee_id: 'C1', full_name: 'Jane Doe', designation: 'Fitter' }] as EmployeeLookup[];
const rec = (over: Partial<OTRecord>): OTRecord => ({
  id: 1, employee_name: 'Jane Doe', employee_id: 'C1', position: 'Fitter', overtime_type: 'regular',
  date: '2026-12-04', start_time: '17:00', end_time: '20:00', status: 'pending', planning_status: 'planned', ...over,
});
const records: OTRecord[] = [
  rec({ id: 1, date: '2026-12-03', reason: 'Outside before marker' }),
  rec({ id: 2, date: '2026-12-04', reason: 'Friday job' }),
  rec({ id: 3, date: '2026-12-10', start_time: '08:00', end_time: '11:00', reason: 'Thursday job' }),
  rec({ id: 4, date: '2026-12-11', reason: 'Outside after marker' }),
];

const mount = () => {
  render(<ConfirmProvider><WeeklySummary records={records} employees={employees} /></ConfirmProvider>);
  return { from: screen.getByLabelText(/^From/) as HTMLInputElement, to: screen.getByLabelText(/^To/) as HTMLInputElement };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(downloadWeeklySummary).mockClear();
});

afterEach(() => { vi.useRealTimers(); });

describe('WeeklySummary Friday default reporting week', () => {
  it('opens on the completed Friday-to-Thursday week just after Harare Friday midnight, entries inclusive', () => {
    vi.setSystemTime(new Date('2026-12-10T22:00:00Z')); // Fri 00:00 Harare
    const { from, to } = mount();
    expect(from.value).toBe('2026-12-04');
    expect(to.value).toBe('2026-12-10');
    expect(screen.getAllByText(/Friday job/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Thursday job/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Outside before/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Outside after/)).not.toBeInTheDocument();
    expect(screen.getByText('Total hours')).toBeVisible();
    expect(screen.getAllByText('6.0h').length).toBeGreaterThan(0);
  });

  it('rolls the untouched default over at Harare Friday midnight without a reload', () => {
    vi.setSystemTime(new Date('2026-12-10T21:59:59Z')); // Thu 23:59:59 Harare
    const { from, to } = mount();
    expect(from.value).toBe('2026-11-27');
    expect(to.value).toBe('2026-12-03');
    act(() => { vi.advanceTimersByTime(1250); });
    expect(from.value).toBe('2026-12-04');
    expect(to.value).toBe('2026-12-10');
  });

  it('protects a manual range through rollover, and the reset restores the current default', () => {
    vi.setSystemTime(new Date('2026-12-10T21:59:59Z'));
    const { from, to } = mount();
    fireEvent.change(from, { target: { value: '2026-12-01' } });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(from.value).toBe('2026-12-01');
    fireEvent.click(screen.getByRole('button', { name: 'Default reporting week' }));
    expect(from.value).toBe('2026-12-04');
    expect(to.value).toBe('2026-12-10');
  });

  it('downloads the same effective range the view shows', async () => {
    vi.setSystemTime(new Date('2026-12-10T22:00:00Z'));
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Download Excel/ }));
    await vi.waitFor(() => expect(downloadWeeklySummary).toHaveBeenCalled());
    const [view, dFrom, dTo] = vi.mocked(downloadWeeklySummary).mock.calls[0];
    expect([dFrom, dTo]).toEqual(['2026-12-04', '2026-12-10']);
    expect(view.totals.all).toBe(6);
  });
});
