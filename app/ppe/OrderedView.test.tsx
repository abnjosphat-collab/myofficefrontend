import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '@/components/ui-system';
import { OrderedView } from './OrderedView';
import type { OrderListEntry } from './calcPPE';

const entry = (id: string, over: Partial<OrderListEntry> = {}): OrderListEntry => ({
  record_id: id, employee_id: 'C1', employee_name: 'Ann Alpha', ppe_type: 'helmet', item_name: 'Helmet', size: 'L', qty: 1,
  ordered_at: '2026-12-20', ...over,
});

function setup(entries: OrderListEntry[]) {
  const props = {
    onIssue: vi.fn(), onMarkIssued: vi.fn(), onToggleFollowUp: vi.fn(), onUnorder: vi.fn(),
    onGenerateCollectionSlip: vi.fn(), onGenerateIssuedSlip: vi.fn(), onAdjustSlipDate: vi.fn(), onGoToOrder: vi.fn(),
    onArchiveSlip: vi.fn(), onUnarchiveSlip: vi.fn(),
  };
  render(<ConfirmProvider><OrderedView entries={entries} {...props} /></ConfirmProvider>);
  return props;
}

describe('OrderedView slip archiving', () => {
  const finished = () => entry('a', { slip_id: '1', slipped_at: '2026-12-21T08:00:00', issued_at: '2026-12-22' });

  it('archives a fully issued collection slip after confirming', async () => {
    const user = userEvent.setup();
    const { onArchiveSlip } = setup([finished()]);
    await user.click(screen.getByRole('button', { name: /^Archive$/ }));
    await user.click(await screen.findByRole('button', { name: /^Archive slip$/ }));
    expect(onArchiveSlip).toHaveBeenCalledWith('collection', ['a']);
  });

  it('keeps an archived slip out of the active list, printable and unarchivable from the archive', async () => {
    const user = userEvent.setup();
    const { onUnarchiveSlip } = setup([entry('a', { slip_id: '1', slipped_at: '2026-12-21T08:00:00', issued_at: '2026-12-22', archived_at: '2026-12-23T09:00:00' })]);
    expect(screen.getByText(/Archived slips/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Archive$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^View slip$/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Show archived slips/ }));
    expect(screen.getByRole('button', { name: /^View slip$/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Unarchive$/ }));
    expect(onUnarchiveSlip).toHaveBeenCalledWith('collection', ['a']);
  });
});

