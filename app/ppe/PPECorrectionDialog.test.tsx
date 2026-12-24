// PPECorrectionDialog: a mistaken issue date is corrected (or a mistaken earlier issue removed) through a
// correction event carrying the supervisor and reason; nothing is sent until both are given.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '@/components/ui-system';
import { PPECorrectionDialog } from './PPECorrectionDialog';
import type { PPEIssueHistoryEntry, PPERecord } from './types';

const record = (): PPERecord => ({
  id: '7', employee_id: 'C100', employee_name: 'Ann Alpha', position: 'Fitter', department: 'Mining',
  ppe_type: 'helmet', item_name: 'MSA V-Gard', size: '', issue_date: '2026-02-02', expiry_date: '2027-02-02',
  condition: 'good', status: 'active', notes: '', issued_by: 'Stores', location: 'Workshop', mine_section: 'Mechanical',
});

const entry = (): PPEIssueHistoryEntry => ({
  issue_date: '2026-06-09', expiry_date: '2027-06-09', item_name: 'MSA V-Gard', size: null,
  issued_by: 'Stores', condition: 'good', notes: null, status: 'active',
});

describe('PPECorrectionDialog', () => {
  it('corrects an earlier issue date and shifts its expiry by the same days', async () => {
    const user = userEvent.setup();
    const onCorrect = vi.fn().mockResolvedValue(undefined);
    render(<ConfirmProvider><PPECorrectionDialog record={record()} target={{ kind: 'history', index: 0, entry: entry() }} onOpenChange={() => {}} onCorrect={onCorrect} /></ConfirmProvider>);
    const expiry = screen.getByDisplayValue('2027-06-09');
    fireEvent.change(screen.getByDisplayValue('2026-06-09'), { target: { value: '2026-06-11' } });
    expect(expiry).toHaveValue('2027-06-11');
    fireEvent.change(screen.getByPlaceholderText('Who agreed this correction'), { target: { value: 'S. Boss' } });
    fireEvent.change(screen.getByPlaceholderText('Why the date is being corrected, for the log'), { target: { value: 'captured on the 9th, issued on the 11th' } });
    await user.click(screen.getByRole('button', { name: 'Save correction' }));
    expect(onCorrect).toHaveBeenCalledWith(expect.objectContaining({
      target: 'history', historyIndex: 0, issueDate: '2026-06-11', expiryDate: '2027-06-11',
      supervisor: 'S. Boss', note: 'captured on the 9th, issued on the 11th',
    }));
    expect(onCorrect.mock.calls[0][0].action).toBeUndefined();
  });

  it('refuses to send without a supervisor and a reason', async () => {
    const user = userEvent.setup();
    const onCorrect = vi.fn().mockResolvedValue(undefined);
    render(<ConfirmProvider><PPECorrectionDialog record={record()} target={{ kind: 'history', index: 0, entry: entry() }} onOpenChange={() => {}} onCorrect={onCorrect} /></ConfirmProvider>);
    await user.click(screen.getByRole('button', { name: 'Save correction' }));
    expect(onCorrect).not.toHaveBeenCalled();
    expect(await screen.findByText('Name the supervisor this correction was agreed with.')).not.toBeNull();
    expect(await screen.findByText('Say why the date is being corrected.')).not.toBeNull();
  });

  it('removes a mistaken earlier issue without sending dates', async () => {
    const user = userEvent.setup();
    const onCorrect = vi.fn().mockResolvedValue(undefined);
    render(<ConfirmProvider><PPECorrectionDialog record={record()} target={{ kind: 'history', index: 0, entry: entry() }} onOpenChange={() => {}} onCorrect={onCorrect} /></ConfirmProvider>);
    fireEvent.click(screen.getByRole('checkbox', { name: /Remove this earlier issue entirely/ }));
    fireEvent.change(screen.getByPlaceholderText('Who agreed this correction'), { target: { value: 'S. Boss' } });
    fireEvent.change(screen.getByPlaceholderText('Why the date is being corrected, for the log'), { target: { value: 'recorded twice by mistake' } });
    await user.click(screen.getByRole('button', { name: 'Remove earlier issue' }));
    expect(onCorrect).toHaveBeenCalledWith(expect.objectContaining({
      target: 'history', historyIndex: 0, action: 'remove', supervisor: 'S. Boss', note: 'recorded twice by mistake',
    }));
    expect(onCorrect.mock.calls[0][0].issueDate).toBeUndefined();
  });

  it('corrects the current holding without a history index', async () => {
    const user = userEvent.setup();
    const onCorrect = vi.fn().mockResolvedValue(undefined);
    render(<ConfirmProvider><PPECorrectionDialog record={record()} target={{ kind: 'current' }} onOpenChange={() => {}} onCorrect={onCorrect} /></ConfirmProvider>);
    expect(screen.queryByRole('checkbox', { name: /Remove this earlier issue entirely/ })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Who agreed this correction'), { target: { value: 'S. Boss' } });
    fireEvent.change(screen.getByPlaceholderText('Why the date is being corrected, for the log'), { target: { value: 'wrong month captured' } });
    await user.click(screen.getByRole('button', { name: 'Save correction' }));
    expect(onCorrect).toHaveBeenCalledWith(expect.objectContaining({ target: 'current', issueDate: '2026-02-02' }));
    expect(onCorrect.mock.calls[0][0].historyIndex).toBeUndefined();
  });
});
