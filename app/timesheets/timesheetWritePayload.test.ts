import { describe, expect, it } from 'vitest';
import { resolveFillTargetEntry, timesheetWritePayload } from './timesheetWritePayload';
import type { TimesheetEntry } from './types';

describe('timesheetWritePayload', () => {
  it('strips _auto and syncs night fields from shift times', () => {
    const out = timesheetWritePayload({
      employee_id: 1,
      date: '2026-08-10',
      status: 'work',
      start_time: '18:00',
      end_time: '06:00',
      regular_hours: 12,
      nightshift_hours: 0,
      _auto: 'overtime',
      _moduleApproval: { approved: 1, pending: 2 },
    } as Omit<TimesheetEntry, 'id'> & { _auto: 'overtime' });
    expect(out).not.toHaveProperty('_auto');
    expect(out).not.toHaveProperty('_moduleApproval');
    expect(out.nightshift_hours).toBeGreaterThan(0);
    expect(out.nightshift_allowance).toBe(true);
  });
});

describe('resolveFillTargetEntry', () => {
  it('returns the saved base only — never the projected overlay values', () => {
    const saved: TimesheetEntry[] = [{ id: 5, employee_id: 1, date: '2026-08-10', regular_hours: 8, overtime_hours: 1, status: 'work', standby_allowance: true }];
    const effective: TimesheetEntry[] = [{
      id: 5, employee_id: 1, date: '2026-08-10', regular_hours: 8, overtime_hours: 3, status: 'work', _auto: 'overtime',
      _moduleApproval: { approved: 0, pending: 1 },
    }];
    const r = resolveFillTargetEntry('1', '2026-08-10', saved, effective);
    expect(r?.id).toBe(5);
    expect(r?.overtime_hours).toBe(1);
    expect(r?.standby_allowance).toBe(true);
    expect(r).not.toHaveProperty('_auto');
    expect(r).not.toHaveProperty('_moduleApproval');
  });

  it('passes the leave overlay through only as protection context, still without an id', () => {
    const effective: TimesheetEntry[] = [{
      employee_id: 1, date: '2026-08-11', regular_hours: 8, status: 'leave', _auto: 'leave',
    }];
    const r = resolveFillTargetEntry('1', '2026-08-11', [], effective);
    expect(r?.id).toBeUndefined();
    expect(r?._auto).toBe('leave');
  });
});
