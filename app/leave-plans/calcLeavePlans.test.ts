// app/leave-plans/calcLeavePlans.test.ts — month bounds and clamped bar maths.
import { describe, expect, it } from 'vitest';
import { entryBar, entryDaysInMonth, monthBounds, shiftMonth } from './calcLeavePlans';
import type { MonthEntry } from './types';

const entry = (from: string, to: string): MonthEntry => ({
  id: 1, source: 'plan', leave_id: null, employee_id: 'C1', employee_name: 'Ann Alpha',
  department: 'Engineering', leave_type: 'Annual leave', date_from: from, date_to: to,
  relieving_officer: null, note: null,
});

describe('month bounds', () => {
  it('knows February length in leap and common years', () => {
    expect(monthBounds(2028, 1).days).toBe(29);
    expect(monthBounds(2027, 1).days).toBe(28);
    expect(monthBounds(2027, 1).from).toBe('2027-02-01');
    expect(monthBounds(2027, 1).to).toBe('2027-02-28');
  });
  it('shifts across year boundaries', () => {
    expect(shiftMonth(monthBounds(2027, 0), -1).label).toContain('2026');
    expect(shiftMonth(monthBounds(2027, 11), 1).month).toBe(0);
  });
});

describe('entry bars', () => {
  const feb = monthBounds(2027, 1); // 28 days
  it('places a mid-month entry', () => {
    const bar = entryBar(entry('2027-02-15', '2027-02-21'), feb);
    expect(bar.leftPct).toBeCloseTo((14 / 28) * 100);
    expect(bar.widthPct).toBeCloseTo((7 / 28) * 100);
    expect(entryDaysInMonth(entry('2027-02-15', '2027-02-21'), feb)).toBe(7);
  });
  it('clamps an entry starting before the month', () => {
    const bar = entryBar(entry('2027-01-25', '2027-02-03'), feb);
    expect(bar.leftPct).toBe(0);
    expect(entryDaysInMonth(entry('2027-01-25', '2027-02-03'), feb)).toBe(3);
  });
  it('clamps an entry ending after the month', () => {
    const bar = entryBar(entry('2027-02-26', '2027-03-05'), feb);
    expect(entryDaysInMonth(entry('2027-02-26', '2027-03-05'), feb)).toBe(3);
    expect(bar.leftPct + bar.widthPct).toBeCloseTo(100);
  });
});
