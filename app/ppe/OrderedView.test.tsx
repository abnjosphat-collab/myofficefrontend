import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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
    onIssue: vi.fn(), onMarkIssued: vi.fn(), onUnorder: vi.fn(),
    onGenerateCollectionSlip: vi.fn(), onGenerateIssuedSlip: vi.fn(), onGoToOrder: vi.fn(),
  };
  render(<ConfirmProvider><OrderedView entries={entries} {...props} /></ConfirmProvider>);
  return props;
}

describe('OrderedView', () => {
  it('shows the empty state pointing back at To order', () => {
    const { onGoToOrder } = setup([]);
    expect(screen.getByText('Nothing ordered yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go to To order/ }) instanceof HTMLButtonElement).toBe(true);
    expect(onGoToOrder).not.toHaveBeenCalled();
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

  it('generates the collection slip only after confirming', async () => {
    const user = userEvent.setup();
    const { onGenerateCollectionSlip } = setup([entry('a')]);
    await user.click(screen.getByRole('button', { name: /Generate collection slip/ }));
    await user.click(await screen.findByRole('button', { name: /^Generate slip$/ }));
    expect(onGenerateCollectionSlip).toHaveBeenCalledWith(expect.stringMatching(/^SLIP-\d{8}-1$/));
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

  it('generates the issued slip from the issued pool after confirming', async () => {
    const user = userEvent.setup();
    const issued = entry('c', { issued_at: '2026-12-21', slip_id: 'SLIP-20261221-1', slipped_at: '2026-12-21T08:00:00Z' });
    const { onGenerateIssuedSlip } = setup([issued]);
    expect(screen.getByText(/Issued, waiting for the issued slip/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Generate issued slip/ }));
    await user.click(await screen.findByRole('button', { name: /^Generate issued slip$/ }));
    expect(onGenerateIssuedSlip).toHaveBeenCalledWith(expect.stringMatching(/^ISS-\d{8}-1$/));
  });
});
