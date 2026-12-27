import { describe, expect, it } from 'vitest';
import { countPeriodCompletion, findNextMissingDay, isMissingWorkingDay, isTimesheetCompletionWeekday } from './completion';

describe('period completion', () => {
  it('uses the same weekday cells in its numerator and denominator', () => {
    const friday = new Date(2026, 7, 14);
    const saturday = new Date(2026, 7, 15);
    const monday = new Date(2026, 7, 17);
    expect(countPeriodCompletion(['1'], [friday, saturday, monday], [
      { employee_id: 1, date: '2026-08-14' },
      { employee_id: 1, date: '2026-08-15' },
      { employee_id: 1, date: '2026-08-17' },
      { employee_id: 1, date: '2026-08-17' },
      { employee_id: 2, date: '2026-08-14' },
    ])).toEqual({ filled: 2, possible: 2 });
  });
});

describe('completion weekday intent (F-7)', () => {
  it('a weekday public holiday is completable here, unlike a leave working day', () => {
    // Munhumutapa Day 2026-09-15 is a Tuesday holiday: still a completion weekday.
    expect(isTimesheetCompletionWeekday('2026-09-15')).toBe(true);
    expect(isMissingWorkingDay('2026-09-15', '2026-09-15', false)).toBe(true);
    const holiday = new Date(2026, 8, 15);
    expect(countPeriodCompletion(['1'], [holiday], [])).toEqual({ filled: 0, possible: 1 });
    expect(countPeriodCompletion(['1'], [holiday], [{ employee_id: 1, date: '2026-09-15' }])).toEqual({ filled: 1, possible: 1 });
  });
});

describe('next missing day', () => {
  // Mon 14 – Fri 18 Aug 2026 is one week; Sat 15 / Sun 16 sit inside it.
  const days = [14, 15, 16, 17, 18].map(d => new Date(2026, 7, d));
  const employees = [{ id: '1' }, { id: '2' }];
  const keys = (...ks: string[]) => new Set(ks);

  it('only counts arrived working days without an entry', () => {
    expect(isMissingWorkingDay('2026-08-14', '2026-08-18', false)).toBe(true); // Friday, arrived
    expect(isMissingWorkingDay('2026-08-15', '2026-08-18', false)).toBe(false); // Saturday
    expect(isMissingWorkingDay('2026-08-17', '2026-08-16', false)).toBe(false); // future
    expect(isMissingWorkingDay('2026-08-14', '2026-08-18', true)).toBe(false); // covered (incl. Off/derived)
  });

  it('walks roster-major from the top when there is no cursor', () => {
    expect(findNextMissingDay({ employees, days, entryKeys: keys('1:2026-08-14'), todayStr: '2026-08-18' }))
      .toMatchObject({ employeeId: '1', dateStr: '2026-08-17' }); // Sat/Sun skipped
  });

  it('continues after the cursor and wraps once', () => {
    const filled = keys('1:2026-08-14', '1:2026-08-17', '1:2026-08-18', '2:2026-08-17', '2:2026-08-18');
    expect(findNextMissingDay({ employees, days, entryKeys: filled, todayStr: '2026-08-18', cursor: { employeeId: '1', dateStr: '2026-08-14' } }))
      .toMatchObject({ employeeId: '2', dateStr: '2026-08-14' });
  });

  it('scopes to one person in the person view', () => {
    const filled = keys('1:2026-08-14', '1:2026-08-17', '1:2026-08-18');
    expect(findNextMissingDay({ employees, days, entryKeys: filled, todayStr: '2026-08-18', personId: '1' })).toBeNull();
    expect(findNextMissingDay({ employees, days, entryKeys: filled, todayStr: '2026-08-18', personId: '2' }))
      .toMatchObject({ employeeId: '2', dateStr: '2026-08-14' });
  });

  it('returns null when every arrived working day is covered', () => {
    const filled = keys('1:2026-08-14', '1:2026-08-17', '1:2026-08-18', '2:2026-08-14', '2:2026-08-17', '2:2026-08-18');
    expect(findNextMissingDay({ employees, days, entryKeys: filled, todayStr: '2026-08-18' })).toBeNull();
  });
});
