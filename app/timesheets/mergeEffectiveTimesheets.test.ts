import { describe, it, expect } from 'vitest';
import { buildNightExtensionByDate, calcEmployeeTotals } from './calcTotals';
import { approvedOvertimeHours, mergeEffectiveTimesheets, type MergeEffectiveTimesheetsInput } from './mergeEffectiveTimesheets';
import type { ApprovedOvertimeRecord, TimesheetEntry } from './types';
import type { ShiftAssignment } from '@/lib/shiftTypes';

const statusLabel = (s: string) => s;

describe('approvedOvertimeHours', () => {
  it('uses stored hours from the Overtime module when present', () => {
    const ot: ApprovedOvertimeRecord = {
      employee_id: 'C1', overtime_type: 'regular', date: '2026-08-10', status: 'approved',
      hours: 4.5, start_time: '17:00', end_time: '22:00',
    };
    expect(approvedOvertimeHours(ot)).toBe(4.5);
  });
});

describe('mergeEffectiveTimesheets — overtime vs standby', () => {
  const human = new Map([['C0001', '10']]);

  it('does not double-count when saved row already has the same module OT persisted', () => {
    const saved: TimesheetEntry = {
      id: 99, employee_id: 10, date: '2026-08-18', status: 'work', regular_hours: 10,
      overtime_hours: 3, holiday_overtime_hours: 0,
    };
    const merged = mergeEffectiveTimesheets({
      timesheets: [saved],
      approvedLeaves: [],
      approvedOvertime: [{
        id: 501, employee_id: 'C1', overtime_type: 'regular', date: '2026-08-18', status: 'approved', hours: 3,
      }],
      shiftAssignments: [],
      dayStrs: ['2026-08-18'],
      rosterIds: ['10'],
      employeeIdByHuman: human,
      leaveTypeToStatus: {},
      statusLabel,
    });
    expect(merged[0].overtime_hours).toBe(3);
    expect(calcEmployeeTotals('10', merged).ot15).toBe(3);
  });

  it('sums multiple approved OT records on the same day without duplicate ids', () => {
    const merged = mergeEffectiveTimesheets({
      timesheets: [{ id: 1, employee_id: 10, date: '2026-08-19', status: 'work', regular_hours: 8, overtime_hours: 5 }],
      approvedLeaves: [],
      approvedOvertime: [
        { id: 1, employee_id: 'C1', overtime_type: 'regular', date: '2026-08-19', status: 'approved', hours: 2 },
        { id: 2, employee_id: 'C1', overtime_type: 'emergency', date: '2026-08-19', status: 'approved', hours: 1 },
      ],
      shiftAssignments: [],
      dayStrs: ['2026-08-19'],
      rosterIds: ['10'],
      employeeIdByHuman: human,
      leaveTypeToStatus: {},
      statusLabel,
    });
    expect(merged[0].overtime_hours).toBe(3);
  });

  it('layers approved OT onto saved work rows for grid totals (OT columns only)', () => {
    const saved: TimesheetEntry = {
      id: 99, employee_id: 10, date: '2026-08-10', status: 'work', regular_hours: 10,
      overtime_hours: 0, holiday_overtime_hours: 0,
    };
    const merged = mergeEffectiveTimesheets({
      timesheets: [saved],
      approvedLeaves: [],
      approvedOvertime: [{
        employee_id: 'C1', overtime_type: 'regular', date: '2026-08-10', status: 'approved', hours: 3,
      }],
      shiftAssignments: [],
      dayStrs: ['2026-08-10'],
      rosterIds: ['10'],
      employeeIdByHuman: human,
      leaveTypeToStatus: {},
      statusLabel,
    });
    expect(merged[0].regular_hours).toBe(10);
    expect(merged[0].overtime_hours).toBe(3);
    expect(merged[0].standby_allowance).toBeFalsy();
  });

  it('applies approved OT hours into OT columns only, not standby', () => {
    const merged = mergeEffectiveTimesheets({
      timesheets: [],
      approvedLeaves: [],
      approvedOvertime: [{
        employee_id: 'C1', overtime_type: 'regular', date: '2026-08-10', status: 'approved', hours: 3,
      }],
      shiftAssignments: [],
      dayStrs: ['2026-08-10'],
      rosterIds: ['10'],
      employeeIdByHuman: human,
      leaveTypeToStatus: {},
      statusLabel,
    });
    const row = merged.find(r => r.date === '2026-08-10')!;
    expect(row.overtime_hours).toBe(3);
    expect(row.standby_allowance).toBeFalsy();
    const t = calcEmployeeTotals('10', merged);
    expect(t.ot15).toBe(3);
    expect(t.standbyBonus).toBe(0);
  });

  it('overlays leave onto an existing saved work row for that day', () => {
    const saved: TimesheetEntry = {
      id: 50, employee_id: 10, date: '2026-08-14', status: 'work', regular_hours: 10,
      start_time: '07:00', end_time: '17:00',
    };
    const merged = mergeEffectiveTimesheets({
      timesheets: [saved],
      approvedLeaves: [{
        employee_id: 'C0001', leave_type: 'annual', start_date: '2026-08-14', end_date: '2026-08-15', status: 'approved',
      }],
      approvedOvertime: [],
      shiftAssignments: [],
      dayStrs: ['2026-08-14', '2026-08-15'],
      rosterIds: ['10'],
      employeeIdByHuman: human,
      leaveTypeToStatus: { annual: 'leave' },
      statusLabel,
    });
    const d14 = merged.find(r => r.date === '2026-08-14')!;
    expect(d14.status).toBe('leave');
    expect(d14.regular_hours).toBe(8);
    expect(d14.id).toBe(50);
  });

  it('projects approved leave types onto empty grid days (incl. emergency → special leave)', () => {
    const merged = mergeEffectiveTimesheets({
      timesheets: [],
      approvedLeaves: [{
        employee_id: 'C0001', leave_type: 'emergency', start_date: '2026-09-07', end_date: '2026-09-07', status: 'approved',
      }],
      approvedOvertime: [],
      shiftAssignments: [],
      dayStrs: ['2026-09-07', '2026-09-08'],
      rosterIds: ['10'],
      employeeIdByHuman: human,
      leaveTypeToStatus: { emergency: 'special_leave', annual: 'leave' },
      statusLabel,
    });
    const row = merged.find(r => r.date === '2026-09-07');
    expect(row?.status).toBe('special_leave');
    expect(row?.regular_hours).toBe(8);
    expect(row?._auto).toBe('leave');
  });

  it('derives OT hours from clock times when stored hours is null', () => {
    const merged = mergeEffectiveTimesheets({
      timesheets: [{
        id: 1, employee_id: 10, date: '2026-08-17', status: 'work', regular_hours: 10,
        start_time: '18:00', end_time: '04:00', overtime_hours: 0, nightshift_hours: 10,
      }],
      approvedLeaves: [],
      approvedOvertime: [{
        id: 701, employee_id: 'C1', overtime_type: 'regular', date: '2026-08-17', status: 'approved',
        start_time: '04:00', end_time: '06:00', hours: undefined,
      }],
      shiftAssignments: [],
      dayStrs: ['2026-08-17'],
      rosterIds: ['10'],
      employeeIdByHuman: human,
      leaveTypeToStatus: {},
      statusLabel,
    });
    expect(merged[0].overtime_hours).toBe(2);
    // Confirmed rule: the 04:00–06:00 overtime extends the rostered 18:00–04:00 night shift, so the
    // allowance covers the whole 18:00–06:00 window (and the OT is still paid as overtime too).
    expect(merged[0].nightshift_hours).toBe(12);
    expect(calcEmployeeTotals('10', merged, {
      nightExtensionByDate: buildNightExtensionByDate('C1', [{
        id: 701, employee_id: 'C1', overtime_type: 'regular', date: '2026-08-17', status: 'approved',
        start_time: '04:00', end_time: '06:00', hours: undefined,
      }], '10'),
    }).nightAllowanceBonus).toBe(12);
  });

  it('matches module OT when mine number casing differs (c1 vs C0001)', () => {
    const map = new Map([['C0001', '10']]);
    const merged = mergeEffectiveTimesheets({
      timesheets: [{ id: 1, employee_id: 10, date: '2026-08-18', status: 'work', regular_hours: 8 }],
      approvedLeaves: [],
      approvedOvertime: [{
        id: 1, employee_id: 'c1', overtime_type: 'regular', date: '2026-08-18', status: 'approved', hours: 2,
      }],
      shiftAssignments: [],
      dayStrs: ['2026-08-18'],
      rosterIds: ['10'],
      employeeIdByHuman: map,
      leaveTypeToStatus: {},
      statusLabel,
    });
    expect(merged[0].overtime_hours).toBe(2);
  });

  it('marks standby roster days without adding OT; 7-day run earns 8h standby total', () => {
    const assignment: ShiftAssignment = {
      id: 1, employee_id: 'C1', employee_name: 'Test', shift_type: 'standby',
      on_days: 0, off_days: 0, cycle_start_date: '2026-08-01', is_active: true,
    };
    const days = Array.from({ length: 7 }, (_, i) => `2026-08-${String(10 + i).padStart(2, '0')}`);
    const merged = mergeEffectiveTimesheets({
      timesheets: [],
      approvedLeaves: [],
      approvedOvertime: [],
      shiftAssignments: [assignment],
      dayStrs: days,
      rosterIds: ['10'],
      employeeIdByHuman: human,
      leaveTypeToStatus: {},
      statusLabel,
    });
    expect(merged.every(r => r.standby_allowance)).toBe(true);
    expect(merged.every(r => (r.overtime_hours || 0) === 0)).toBe(true);
    expect(calcEmployeeTotals('10', merged).standbyBonus).toBe(8);
  });
});

