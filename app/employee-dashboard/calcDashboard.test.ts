// app/employee-dashboard/calcDashboard.test.ts — the dashboard's pure rules: naming due PPE/training items,
// the leave span around today, today's roster status in the Shifts cell's words, and board grouping by person.
import { describe, expect, it } from 'vitest';
import { duePpeItems, dueTrainingItems, leaveSpan, summariseForPeople, todayStatus } from './calcDashboard';
import type { LeaveRecord, ShiftAssignment } from '../shifts/types';

const TODAY = '2026-10-29';

describe('duePpeItems', () => {
  it('names overdue first (by status or past expiry), then items due within 30 days, soonest first', () => {
    const items = duePpeItems([
      { status: 'active', item_name: 'Bata Industrial', expiry_date: '2026-11-20' },
      { status: 'active', item_name: 'MSA V-Gard', expiry_date: '2026-10-01' },
      { status: 'expired', item_name: 'Atlas gloves', expiry_date: '2026-09-15' },
      { status: 'active', item_name: 'Hi-vis vest', expiry_date: '2027-06-01' },
      { status: 'returned', item_name: 'Old helmet', expiry_date: '2026-01-01' },
      { status: 'active', ppe_type: 'gumboots', expiry_date: '2026-11-05' },
    ], TODAY);
    expect(items).toEqual([
      { label: 'Atlas gloves', expiry: '2026-09-15', state: 'overdue' },
      { label: 'MSA V-Gard', expiry: '2026-10-01', state: 'overdue' },
      { label: 'gumboots', expiry: '2026-11-05', state: 'soon' },
      { label: 'Bata Industrial', expiry: '2026-11-20', state: 'soon' },
    ]);
  });
  it('returns nothing when nothing is due', () => {
    expect(duePpeItems([{ status: 'active', item_name: 'Boots', expiry_date: '2027-01-01' }], TODAY)).toEqual([]);
    expect(duePpeItems([], TODAY)).toEqual([]);
  });
});

describe('dueTrainingItems', () => {
  it('names expired certificates before due-soon ones', () => {
    expect(dueTrainingItems([
      { status: 'Due Soon', certification_name: 'First Aid', expiry_date: '2026-11-10' },
      { status: 'Valid', certification_name: 'Winding', expiry_date: '2027-05-01' },
      { status: 'Expired', certification_name: 'Working at Heights', expiry_date: '2026-08-01' },
    ])).toEqual([
      { label: 'Working at Heights', expiry: '2026-08-01', state: 'overdue' },
      { label: 'First Aid', expiry: '2026-11-10', state: 'soon' },
    ]);
  });
});

describe('leaveSpan', () => {
  it('finds the approved leave covering today and the next approved leave after it', () => {
    const span = leaveSpan([
      { status: 'pending', start_date: '2026-10-27', end_date: '2026-10-28' },
      { status: 'approved', start_date: '2026-12-02', end_date: '2026-12-04' },
      { status: 'approved', start_date: '2026-10-26', end_date: '2026-10-30' },
      { status: 'approved', start_date: '2026-11-10', end_date: '2026-11-12' },
    ], TODAY);
    expect(span.current).toEqual({ from: '2026-10-26', to: '2026-10-30' });
    expect(span.next).toEqual({ from: '2026-11-10', to: '2026-11-12' });
  });
  it('reads nulls when no approved leave surrounds today', () => {
    expect(leaveSpan([{ status: 'approved', start_date: '2026-01-05', end_date: '2026-01-09' }], TODAY)).toEqual({ current: null, next: null });
  });
});

const assignment = (over: Partial<ShiftAssignment> = {}): ShiftAssignment => ({ id: 1, employee_id: 'C100', employee_name: 'Ann Alpha', shift_type: '10-4', on_days: 10, off_days: 4, cycle_start_date: '2026-10-01', is_active: true, ...over });
const leaveRow = (over: Partial<LeaveRecord> = {}): LeaveRecord => ({ id: 1, employee_id: 'C100', employee_name: 'Ann Alpha', leave_type: 'Annual', start_date: '2026-10-03', end_date: '2026-10-04', status: 'approved', ...over });

describe('todayStatus', () => {
  it('reads Not rostered today when the roster has no assignment for the person', () => {
    expect(todayStatus('C100', 'Ann Alpha', [], [], '2026-10-02')).toEqual({ kind: 'none', label: 'Not rostered today', tone: null, pending: false });
  });
  it('reads the cycle: on duty on an on day', () => {
    expect(todayStatus('C100', 'Ann Alpha', [assignment()], [], '2026-10-02')).toMatchObject({ kind: 'on' });
    expect(todayStatus('C100', 'Ann Alpha', [assignment()], [], '2026-10-12')).toMatchObject({ kind: 'off', label: 'Off duty' });
  });
  it('reads standby for a standby assignment', () => {
    expect(todayStatus('C100', 'Ann Alpha', [assignment({ shift_type: 'standby' })], [], '2026-10-02')).toMatchObject({ kind: 'standby' });
  });
  it('reads an approved leave covering today over the cycle', () => {
    const leave = leaveRow({ start_date: '2026-10-01', end_date: '2026-10-05' });
    expect(todayStatus('C100', 'Ann Alpha', [assignment()], [leave], '2026-10-02')).toMatchObject({ kind: 'leave' });
  });
  it('matches by name when the assignment carries no mine number', () => {
    expect(todayStatus('C999', 'ann  alpha', [assignment({ employee_id: '' })], [], '2026-10-02')).toMatchObject({ kind: 'on' });
  });
});

describe('summariseForPeople', () => {
  it('groups each register by mine number and skips people with none', () => {
    const summaries = summariseForPeople(
      [{ employee_id: 'C100' }, { employee_id: 'C200' }, { employee_id: '' }, { employee_id: null }],
      {
        ppe: [
          { employee_id: 'C100', status: 'active', expiry_date: '2026-11-10' },
          { employee_id: 'C200', status: 'expired', expiry_date: '2026-01-01' },
          { status: 'active', expiry_date: '2026-11-10' },
        ],
        leaves: [{ employee_id: 'C100', status: 'approved', start_date: '2026-03-02', total_days: 5 }],
        overtime: [{ employee_id: 'C200', status: 'approved', date: '2026-10-03', hours: 3 }],
        certs: [{ employee_id: 'C100', status: 'Expired' }],
      },
      TODAY,
    );
    expect([...summaries.keys()].sort()).toEqual(['C100', 'C200']);
    expect(summaries.get('C100')).toMatchObject({ ppe: { held: 1, dueSoon: 1 }, leave: { daysThisYear: 5 }, training: { expired: 1 } });
    expect(summaries.get('C200')).toMatchObject({ ppe: { held: 1, expired: 1 }, overtime: { hoursThisMonth: 3 } });
  });
});
