import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmProvider } from '@/components/ui-system';
import { FollowupsView } from './FollowupsView';
import { followUpGroups, type OrderListEntry } from './calcPPE';

const entry = (id: string, over: Partial<OrderListEntry> = {}): OrderListEntry => ({
  record_id: id, employee_id: 'C100', employee_name: 'Ann Alpha', ppe_type: 'helmet', item_name: 'MSA V-Gard', size: 'L', qty: 1,
  follow_up: true, ...over,
});

describe('FollowupsView', () => {
  it('says there is nothing to follow up when no line is flagged', () => {
    render(<ConfirmProvider><FollowupsView groups={followUpGroups([], '2026-12-21')} onToggleFollowUp={vi.fn()} onIssue={vi.fn()} /></ConfirmProvider>);
    expect(screen.getByText('Nothing to follow up')).toBeVisible();
  });

  it('groups flagged lines by person longest-first, with Issue only on slip lines, and unticking clears', async () => {
    const user = userEvent.setup();
    const onToggleFollowUp = vi.fn();
    const onIssue = vi.fn();
    const groups = followUpGroups([
      entry('2', { ordered_at: '2026-12-11', slip_id: '1', slipped_at: '2026-12-20T08:00:00' }),
      entry('3', { employee_id: 'C200', employee_name: 'Ben Beta', ppe_type: 'gloves', item_name: 'Gloves', ordered_at: '2026-12-01' }),
    ], '2026-12-21');
    render(<ConfirmProvider><FollowupsView groups={groups} onToggleFollowUp={onToggleFollowUp} onIssue={onIssue} /></ConfirmProvider>);
    expect(screen.getByText(/Follow-ups/)).toBeVisible();
    expect(screen.getAllByRole('button', { name: /^Issue$/ })).toHaveLength(1);
    expect(screen.getByText(/On collection slip · waiting 10 days/)).toBeVisible();
    expect(screen.getByText(/Ordered 1 Dec 2026 · waiting 20 days/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: /^Issue$/ }));
    expect(onIssue).toHaveBeenCalledWith(expect.objectContaining({ record_id: '2' }));
    await user.click(screen.getAllByRole('button', { name: /^Following up$/ })[1]); // Ben Beta's group sorts first (longest waiting); Ann's is second
    expect(onToggleFollowUp).toHaveBeenCalledWith('2', false);
  });
});
