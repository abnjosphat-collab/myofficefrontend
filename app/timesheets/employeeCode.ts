/** Mine numbers on timesheet ↔ module joins (matches backend `normalize_code` for C/PP). */
import type { ApprovedOvertimeRecord } from './types';

/** An explicit Personnel link takes precedence over the historical mine number.
 *  `ambiguousCodes` (normalized mine numbers shared by two register rows) never match
 *  by code: the join cannot tell the people apart, so the record stays unassigned. */
export function overtimeMatchesTimesheetEmployee(ot: ApprovedOvertimeRecord, mineNumber: string, dbId?: string, ambiguousCodes?: ReadonlySet<string>): boolean {
  if (ot.employee_db_id != null) return String(ot.employee_db_id) === dbId;
  if (!ot.employee_id) return false;
  if (ambiguousCodes?.has(normalizeTimesheetEmployeeCode(mineNumber))) return false;
  return timesheetEmployeeCodesMatch(ot.employee_id, mineNumber);
}

export function normalizeTimesheetEmployeeCode(raw: string): string {
  const c = (raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!c) return '';
  if (c.startsWith('C') && /^\d+$/.test(c.slice(1))) {
    return `C${String(parseInt(c.slice(1), 10)).padStart(4, '0')}`;
  }
  if (c.startsWith('PP') && /^\d+$/.test(c.slice(2))) {
    return `PP${String(parseInt(c.slice(2), 10)).padStart(3, '0')}`;
  }
  return c;
}

export function timesheetEmployeeCodesMatch(a: string, b: string): boolean {
  return normalizeTimesheetEmployeeCode(a) === normalizeTimesheetEmployeeCode(b);
}
