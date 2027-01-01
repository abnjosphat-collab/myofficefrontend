import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmProvider } from '@/components/ui-system';
import { BulkOvertimeForm } from './BulkOvertimeForm';
import { createBulkOT, type BulkOTOutcome, type BulkOTOutcomeKind } from './useOvertimeData';
import type { OTRecord } from './types';

const PEOPLE = [
  { employee_id: 'C001', name: 'Ann Alpha' }, { employee_id: 'C002', name: 'Ben Beta' },
  { employee_id: 'C003', name: 'Cara Carr' }, { employee_id: 'C004', name: 'Dan Dube' },
  { employee_id: 'C005', name: 'Eve Eiden' }, { employee_id: 'C006', name: 'Fay Fenn' },
  { employee_id: 'C007', name: 'Gil Gove' },
];

const recordOf = (ref: string, id: number): OTRecord => ({
  id, employee_id: ref, employee_name: PEOPLE.find(p => p.employee_id === ref)?.name ?? ref,
  position: 'Fitter', overtime_type: 'regular', date: '2026-11-02', status: 'pending',
});

let nextId = 100;
const outcome = (ref: string, kind: BulkOTOutcomeKind, over: Partial<BulkOTOutcome> = {}): BulkOTOutcome => ({
  ref,
  employee_name: PEOPLE.find(p => p.employee_id === ref)?.name ?? ref,
  outcome: kind,
  record: kind === 'saved' || kind === 'already_saved' ? recordOf(ref, nextId++) : null,
  existing: kind === 'already_saved' ? { id: 40 + nextId, status: 'pending' } : null,
  reason: null,
  ...over,
});

const resultOf = (outcomes: BulkOTOutcome[]) => {
  const counts: Record<BulkOTOutcomeKind, number> = { saved: 0, already_saved: 0, needs_review: 0, failed: 0, uncertain: 0 };
  outcomes.forEach(o => { counts[o.outcome] += 1; });
  return { outcomes, counts };
};

vi.mock('@/hooks/useLookups', () => ({ useEmployees: () => [
  { id: 1, employee_id: 'C001', first_name: 'Ann', last_name: 'Alpha', designation: 'Electrician', department: 'Engineering' },
  { id: 2, employee_id: 'C002', first_name: 'Ben', last_name: 'Beta', designation: 'Fitter', department: 'Engineering' },
  { id: 3, employee_id: 'C003', first_name: 'Cara', last_name: 'Carr', designation: 'Fitter', department: 'Engineering' },
  { id: 4, employee_id: 'C004', first_name: 'Dan', last_name: 'Dube', designation: 'Fitter', department: 'Engineering' },
  { id: 5, employee_id: 'C005', first_name: 'Eve', last_name: 'Eiden', designation: 'Fitter', department: 'Engineering' },
  { id: 6, employee_id: 'C006', first_name: 'Fay', last_name: 'Fenn', designation: 'Fitter', department: 'Engineering' },
  { id: 7, employee_id: 'C007', first_name: 'Gil', last_name: 'Gove', designation: 'Fitter', department: 'Engineering' },
  { id: 303, employee_id: '', first_name: 'Riley', last_name: 'Morgan', designation: 'Rigger Class 1', department: 'Engineering', section: 'Mechanical' },
] }));
vi.mock('./useOvertimeData', async original => ({ ...await original<typeof import('./useOvertimeData')>(), createBulkOT: vi.fn() }));

beforeEach(() => { vi.mocked(createBulkOT).mockReset(); nextId = 100; });

async function mount(initial = PEOPLE.slice(0, 2)) {
  const user = userEvent.setup();
  const onCreated = vi.fn();
  const onOpenChange = vi.fn();
  render(<ConfirmProvider><BulkOvertimeForm open initial={initial} records={[]} onOpenChange={onOpenChange} onCreated={onCreated} /></ConfirmProvider>);
  await user.click(screen.getByRole('checkbox', { name: /Just enter the hours/ }));
  await user.type(screen.getByLabelText(/^Hours/), '3');
  return { user, onCreated, onOpenChange };
}

describe('future overtime date', () => {
  it('shows the not-reached-yet error on the date and submits nothing for tomorrow', async () => {
    const { user } = await mount();
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    const iso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: iso } });
    await user.click(screen.getByRole('button', { name: 'Submit 2 requests' }));
    expect(await screen.findByText(/hasn’t been reached yet/)).toBeVisible();
    expect(createBulkOT).not.toHaveBeenCalled();
  });
});

