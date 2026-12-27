import { describe, it, expect } from 'vitest';
import { normalizeTimesheetEmployeeCode, overtimeMatchesTimesheetEmployee, timesheetEmployeeCodesMatch } from './employeeCode';
import type { ApprovedOvertimeRecord } from './types';

describe('normalizeTimesheetEmployeeCode', () => {
  it('zero-pads C mine numbers', () => {
    expect(normalizeTimesheetEmployeeCode('c1160')).toBe('C1160');
    expect(normalizeTimesheetEmployeeCode('C1')).toBe('C0001');
  });

  it('matches codes after normalization', () => {
    expect(timesheetEmployeeCodesMatch('C1160', 'c1160')).toBe(true);
    expect(timesheetEmployeeCodesMatch('C1', 'C0001')).toBe(true);
  });
});

describe('overtimeMatchesTimesheetEmployee — ambiguous codes (F-6)', () => {
  const ambiguous = new Set(['C0001']);
  const codeOnly: ApprovedOvertimeRecord = { employee_id: 'C1', overtime_type: 'regular', date: '2026-08-18', status: 'approved', hours: 2 };
  const linked: ApprovedOvertimeRecord = { ...codeOnly, employee_db_id: 10 };

  it('never matches by an ambiguous mine number', () => {
    expect(overtimeMatchesTimesheetEmployee(codeOnly, 'C0001', '10', ambiguous)).toBe(false);
    expect(overtimeMatchesTimesheetEmployee(codeOnly, 'C0001', '10')).toBe(true);
  });

  it('still matches on the stable database id', () => {
    expect(overtimeMatchesTimesheetEmployee(linked, 'C0001', '10', ambiguous)).toBe(true);
    expect(overtimeMatchesTimesheetEmployee(linked, 'C0001', '11', ambiguous)).toBe(false);
  });
});