describe('OrderedView', () => {
  it('shows the empty state pointing back at To order', () => {
    const { onGoToOrder } = setup([]);
    expect(screen.getByText('Nothing ordered yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go to To order/ }) instanceof HTMLButtonElement).toBe(true);
    expect(onGoToOrder).not.toHaveBeenCalled();
  });

  it('flags an awaiting line for follow-up, and shows a flagged slip line as following up', async () => {
    const user = userEvent.setup();
    const { onToggleFollowUp } = setup([entry('a')]);
    const flag = screen.getByRole('button', { name: /^Follow up$/ });
    expect(flag).toHaveAttribute('aria-pressed', 'false');
    await user.click(flag);
    expect(onToggleFollowUp).toHaveBeenCalledWith('a', true);
  });

  it('shows the pressed state on a flagged slip line next to Issue, and unticking clears it', async () => {
    const user = userEvent.setup();
    const { onToggleFollowUp } = setup([entry('a', { slip_id: '1', slipped_at: '2026-12-21T08:00:00', follow_up: true })]);
    const flag = screen.getByRole('button', { name: /^Following up$/ });
    expect(flag).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Issue$/ })).toBeVisible();
    await user.click(flag);
    expect(onToggleFollowUp).toHaveBeenCalledWith('a', false);
  });

  it('groups awaiting lines by person with no Issue action before a collection slip', () => {
    const { onUnorder } = setup([entry('a'), entry('b', { employee_id: 'C2', employee_name: 'Ben Beta', ppe_type: 'gloves', item_name: 'Gloves' })]);
    expect(screen.getByText(/Ordered, waiting for collection/)).toBeInTheDocument();
    expect(screen.getByText('Ann Alpha')).toBeInTheDocument();
    expect(screen.getByText('Ben Beta')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Issue$/ })).toBeNull();
    expect(screen.getAllByRole('button', { name: /Back to To order/ })).toHaveLength(2);
    expect(onUnorder).not.toHaveBeenCalled();
  });

  it('generates the collection slip for the ticked items only, after confirming', async () => {
    const user = userEvent.setup();
    const { onGenerateCollectionSlip } = setup([entry('a'), entry('b', { employee_id: 'C2', employee_name: 'Ben Beta', ppe_type: 'gloves', item_name: 'Gloves' })]);
    const generate = screen.getByRole('button', { name: /Generate collection slip/ });
    expect(generate).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /Select Helmet, size L for Ann Alpha/ }));
    expect(generate).not.toBeDisabled();
    await user.click(generate);
    await user.click(await screen.findByRole('button', { name: /^Generate slip$/ }));
    expect(onGenerateCollectionSlip).toHaveBeenCalledWith('1', ['a']);
  });

  it('selects every awaiting item at once when asked', async () => {
    const user = userEvent.setup();
    const { onGenerateCollectionSlip } = setup([entry('a'), entry('b', { employee_id: 'C2', employee_name: 'Ben Beta', ppe_type: 'gloves', item_name: 'Gloves' })]);
    await user.click(screen.getByRole('button', { name: /^Select all$/ }));
    await user.click(screen.getByRole('button', { name: /Generate collection slip/ }));
    await user.click(await screen.findByRole('button', { name: /^Generate slip$/ }));
    expect(onGenerateCollectionSlip).toHaveBeenCalledWith('1', expect.arrayContaining(['a', 'b']));
  });

  it('offers Issue on collection-slip lines, and Mark issued on free lines', async () => {
    const user = userEvent.setup();
    const slipped = entry('b', { employee_id: 'C2', employee_name: 'Ben Beta', slip_id: 'SLIP-20261221-1', slipped_at: '2026-12-21T08:00:00Z' });
    const free = entry('free:1', { kind: 'free', employee_id: '', employee_name: '', slip_id: 'SLIP-20261221-1', slipped_at: '2026-12-21T08:00:00Z' });
    const { onIssue, onMarkIssued } = setup([slipped, free]);
    expect(screen.getByText(/Collection slip SLIP-20261221-1/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Issue$/ }));
    expect(onIssue).toHaveBeenCalledWith(expect.objectContaining({ record_id: 'b' }));
    await user.click(screen.getByRole('button', { name: /Mark issued/ }));
    expect(onMarkIssued).toHaveBeenCalledWith(expect.objectContaining({ record_id: 'free:1' }));
  });

  it('adjusts a collection slip date, restamping every line on the slip', async () => {
    const user = userEvent.setup();
    const slipped = entry('b', { slip_id: '1', slipped_at: '2026-12-21T08:00:00Z' });
    const { onAdjustSlipDate } = setup([slipped]);
    await user.click(screen.getByRole('button', { name: /Adjust date/ }));
    const input = await screen.findByLabelText(/Slip date and time/);
    fireEvent.change(input, { target: { value: '2026-12-19T07:30' } });
    await user.click(screen.getByRole('button', { name: /^Save date$/ }));
    expect(onAdjustSlipDate).toHaveBeenCalledWith('collection', ['b'], new Date('2026-12-19T07:30').toISOString());
  });

  it('adjusts an issued slip date from its history row', async () => {
    const user = userEvent.setup();
    const issued = entry('c', { issued_at: '2026-12-21', slip_id: '1', slipped_at: '2026-12-21T08:00:00Z', issued_slip_id: '1', issued_slipped_at: '2026-12-21T09:00:00Z' });
    const { onAdjustSlipDate } = setup([issued]);
    // Both the finished collection slip and the issued slip carry an Adjust date button; take the issued one.
    await user.click(screen.getAllByRole('button', { name: /Adjust date/ })[1]);
    const input = await screen.findByLabelText(/Slip date and time/);
    fireEvent.change(input, { target: { value: '2026-12-20T06:15' } });
    await user.click(screen.getByRole('button', { name: /^Save date$/ }));
    expect(onAdjustSlipDate).toHaveBeenCalledWith('issued', ['c'], new Date('2026-12-20T06:15').toISOString());
  });

  it('generates the issued slip from the issued pool after confirming', async () => {
    const user = userEvent.setup();
    const issued = entry('c', { issued_at: '2026-12-21', slip_id: 'SLIP-20261221-1', slipped_at: '2026-12-21T08:00:00Z' });
    const { onGenerateIssuedSlip } = setup([issued]);
    expect(screen.getByText(/Issued, waiting for the issued slip/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Generate issued slip/ }));
    await user.click(await screen.findByRole('button', { name: /^Generate issued slip$/ }));
    expect(onGenerateIssuedSlip).toHaveBeenCalledWith('1');
  });
});
