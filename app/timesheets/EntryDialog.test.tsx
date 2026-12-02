import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '@/components/ui-system';
import { EntryDialog } from './EntryDialog';
import type { Employee, TimesheetEntry } from './types';

const employee = { id: '7', employeeId: 'E7', name: 'Ann Alpha' } as Employee;
// A Wednesday: a plain work day with no holiday notice.
const date = new Date('2026-10-21T12:00:00');
const saved: TimesheetEntry = { id: 41, employee_id: 7, date: '2026-10-21', regular_hours: 10, status: 'work', start_time: '07:00', end_time: '17:00', callout_overtime_hours: 2.5, callout_count: 2 };

function setup(entry?: TimesheetEntry) {
  const onSave = vi.fn(async (_data: object) => {});
  render(
    <ConfirmProvider>
      <EntryDialog employee={employee} date={date} entry={entry} onSave={onSave} onClose={() => {}} />
    </ConfirmProvider>,
  );
  return { onSave };
}

describe('EntryDialog save outcomes', () => {
  it('shows a conflict comparison, keeps the input, and applies their version on choice', async () => {
    const user = userEvent.setup();
    const serverRow = { ...saved, id: 41, regular_hours: 8, start_time: '07:00', end_time: '15:00', updated_at: 't9' };
    const onSave = vi.fn(async () => ({ status: 'conflict' as const, current: serverRow }));
    const onUseServerVersion = vi.fn();
    render(
      <ConfirmProvider>
        <EntryDialog employee={employee} date={date} entry={saved} onSave={onSave} onUseServerVersion={onUseServerVersion} onClose={() => {}} />
      </ConfirmProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(await screen.findByText('Someone else changed this day')).toBeInTheDocument();
    // Input kept: the end-time field still holds the user's 17:00, not the server's 15:00.
    expect(screen.getByDisplayValue('17:00')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use their version' }));
    expect(onUseServerVersion).toHaveBeenCalledWith(serverRow);
    expect(screen.queryByText('Someone else changed this day')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('15:00')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('17:00')).not.toBeInTheDocument();
  });

  it('keeps the input and offers a retry when the outcome is unknown', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn(async () => ({ status: 'unknown' as const }));
    render(
      <ConfirmProvider>
        <EntryDialog employee={employee} date={date} entry={saved} onSave={onSave} onClose={() => {}} />
      </ConfirmProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(await screen.findByText('Could not confirm the save')).toBeInTheDocument();
    expect(screen.getByText('10.00h')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try saving again' }));
    expect(onSave).toHaveBeenCalledTimes(2);
  });
});

describe('EntryDialog callouts', () => {
  it('offers no callout inputs, and no callout section for a day without callouts', () => {
    setup();
    expect(screen.queryByLabelText('Callout hours')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Number of callouts')).not.toBeInTheDocument();
    expect(screen.queryByText('Callout overtime')).not.toBeInTheDocument();
  });

  it('shows stored callouts read-only and keeps them on save', async () => {
    const user = userEvent.setup();
    const { onSave } = setup(saved);
    expect(screen.getByText('Callout overtime')).toBeInTheDocument();
    expect(screen.getByText('2.50h')).toBeInTheDocument();
    const count = screen.getByText('Number of callouts').closest('div')?.querySelector('dd');
    expect(count).toHaveTextContent('2');
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0]).toMatchObject({ callout_overtime_hours: 2.5, callout_count: 2 });
  });
});