describe('mergeEffectiveTimesheets – worked public holiday', () => {
  const base = { approvedLeaves: [], approvedOvertime: [], shiftAssignments: [], employeeIdByHuman: new Map([['C0001', '10']]), leaveTypeToStatus: {}, statusLabel };

  it('mirrors the hours into 2.0x on 15 September and keeps them in the normal column', () => {
    const merged = mergeEffectiveTimesheets({
      ...base, dayStrs: ['2026-09-15'], rosterIds: ['10'],
      timesheets: [{ id: 1, employee_id: 10, date: '2026-09-15', status: 'work', regular_hours: 10, overtime_hours: 0, holiday_overtime_hours: 0 }],
    });
    expect(merged[0].status).toBe('work');
    expect(merged[0].regular_hours).toBe(10);
    expect(merged[0].holiday_overtime_hours).toBe(10);
    const totals = calcEmployeeTotals('10', merged);
    expect(totals.ot20).toBe(10);
    expect(totals.actual).toBe(10);
  });

  it('keeps a 2.0x figure that is already there, and leaves off days and ordinary days alone', () => {
    const merged = mergeEffectiveTimesheets({
      ...base, dayStrs: ['2026-09-15', '2026-09-16'], rosterIds: ['10'],
      timesheets: [
        { id: 1, employee_id: 10, date: '2026-09-15', status: 'work', regular_hours: 10, overtime_hours: 0, holiday_overtime_hours: 12 },
        { id: 2, employee_id: 10, date: '2026-09-16', status: 'work', regular_hours: 10, overtime_hours: 0, holiday_overtime_hours: 0 },
      ],
    });
    expect(merged.find(e => e.date === '2026-09-15')?.holiday_overtime_hours).toBe(12);
    expect(merged.find(e => e.date === '2026-09-16')?.holiday_overtime_hours).toBe(0);
  });

  it('credits a blank statutory holiday as paid holiday (F-7 timesheet credit rule)', () => {
    const merged = mergeEffectiveTimesheets({
      ...base, dayStrs: ['2026-09-15'], rosterIds: ['10'], timesheets: [],
    });
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ status: 'holiday_paid', regular_hours: 8, _auto: 'holiday' });
    expect(calcEmployeeTotals('10', merged).actual).toBe(8);
  });
});

