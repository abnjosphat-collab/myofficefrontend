// app/standby/holidayCoverage.test.ts — scheduled (roster), confirmed-to-work
// (plan marker) and actual attendance (saved timesheet) are three separate
// facts; none of them invents the others.
import { describe, expect, it } from 'vitest';
import type { LeaveRecord } from '@/app/shifts/types';
import { mergeCoverage, nextHoliday, scheduledForDay } from './holidayCoverage';
import type { DutyEntry, RotationCover, StandbyRotation } from './types';

const DATE = '2026-12-25';
const rotation: StandbyRotation = {
  id: 1, name: 'Electrical standby', section: 'Electrical', week_length_days: 7,
  cycle_start_date: DATE, is_active: true,
  members: [{
    employee_id: 'E1', employee_name: 'Ann Alpha',
    crew: [{ employee_id: 'E2', employee_name: 'Ben Beta' }],
  }],
};
const otherSection: StandbyRotation = {
  ...rotation, id: 2, name: 'Mechanical standby', section: 'Mechanical',
  members: [{ employee_id: 'E9', employee_name: 'Zed Zulu' }],
};
const dutyOverride: DutyEntry = {
  id: 5, employee_id: 'E3', employee_name: 'Cat Gamma', department: 'Electrical',
  date_from: DATE, date_to: DATE,
};
const cover: RotationCover = {
  id: 7, kind: 'standby', rotation_id: 1,
  absent_employee_id: 'E1', absent_employee_name: 'Ann Alpha',
  cover_employee_id: 'E4', cover_employee_name: 'Dee Delta',
  date_from: DATE, date_to: DATE,
};
const leave: LeaveRecord = {
  id: 3, employee_id: 'E4', employee_name: 'Dee Delta', leave_type: 'Annual',
  start_date: DATE, end_date: DATE, status: 'approved',
};

describe('scheduledForDay', () => {
  const base = { dutyRotations: [], dutyEntries: [dutyOverride], covers: [] as RotationCover[], date: DATE };

  it('schedules the standby holder, their crew and the named duty official', () => {
    const rows = scheduledForDay({ ...base, rotations: [rotation], section: 'Electrical' });
    expect(rows.map(r => [r.employeeId, r.kind])).toEqual([
      ['E1', 'standby'], ['E2', 'standby'], ['E3', 'duty'],
    ]);
  });

  it('a cover holding in place is the scheduled person, not the absent holder', () => {
    const rows = scheduledForDay({ ...base, rotations: [rotation], covers: [cover], section: null });
    expect(rows.find(r => r.employeeId === 'E4')?.detail).toContain('covering Ann Alpha');
    expect(rows.some(r => r.employeeId === 'E1')).toBe(false);
  });

  it('a section choice leaves other sections out', () => {
    const rows = scheduledForDay({ ...base, rotations: [rotation, otherSection], section: 'Electrical' });
    expect(rows.some(r => r.employeeId === 'E9')).toBe(false);
  });
});

describe('mergeCoverage', () => {
  it('keeps leave, confirmation and actual attendance as separate facts', () => {
    const scheduled = scheduledForDay({
      rotations: [rotation], dutyRotations: [], dutyEntries: [dutyOverride], covers: [cover], date: DATE, section: null,
    });
    const rows = mergeCoverage(scheduled, {
      leaves: [leave],
      confirmations: [{ id: '1', employeeId: 'E3', employeeName: 'Cat Gamma', section: '', confirmedBy: 'Sup' }],
      actualEmployeeIds: ['E2'],
      date: DATE,
    });
    const byId = Object.fromEntries(rows.map(r => [r.employeeId, r]));
    expect(byId.E4.leave?.leave_type).toBe('Annual'); // cover person is on leave — a clash to resolve
    expect(byId.E3.confirmation?.confirmedBy).toBe('Sup');
    expect(byId.E3.actual).toBe(false); // confirmed plan ≠ actual attendance
    expect(byId.E2.actual).toBe(true);
    expect(byId.E2.confirmation).toBeUndefined();
  });
});

describe('nextHoliday', () => {
  it('finds the next Zimbabwe holiday on or after today', () => {
    const next = nextHoliday('2026-12-24');
    expect(next?.date).toBe('2026-12-25');
  });
});
