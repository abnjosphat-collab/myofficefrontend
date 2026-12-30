import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OvertimeDetail } from './OvertimeDetail';
import type { OTRecord } from './types';

// The history section is for managers and reads from the server; these tests are about the dialog's own actions.
// signableLevels is the account's server-reported signing eligibility: tests
// set it per case to prove ineligible accounts are offered no sign action.
const mockLevels = vi.hoisted(() => ({ value: [1, 2, 3] as number[] | null }));
vi.mock('@/lib/auth-context', () => ({ useAuth: () => ({ isAtLeast: () => false, signableLevels: mockLevels.value }) }));

const record = (over: Partial<OTRecord> = {}): OTRecord => ({
  id: 1,
  employee_name: 'Ann Alpha',
  employee_id: 'E1',
  position: 'Fitter',
  overtime_type: 'regular',
  date: '2026-10-10',
  start_time: '17:00',
  end_time: '20:00',
  status: 'pending',
  ...over,
});
const handlers = () => ({ onClose: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onApprove: vi.fn(), onReject: vi.fn() });

beforeEach(() => { mockLevels.value = [1, 2, 3]; });

describe('OvertimeDetail notes', () => {
  it('always shows a Notes row, with Not recorded when empty', () => {
    render(<OvertimeDetail record={record()} {...handlers()} />);
    const notesRow = screen.getByText('Notes').closest('div');
    expect(notesRow?.textContent).toContain('Not recorded');
  });

  it('shows the saved notes when present', () => {
    render(<OvertimeDetail record={record({ notes: 'Gate 4 roster' })} {...handlers()} />);
    expect(screen.getByText('Gate 4 roster')).not.toBeNull();
  });
});

describe('OvertimeDetail copy for another employee', () => {
  it('offers copying the entry for a different person and passes the record through', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const onCopy = vi.fn();
    const r = record();
    render(<OvertimeDetail record={r} onCopy={onCopy} {...handlers()} />);
    await user.click(screen.getByRole('button', { name: /Copy for another employee/ }));
    expect(onCopy).toHaveBeenCalledOnce();
    expect(onCopy).toHaveBeenCalledWith(r);
  });

  it('offers no copy action when the caller does not wire one', () => {
    render(<OvertimeDetail record={record()} {...handlers()} />);
    expect(screen.queryByRole('button', { name: /Copy for another employee/ })).toBeNull();
  });
});

describe('OvertimeDetail lieu', () => {
  const lieu = (over: Partial<OTRecord> = {}) => record({ status: 'approved', payout_method: 'lieu', ...over });
  it('offers to mark untaken lieu leave, and says it is still to be taken', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    const onTakeAsLeave = vi.fn();
    render(<OvertimeDetail record={lieu()} takenLeave={null} onTakeAsLeave={onTakeAsLeave} {...handlers()} />);
    expect(screen.getByText('To be taken as leave')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Mark as leave taken' }));
    expect(onTakeAsLeave).toHaveBeenCalledOnce();
  });
  it('shows the taken leave instead of the button once transferred', () => {
    render(<OvertimeDetail record={lieu()} takenLeave={{ id: 9, start_date: '2026-10-12', end_date: '2026-10-13', status: 'approved' }} onTakeAsLeave={() => {}} {...handlers()} />);
    expect(screen.queryByRole('button', { name: 'Mark as leave taken' })).toBeNull();
    expect(screen.queryByText('To be taken as leave')).toBeNull();
    expect(screen.getByText(/Leave taken/)).not.toBeNull();
  });
  it('offers nothing on cash overtime', () => {
    render(<OvertimeDetail record={record({ status: 'approved', payout_method: 'cash' })} takenLeave={null} onTakeAsLeave={() => {}} {...handlers()} />);
    expect(screen.queryByRole('button', { name: 'Mark as leave taken' })).toBeNull();
  });
});


describe('OvertimeDetail approval and cancel', () => {
  it('shows who approved it, from the server, and offers Cancel request while pending or approved', () => {
    const onCancelRequest = vi.fn();
    render(<OvertimeDetail record={record({ status: 'approved', approved_by: 'Elias Mwazha', approved_at: '2026-10-19T08:00:00Z' })} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} onApprove={() => {}} onReject={() => {}} onCancelRequest={onCancelRequest} />);
    expect(screen.getByText(/Elias Mwazha/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeInTheDocument();
  });

  it('offers signing again on a rejected request, without Reject or Cancel', () => {
    render(<OvertimeDetail record={record({ status: 'rejected' })} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} onApprove={() => {}} onReject={() => {}} onCancelRequest={() => {}} />);
    expect(screen.getByRole('button', { name: 'Sign Foreman signature' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel request' })).toBeNull();
  });

  it('labels the action by the next signature level and shows the chain', () => {
    render(<OvertimeDetail record={record({ status: 'pending', sig_level_1_by: 'Jane Foreman', sig_level_1_at: '2026-12-26T07:00:00Z' })} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} onApprove={() => {}} onReject={() => {}} />);
    expect(screen.getByRole('button', { name: 'Sign Section Head signature' })).toBeInTheDocument();
    expect(screen.getByText(/Jane Foreman/)).toBeInTheDocument();
    expect(screen.getAllByText('Waiting').length).toBeGreaterThan(0);
  });

  it('labels the final level as approve', () => {
    render(<OvertimeDetail record={record({ status: 'pending', sig_level_1_by: 'A', sig_level_2_by: 'B' })} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} onApprove={() => {}} onReject={() => {}} />);
    expect(screen.getByRole('button', { name: 'Sign HOD signature and approve' })).toBeInTheDocument();
  });

  it('offers no sign or reject action to an account that cannot sign the next level', () => {
    // Rejecting belongs to designated signers too (owner, 29 Dec 2026): no levels, no Reject.
    mockLevels.value = [];
    render(<OvertimeDetail record={record({ status: 'pending' })} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} onApprove={() => {}} onReject={() => {}} />);
    expect(screen.queryByRole('button', { name: /Sign .* signature/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
  });

  it('offers no sign action while the account levels are still loading', () => {
    mockLevels.value = null;
    render(<OvertimeDetail record={record({ status: 'rejected' })} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} onApprove={() => {}} onReject={() => {}} />);
    expect(screen.queryByRole('button', { name: /Sign .* signature/ })).toBeNull();
  });

  it('hides only the levels the account cannot sign (foreman stand-in is level 2)', () => {
    mockLevels.value = [1];
    render(<OvertimeDetail record={record({ status: 'pending', sig_level_1_by: 'A' })} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} onApprove={() => {}} onReject={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Sign Section Head signature' })).toBeNull();
  });

  it('does not offer Cancel request once it is rejected, cancelled or paid', () => {
    for (const status of ['rejected', 'cancelled', 'paid'] as const) {
      const { unmount } = render(<OvertimeDetail record={record({ status })} onClose={() => {}} onEdit={() => {}} onDelete={() => {}} onApprove={() => {}} onReject={() => {}} onCancelRequest={() => {}} />);
      expect(screen.queryByRole('button', { name: 'Cancel request' })).toBeNull();
      unmount();
    }
  });
});