describe('mergeEffectiveTimesheets - all holiday hours go to 2.0x', () => {
  const holidayBase = { approvedLeaves: [], shiftAssignments: [], employeeIdByHuman: new Map([['C0001', '10']]), leaveTypeToStatus: {}, statusLabel };

  it('puts all 13 worked hours in 2.0x, not just the 3 that a holiday overtime record adds', () => {
    const merged = mergeEffectiveTimesheets({
      ...holidayBase, dayStrs: ['2026-09-15'], rosterIds: ['10'],
      timesheets: [{ id: 1, employee_id: 10, date: '2026-09-15', status: 'work', regular_hours: 13, overtime_hours: 0, holiday_overtime_hours: 0, start_time: '18:00', end_time: '07:00' }],
      approvedOvertime: [{ id: 9, employee_id: 'C1', overtime_type: 'holiday', date: '2026-09-15', status: 'approved', hours: 3, start_time: '04:00', end_time: '07:00' }],
    });
    expect(merged[0].holiday_overtime_hours).toBe(13);
    expect(calcEmployeeTotals('10', merged).ot20).toBe(13);
  });
});

describe('mergeEffectiveTimesheets - holiday overtime outside the shift adds to the 2.0x day', () => {
  const holidayBase = { approvedLeaves: [], shiftAssignments: [], employeeIdByHuman: new Map([['C0001', '10']]), leaveTypeToStatus: {}, statusLabel };

  it('counts 10h shift + 2h holiday overtime after it as 12h at 2.0x', () => {
    const merged = mergeEffectiveTimesheets({
      ...holidayBase, dayStrs: ['2026-09-15'], rosterIds: ['10'],
      timesheets: [{ id: 1, employee_id: 10, date: '2026-09-15', status: 'work', regular_hours: 10, overtime_hours: 0, holiday_overtime_hours: 0, start_time: '07:00', end_time: '17:00' }],
      approvedOvertime: [{ id: 9, employee_id: 'C1', overtime_type: 'holiday', date: '2026-09-15', status: 'approved', hours: 2, start_time: '17:00', end_time: '19:00' }],
    });
    expect(merged[0].holiday_overtime_hours).toBe(12);
  });
});

