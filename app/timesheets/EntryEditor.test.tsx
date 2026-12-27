import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '@/components/ui-system';
import { EntryEditor } from './EntryEditor';
import type { Employee, TimesheetEntry } from './types';

const employee = { id: '7', employeeId: 'E7', name: 'Ann Alpha' } as Employee;
// A Wednesday: a plain work day with no holiday notice.
const date = new Date('2026-10-21T12:00:00');
const saved: TimesheetEntry = { employee_id: 7, date: '2026-10-21', regular_hours: 10, status: 'work', start_time: '07:00', end_time: '17:00', callout_overtime_hours: 2.5, callout_count: 2 };

function setup(entry?: TimesheetEntry) {
  const onSave = vi.fn(async (_data: object) => {});
  render(
    <ConfirmProvider>
      <EntryEditor employee={employee} date={date} entry={entry} onSave={onSave} onClose={() => {}} />
    </ConfirmProvider>,
  );
  return { onSave };
}

describe('EntryEditor callouts', () => {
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

  it('keeps the draft and shows the server reason when a save is refused', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <ConfirmProvider>
        <EntryEditor employee={employee} date={date} onSave={async () => { throw new Error('Changed by someone else since this page loaded'); }} onClose={onClose} />
      </ConfirmProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(await screen.findByText(/Changed by someone else/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save entry' })).toBeInTheDocument();
  });

  it('Save and next advances instead of closing', async () => {
    const user = userEvent.setup();
    const onSaveNext = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmProvider>
        <EntryEditor employee={employee} date={date} onSave={async () => {}} onClose={onClose} onSaveNext={onSaveNext} />
      </ConfirmProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Save and next' }));
    expect(onSaveNext).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });
});

// The day choice is one control: Standard shift, Off, or Other (the full status list). The pressed segment is derived
// from the draft, the Status select shows only for Other days, and the rate/hours consequence is stated once.
describe('EntryEditor day choice', () => {
  const saturday = new Date('2026-10-24T12:00:00');
  const christmas = new Date('2026-12-25T12:00:00');

  function renderEditor(opts?: { entry?: TimesheetEntry; date?: Date; onSave?: (data: Omit<TimesheetEntry, 'id'>) => Promise<void> }) {
    const onSave = opts?.onSave ?? vi.fn(async (_data: Omit<TimesheetEntry, 'id'>) => {});
    render(
      <ConfirmProvider>
        <EntryEditor employee={employee} date={opts?.date ?? date} entry={opts?.entry} onSave={onSave} onClose={() => {}} />
      </ConfirmProvider>,
    );
    return { onSave };
  }
  const segment = (name: string) => screen.getByRole('button', { name });
  const pickStatus = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
    await user.click(screen.getByRole('combobox', { name: 'Status' }));
    await user.click(await screen.findByRole('option', { name: label }));
  };

  it('a missing weekday opens on Standard with no Status select, and saves the standard day', async () => {
    const user = userEvent.setup();
    const { onSave } = renderEditor();
    expect(segment('Standard shift')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('combobox', { name: 'Status' })).not.toBeInTheDocument();
    expect(screen.getByText(/07:00–17:00 · 10 hours/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'work', start_time: '07:00', end_time: '17:00', regular_hours: 10 }));
  });

  it('Off zeroes the day at once and saves a zero-hour off entry', async () => {
    const user = userEvent.setup();
    const { onSave } = renderEditor();
    await user.click(segment('Off'));
    expect(segment('Off')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('0.00h', { exact: true })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Start time/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'off', regular_hours: 0 }));
  });

  it('Other reveals the status list; Sick credits 8 hours and saves as sick', async () => {
    const user = userEvent.setup();
    const { onSave } = renderEditor();
    await user.click(segment('Other'));
    expect(segment('Other')).toHaveAttribute('aria-pressed', 'true');
    await pickStatus(user, 'Sick');
    expect(screen.getByText(/8 hours are credited for Sick\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'sick', regular_hours: 8 }));
  });

  it('Other → Absent hides the shift times and saves zero hours', async () => {
    const user = userEvent.setup();
    const { onSave } = renderEditor();
    await user.click(segment('Other'));
    await pickStatus(user, 'Absent');
    expect(screen.getByText(/0 hours recorded: Absent days are not credited\./)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Start time/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'absent', regular_hours: 0 }));
  });

  it('choosing Off from the Other list returns to the primary choice and hides the list', async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(segment('Other'));
    expect(segment('Other')).toHaveAttribute('aria-pressed', 'true');
    await pickStatus(user, 'Off');
    expect(segment('Off')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('combobox', { name: 'Status' })).not.toBeInTheDocument();
  });

  it('a Saturday opens as a worked weekend at standard times, states 2.0× once, and saves double time', async () => {
    const user = userEvent.setup();
    const { onSave } = renderEditor({ date: saturday });
    expect(segment('Standard shift')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Shift', { exact: true })).toBeInTheDocument();
    expect(screen.queryAllByText(/2\.0×/)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'weekend', regular_hours: 0, holiday_overtime_hours: 10 }));
  });

  it('a public holiday opens as paid holiday (no times); choosing PPH reveals times and the single 2.0× line', async () => {
    const user = userEvent.setup();
    const { onSave } = renderEditor({ date: christmas });
    expect(segment('Other')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Zimbabwe public holiday/)).toBeInTheDocument();
    expect(screen.getByText(/8 hours credited — the holiday was not worked\./)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Start time/)).not.toBeInTheDocument();
    await pickStatus(user, 'PPH (Worked Holiday)');
    expect(screen.getByLabelText(/Start time/)).toBeInTheDocument();
    expect(screen.getByText(/every hour worked also counts as/)).toBeInTheDocument();
    expect(screen.queryAllByText(/2\.0×/)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'holiday', holiday_overtime_hours: 10, regular_hours: 0 }));
  });

  it('custom end time moves the choice to Other with status Work still shown', async () => {
    const user = userEvent.setup();
    const { onSave } = renderEditor();
    fireEvent.change(screen.getByLabelText(/End time/), { target: { value: '19:00' } });
    expect(segment('Other')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveTextContent('Work');
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'work', end_time: '19:00', regular_hours: 12 }));
  });

  it('an overnight custom shift saves its length across midnight', async () => {
    const user = userEvent.setup();
    const { onSave } = renderEditor();
    fireEvent.change(screen.getByLabelText(/Start time/), { target: { value: '19:00' } });
    fireEvent.change(screen.getByLabelText(/End time/), { target: { value: '07:00' } });
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ status: 'work', start_time: '19:00', end_time: '07:00', regular_hours: 12 }));
  });

  it('a derived leave day shows its source and opens as Other', () => {
    renderEditor({ entry: { employee_id: 7, date: '2026-10-21', status: 'leave', start_time: '07:00', end_time: '15:00', regular_hours: 8, _auto: 'leave' } as TimesheetEntry });
    expect(screen.getByText(/approved leave/)).toBeInTheDocument();
    expect(segment('Other')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('combobox', { name: 'Status' })).toBeInTheDocument();
  });

  it('a missing end time blocks the save with the reason and writes nothing', async () => {
    const user = userEvent.setup();
    const { onSave } = renderEditor();
    fireEvent.change(screen.getByLabelText(/End time/), { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect((await screen.findAllByText(/Enter the start and end times\./)).length).toBeGreaterThan(0);
    expect(onSave).not.toHaveBeenCalled();
  });
});