describe('bulk overtime reconciliation', () => {
  it('finds an active employee without a mine number and sends their internal ID in the bulk payload', async () => {
    vi.mocked(createBulkOT).mockResolvedValue(resultOf([outcome('row:303', 'saved', { employee_name: 'Riley Morgan' })]));
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<ConfirmProvider><BulkOvertimeForm open initial={[]} records={[]} onOpenChange={onOpenChange} onCreated={vi.fn()} /></ConfirmProvider>);

    const search = screen.getByRole('combobox', { name: 'Employees' });
    await user.type(search, 'Morgan');
    const choice = screen.getByRole('checkbox', { name: /Riley Morgan/ });
    expect(choice).toBeVisible();
    await user.click(choice);
    await user.click(screen.getByRole('checkbox', { name: /Just enter the hours/ }));
    await user.type(screen.getByLabelText(/^Hours/), '3');
    await user.click(screen.getByRole('button', { name: 'Submit 1 request' }));

    await vi.waitFor(() => expect(createBulkOT).toHaveBeenCalledTimes(1));
    const body = vi.mocked(createBulkOT).mock.calls[0][0] as { people: Record<string, unknown>[] };
    expect(body.people).toEqual([expect.objectContaining({
      ref: 'row:303', employee_id: '', employee_db_id: 303,
      employee_name: 'Riley Morgan', position: 'Rigger Class 1', department: 'Engineering',
    })]);
    // Overtime type derives from the run date (weekend/public holiday on some days), so it is not asserted here.
    expect(body).toMatchObject({ hours: 3 });
  });

  it('one submit for the whole crew: 3 saved · 4 already saved, dialog closes as success', async () => {
    const outcomes = [
      ...PEOPLE.slice(0, 3).map(p => outcome(p.employee_id, 'saved')),
      ...PEOPLE.slice(3).map(p => outcome(p.employee_id, 'already_saved')),
    ];
    vi.mocked(createBulkOT).mockResolvedValue(resultOf(outcomes));
    const { user, onCreated, onOpenChange } = await mount(PEOPLE);
    await user.click(screen.getByRole('button', { name: 'Submit 7 requests' }));

    await vi.waitFor(() => expect(createBulkOT).toHaveBeenCalledTimes(1));
    const body = vi.mocked(createBulkOT).mock.calls[0][0] as { people: { ref: string }[] };
    expect(body.people.map(p => p.ref)).toEqual(PEOPLE.map(p => p.employee_id));
    // Saved and already-saved records both flow to the parent (already-saved heals a stale list).
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ employee_id: 'C001' }), expect.objectContaining({ employee_id: 'C007' }),
    ]), false));
    expect(vi.mocked(onCreated).mock.calls[0][0]).toHaveLength(7);
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(screen.queryByText(/not saved/)).not.toBeInTheDocument();
  });

  it('a repeat submit where everything already exists closes as success, never as an error', async () => {
    vi.mocked(createBulkOT).mockResolvedValue(resultOf(PEOPLE.slice(0, 2).map(p => outcome(p.employee_id, 'already_saved'))));
    const { user, onCreated, onOpenChange } = await mount();
    await user.click(screen.getByRole('button', { name: 'Submit 2 requests' }));
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onCreated).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ employee_id: 'C001' })]), false);
    expect(screen.queryByText(/not saved|needs review|could not confirm/i)).not.toBeInTheDocument();
  });

  it('partial outcomes stay in the dialog with a compact summary, reasons, and an open link for the clash', async () => {
    vi.mocked(createBulkOT).mockResolvedValue(resultOf([
      outcome('C001', 'saved'),
      outcome('C002', 'already_saved'),
      outcome('C003', 'needs_review', { existing: { id: 55, status: 'pending' }, reason: 'Cara Carr already has overtime on 2026-11-02 from 18:00 to 20:00 (pending, request #55).' }),
      outcome('C004', 'failed', { reason: 'Give the position for this person.' }),
    ]));
    const { user, onCreated } = await mount(PEOPLE.slice(0, 4));
    await user.click(screen.getByRole('button', { name: 'Submit 4 requests' }));

    expect(await screen.findByText('1 saved · 1 already saved · 1 needs review · 1 not saved')).toBeVisible();
    expect(screen.getByText(/Cara Carr — needs review:/)).toBeVisible();
    expect(screen.getByText(/Dan Dube — not saved: Give the position/)).toBeVisible();
    const link = screen.getByRole('link', { name: 'Open request #55' });
    expect(link).toHaveAttribute('href', '/overtime?open=55');
    // Only the outstanding people stay selected for a retry.
    expect(screen.getByRole('button', { name: 'Submit 2 requests' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Remove Ann Alpha/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Remove Cara Carr/ })).toBeVisible();
    expect(onCreated).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ employee_id: 'C001' }), expect.objectContaining({ employee_id: 'C002' }),
    ]), false);

    // The retry submits only the outstanding people.
    vi.mocked(createBulkOT).mockResolvedValue(resultOf([outcome('C003', 'saved'), outcome('C004', 'saved')]));
    await user.click(screen.getByRole('button', { name: 'Submit 2 requests' }));
    await vi.waitFor(() => expect(createBulkOT).toHaveBeenCalledTimes(2));
    const retryBody = vi.mocked(createBulkOT).mock.calls[1][0] as { people: { ref: string }[] };
    expect(retryBody.people.map(p => p.ref)).toEqual(['C003', 'C004']);
  });

  it('a lost whole-batch response keeps everyone selected, says so honestly, and refreshes the list', async () => {
    vi.mocked(createBulkOT).mockRejectedValue(new TypeError('Failed to fetch'));
    const { user, onCreated, onOpenChange } = await mount();
    await user.click(screen.getByRole('button', { name: 'Submit 2 requests' }));
    expect(await screen.findByText('2 could not confirm')).toBeVisible();
    expect(screen.getByText(/may already be saved — check the overtime list, then submit again to reconcile/)).toBeVisible();
    expect(onCreated).toHaveBeenCalledWith([], true);
    expect(createBulkOT).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByRole('button', { name: 'Submit 2 requests' })).toBeVisible();
  });

  it('a per-person uncertain outcome stays for review-by-list while confirmed people leave', async () => {
    vi.mocked(createBulkOT).mockResolvedValue(resultOf([
      outcome('C001', 'saved'),
      outcome('C002', 'uncertain', { reason: 'The save could not be confirmed. Check the overtime list before retrying.' }),
    ]));
    const { user, onCreated } = await mount();
    await user.click(screen.getByRole('button', { name: 'Submit 2 requests' }));
    expect(await screen.findByText('1 saved · 1 could not confirm')).toBeVisible();
    expect(screen.getByText(/Ben Beta — could not confirm:/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Submit 1 request' })).toBeVisible();
    expect(onCreated).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ employee_id: 'C001' })]), true);
  });
});