describe('mergeEffectiveTimesheets - transferred lieu leave', () => {
  const human = new Map([['C0001', '10']]);
  const base = {
    timesheets: [], approvedOvertime: [], shiftAssignments: [],
    dayStrs: ['2026-08-18'], rosterIds: ['10'], employeeIdByHuman: human,
    leaveTypeToStatus: { lieu: 'lieu' as const }, statusLabel,
  };

  it('projects nothing for a leave transferred from overtime', () => {
    const merged = mergeEffectiveTimesheets({
      ...base,
      approvedLeaves: [
        { id: 3, employee_id: 'C1', leave_type: 'lieu', start_date: '2026-08-18', end_date: '2026-08-18', status: 'approved', overtime_id: 7 },
      ],
    });
    expect(merged).toEqual([]);
  });

  it('still projects a manual lieu leave at 8 hours', () => {
    const merged = mergeEffectiveTimesheets({
      ...base,
      approvedLeaves: [
        { id: 4, employee_id: 'C1', leave_type: 'lieu', start_date: '2026-08-18', end_date: '2026-08-18', status: 'approved' },
      ],
    });
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ status: 'lieu', regular_hours: 8 });
  });

  it('skips the transferred leave but keeps the others on a mixed day', () => {
    const merged = mergeEffectiveTimesheets({
      ...base,
      leaveTypeToStatus: { lieu: 'lieu', annual: 'leave' },
      approvedLeaves: [
        { id: 3, employee_id: 'C1', leave_type: 'lieu', start_date: '2026-08-18', end_date: '2026-08-18', status: 'approved', overtime_id: 7 },
        { id: 5, employee_id: 'C1', leave_type: 'annual', start_date: '2026-08-18', end_date: '2026-08-18', status: 'approved' },
      ],
    });
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ status: 'leave', regular_hours: 8 });
  });
});

describe('mergeEffectiveTimesheets — identity joins (F-6)', () => {
  const day = '2026-08-18';
  const base: MergeEffectiveTimesheetsInput = {
    timesheets: [],
    approvedLeaves: [],
    approvedOvertime: [],
    shiftAssignments: [],
    dayStrs: [day],
    rosterIds: ['10'],
    employeeIdByHuman: new Map([['C0001', '10'], ['C0002', '11']]),
    leaveTypeToStatus: { annual: 'leave' },
    statusLabel,
  };
  const run = (over: Partial<MergeEffectiveTimesheetsInput>) => {
    const unresolved = { leaves: 0, overtime: 0, standby: 0 };
    const merged = mergeEffectiveTimesheets({ ...base, ...over, unresolvedModuleRecords: unresolved });
    return { merged, unresolved };
  };
  const leave = (employee_id: string) => ({ employee_id, leave_type: 'annual', start_date: day, end_date: day, status: 'approved' });

  it('a stale leave code is left off and counted, never silently dropped', () => {
    const { merged, unresolved } = run({ approvedLeaves: [leave('C9999')] });
    expect(merged).toHaveLength(0);
    expect(unresolved).toEqual({ leaves: 1, overtime: 0, standby: 0 });
  });

  it('leave joins on its stamped database id even when its mine number is stale', () => {
    const lv = { ...leave('C9999'), employee_db_id: 10 };
    const { merged, unresolved } = run({ approvedLeaves: [lv] });
    expect(merged).toHaveLength(1);
    expect(unresolved.leaves).toBe(0);
  });

  it('leave whose stamped database id points at nobody is counted, with no code fallback', () => {
    const lv = { ...leave('C0001'), employee_db_id: 999 };
    const { merged, unresolved } = run({ approvedLeaves: [lv] });
    expect(merged).toHaveLength(0);
    expect(unresolved.leaves).toBe(1);
  });

  it('leave for a register person outside the roster is ordinary, not unresolved', () => {
    const { merged, unresolved } = run({ approvedLeaves: [leave('C0002')] });
    expect(merged).toHaveLength(0);
    expect(unresolved.leaves).toBe(0);
  });

  it('overtime joins on the stable database id even when its mine number is stale', () => {
    const ot: ApprovedOvertimeRecord = {
      id: 7, employee_id: 'C9999', employee_db_id: 10, overtime_type: 'regular', date: day, status: 'approved', hours: 3,
    };
    const { merged, unresolved } = run({ approvedOvertime: [ot] });
    expect(merged).toHaveLength(1);
    expect(merged[0].overtime_hours).toBe(3);
    expect(unresolved.overtime).toBe(0);
  });

  it('code-only overtime with a stale code is left off and counted', () => {
    const ot: ApprovedOvertimeRecord = {
      id: 8, employee_id: 'C9999', overtime_type: 'regular', date: day, status: 'approved', hours: 3,
    };
    const { merged, unresolved } = run({ approvedOvertime: [ot] });
    expect(merged).toHaveLength(0);
    expect(unresolved.overtime).toBe(1);
  });

  it('overtime whose database link points at nobody in the register is counted', () => {
    const ot: ApprovedOvertimeRecord = {
      id: 9, employee_id: 'C0001', employee_db_id: 999, overtime_type: 'regular', date: day, status: 'approved', hours: 3,
    };
    const { merged, unresolved } = run({ approvedOvertime: [ot] });
    expect(merged).toHaveLength(0);
    expect(unresolved.overtime).toBe(1);
  });

  it('an ambiguous mine number never joins by code, so leave cannot land on the wrong person', () => {
    const { merged, unresolved } = run({
      approvedLeaves: [leave('C0001')],
      ambiguousHumanCodes: new Set(['C0001']),
    });
    expect(merged).toHaveLength(0);
    expect(unresolved.leaves).toBe(1);
  });

  it('the stable database id still joins overtime when the mine number is ambiguous', () => {
    const ot: ApprovedOvertimeRecord = {
      id: 10, employee_id: 'C0001', employee_db_id: 10, overtime_type: 'regular', date: day, status: 'approved', hours: 2,
    };
    const { merged, unresolved } = run({ approvedOvertime: [ot], ambiguousHumanCodes: new Set(['C0001']) });
    expect(merged).toHaveLength(1);
    expect(merged[0].overtime_hours).toBe(2);
    expect(unresolved.overtime).toBe(0);
  });

  it('a roster assignment naming nobody in the register is counted once', () => {
    const assignment: ShiftAssignment = {
      id: 3, employee_id: 'C9999', employee_name: 'Ghost', shift_type: 'standby',
      on_days: 0, off_days: 0, cycle_start_date: '2026-08-01', is_active: true,
    };
    const { unresolved } = run({ shiftAssignments: [assignment] });
    expect(unresolved.standby).toBe(1);
  });

  it('a roster assignment for a register person outside the roster is not counted', () => {
    const assignment: ShiftAssignment = {
      id: 4, employee_id: 'C0002', employee_name: 'Salaried', shift_type: 'standby',
      on_days: 0, off_days: 0, cycle_start_date: '2026-08-01', is_active: true,
    };
    const { unresolved } = run({ shiftAssignments: [assignment] });
    expect(unresolved.standby).toBe(0);
  });
});