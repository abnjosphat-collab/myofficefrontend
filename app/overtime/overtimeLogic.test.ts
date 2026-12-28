import { describe, expect, it } from 'vitest';
import type { EmployeeLookup } from '@/hooks/useLookups';
import { NO_FILTERS, bulkOutcomeSummary, countDuplicates, defaultReportingWeek, filterRecords, findDuplicate, isFiltered, lastCompletedWeek, monthOptions, msUntilNextReportingWeek, normalizeSection, recordHours, similarRecords, summarise, summarisePerson, tally, timeSpan, weeklyView } from './overtimeLogic';
import { payoutMeta, planningMeta, statusMeta, typeMeta } from './overtimeMeta';
import type { OTRecord } from './types';

const rec = (o: Partial<OTRecord> = {}): OTRecord => ({
  id: 1, employee_name: 'Jane Doe', employee_id: 'C1', position: 'Fitter', overtime_type: 'regular', date: '2026-09-07', start_time: '17:00', end_time: '20:00', status: 'pending', ...o,
});

describe('recordHours / timeSpan', () => {
  it('prefers hours entered directly and falls back to the time span', () => {
    expect(recordHours(rec())).toBe(3);
    expect(recordHours(rec({ start_time: undefined, end_time: undefined, hours: 2.5 }))).toBe(2.5);
    expect(recordHours(rec({ hours: 4 }))).toBe(4);
  });
  it('says hours only when there are no times', () => {
    expect(timeSpan(rec())).toBe('17:00 to 20:00');
    expect(timeSpan(rec({ start_time: undefined, end_time: undefined, hours: 2 }))).toBe('Hours only');
  });
});

describe('filterRecords', () => {
  const rows = [
    rec({ id: 1, date: '2026-09-01', reason: 'Pump repair' }),
    rec({ id: 2, date: '2026-09-05', status: 'approved', employee_id: 'C2', employee_name: 'Bo Ng', overtime_type: 'weekend', cost_centre: 'Projects' }),
    rec({ id: 3, date: '2026-08-20', status: 'rejected', employee_id: 'C3', employee_name: 'Cy Wu' }),
  ];
  const ids = (f: Partial<typeof NO_FILTERS>, order?: 'asc' | 'desc') => filterRecords(rows, { ...NO_FILTERS, ...f }, order).map(r => r.id);
  it('filters by each field and sorts by date', () => {
    expect(ids({})).toEqual([2, 1, 3]);
    expect(ids({}, 'asc')).toEqual([3, 1, 2]);
    expect(ids({ status: 'approved' })).toEqual([2]);
    expect(ids({ type: 'weekend' })).toEqual([2]);
    expect(ids({ from: '2026-09-01', to: '2026-09-04' })).toEqual([1]);
    expect(ids({ employeeIds: ['C3'] })).toEqual([3]);
    expect(ids({ search: 'pump' })).toEqual([1]);
    expect(ids({ search: 'projects' })).toEqual([2]);
    expect(ids({ search: 'zzz' })).toEqual([]);
  });
  it('knows when a filter is on', () => { expect(isFiltered(NO_FILTERS)).toBe(false); expect(isFiltered({ ...NO_FILTERS, employeeIds: ['C1'] })).toBe(true); });
});

describe('summaries', () => {
  it('counts hours the same way everywhere, including hours-only records', () => {
    const s = summarise([rec(), rec({ id: 2, status: 'approved', start_time: undefined, end_time: undefined, hours: 2, employee_id: 'C2' })]);
    expect(s).toMatchObject({ total: 2, pending: 1, approved: 1, hours: 5, employees: 2, avgHours: 2.5 });
  });
  it('offers the newest months as date ranges', () => {
    const m = monthOptions([rec({ date: '2026-02-10' }), rec({ date: '2026-09-01' })]);
    expect(m.map(x => x.key)).toEqual(['2026-09', '2026-02']);
    expect(m[1]).toMatchObject({ from: '2026-02-01', to: '2026-02-28' });
  });
});

describe('summarisePerson', () => {
  const rows = [
    rec({ id: 1, planning_status: 'planned', hours: 4, start_time: undefined, end_time: undefined }),
    rec({ id: 2, planning_status: 'unplanned', status: 'approved' }),
    rec({ id: 3, planning_status: null }),
    rec({ id: 4, planning_status: 'planned', status: 'rejected', hours: 8, start_time: undefined, end_time: undefined }),
    rec({ id: 5, planning_status: 'planned', status: 'cancelled' }),
  ];
  it('splits instances and hours into planned and unplanned', () => {
    expect(summarisePerson(rows)).toMatchObject({
      instances: 3, hours: 10, planned: { count: 1, hours: 4 }, unplanned: { count: 2, hours: 6 }, pending: 2, excluded: 2,
    });
  });
  it('counts records with no planning status as unplanned and says how many', () => {
    expect(summarisePerson(rows).unmarked).toBe(1);
    expect(summarisePerson([rec({ planning_status: undefined })]).unplanned.count).toBe(1);
  });
  it('is all zeroes for nobody', () => {
    expect(summarisePerson([])).toMatchObject({ instances: 0, hours: 0, pending: 0, excluded: 0 });
  });
});

describe('duplicate slots', () => {
  it('matches a numberless employee by Personnel ID, even when someone else has the same name', () => {
    const existing = rec({ employee_id: '', employee_db_id: 303, start_time: '17:00', end_time: '19:00' });
    const window = { employee_id: '', date: existing.date, start_time: '18:00', end_time: '20:00' };
    expect(findDuplicate([existing], { ...window, employee_db_id: 303 })).toBe(existing);
    expect(findDuplicate([existing], { ...window, employee_db_id: 304 })).toBeUndefined();
  });

  const rows = [rec({ id: 1 }), rec({ id: 2, employee_id: 'C2', status: 'rejected' })];
  const slot = (o: Record<string, string> = {}) => ({ employee_id: 'C1', date: '2026-09-07', start_time: '17:00', end_time: '20:00', ...o });
  it('flags another live request with the same person, date and time, ignoring itself and rejected ones', () => {
    expect(findDuplicate(rows, slot())?.id).toBe(1);
    expect(findDuplicate(rows, slot(), 1)).toBeUndefined();
    expect(findDuplicate(rows, slot({ employee_id: 'C2' }))).toBeUndefined();
    expect(countDuplicates(rows, ['C1', 'C2', 'C9'], '2026-09-07', '17:00', '20:00')).toBe(1);
  });
  it('flags a partly overlapping time, not only an identical one', () => {
    expect(findDuplicate(rows, slot({ start_time: '18:00', end_time: '21:00' }))?.id).toBe(1);
    expect(findDuplicate(rows, slot({ start_time: '16:00', end_time: '17:30' }))?.id).toBe(1);
  });
  it('allows back-to-back requests and separate shifts on the same day', () => {
    expect(findDuplicate(rows, slot({ start_time: '20:00', end_time: '22:00' }))).toBeUndefined();
    expect(findDuplicate(rows, slot({ start_time: '07:00', end_time: '17:00' }))).toBeUndefined();
  });
  it('counts a night shift against the early hours of the same shift date', () => {
    const night = [rec({ id: 5, date: '2026-09-07', start_time: '22:00', end_time: '06:00' })];
    expect(findDuplicate(night, slot({ start_time: '02:00', end_time: '04:00' }))?.id).toBe(5);
    expect(findDuplicate(night, slot({ start_time: '06:00', end_time: '08:00' }))).toBeUndefined();
  });

  it('allows early-morning overtime assigned to the following shift date', () => {
    const nextShift = rec({ date: '2026-11-14', start_time: '05:30', end_time: '07:00' });
    const overnight = slot({ date: '2026-11-13', start_time: '21:00', end_time: '07:00' });
    expect(findDuplicate([nextShift], overnight)).toBeUndefined();
    expect(findDuplicate([{ ...nextShift, date: overnight.date }], overnight)).toBeDefined();
  });

  it('still flags a request that runs into the next shift after 07:00', () => {
    const previous = rec({ date: '2026-11-13', start_time: '05:30', end_time: '08:00' });
    expect(findDuplicate([previous], slot({ date: '2026-11-14', start_time: '07:00', end_time: '09:00' }))).toBe(previous);
  });
  it('cannot compare requests that have hours only, or a slot without times', () => {
    expect(findDuplicate([rec({ start_time: undefined, end_time: undefined, hours: 3 })], slot())).toBeUndefined();
    expect(findDuplicate(rows, { employee_id: 'C1', date: '2026-09-07', start_time: '', end_time: '' })).toBeUndefined();
  });
});

describe('tally', () => {
  const emps = [{ id: 1, employee_id: 'C1', section: 'electrical ' }, { id: 2, employee_id: 'C2' }] as EmployeeLookup[];
  const t = tally([rec(), rec({ id: 2, employee_id: 'C2', employee_name: 'Bo', date: '2026-09-12', hours: 5, start_time: undefined, end_time: undefined, spares_used: [{ name: 'Seal', quantity: 2, unit_price: 10 }] })], emps);
  it('buckets by section with mixed case folded and unknown ones as Unassigned', () => {
    expect(normalizeSection(' ELECTRICAL')).toBe('Electrical');
    expect(t.bySection.map(s => s.section).sort()).toEqual(['Electrical', 'Unassigned']);
  });
  it('totals hours, weekdays and spares', () => {
    expect(t.stats).toMatchObject({ employees: 2, totalHours: 8, avgHours: 4, spareCost: 20 });
    expect(t.byWeekday.find(d => d.day === 'Mon')?.hours).toBe(3);
    expect(t.byWeekday.find(d => d.day === 'Sat')?.hours).toBe(5);
    expect(t.stats.busiestDay).toBe('Sat');
    expect(t.byArtisan[0].employee_id).toBe('C2');
  });
});

describe('weekly view', () => {
  const emps = [{ id: 1, employee_id: 'C1', full_name: 'Jane Doe', designation: 'Fitter' }, { id: 3, employee_id: 'C3', full_name: 'Quiet Person', designation: 'Fitter' }] as EmployeeLookup[];
  const rows = [
    rec({ id: 1, planning_status: 'planned', reason: 'Burnet daily checks' }),
    rec({ id: 2, date: '2026-09-08', planning_status: 'unplanned', overtime_type: 'weekend', reason: 'Burnett daily check' }),
    rec({ id: 3, cost_centre: 'Projects' }),
  ];
  const v = weeklyView(rows, emps, '2026-09-07', '2026-09-13', 'total');
  it('rolls up per person with the rate and planning split, and leaves other cost centres out', () => {
    expect(v.excluded).toBe(1);
    expect(v.totals).toMatchObject({ all: 6, r15: 3, r20: 3, planned: 3, unplanned: 3 });
    expect(v.rows.find(r => r.employee_id === 'C3')?.total).toBe(0);
    expect(v.dayTotals).toEqual([3, 3, 0, 0, 0, 0, 0]);
  });
  it('names each person\'s main reason, grouping spellings of the same task', () => {
    expect(v.people).toHaveLength(1);
    expect(v.people[0].mainCause).toMatchObject({ count: 2, hours: 6 });
    expect(v.topShare).toBe(100);
  });
  it('defaults to the last completed Monday to Sunday week', () => {
    expect(lastCompletedWeek(new Date(2026, 9, 7))).toEqual({ from: '2026-09-28', to: '2026-10-04' });
  });
});

describe('defaultReportingWeek (Friday to Thursday, Africa/Harare)', () => {
  it('on Thursday 23:59:59 Harare still defaults to the week before', () => {
    expect(defaultReportingWeek(new Date('2026-12-10T21:59:59Z'))).toEqual({ from: '2026-11-27', to: '2026-12-03' });
  });
  it('from Friday 00:00 Harare defaults to the week that just ended', () => {
    expect(defaultReportingWeek(new Date('2026-12-10T22:00:00Z'))).toEqual({ from: '2026-12-04', to: '2026-12-10' });
  });
  it('keeps that week as the default on a non-Friday day (Monday)', () => {
    expect(defaultReportingWeek(new Date('2026-12-14T10:00:00Z'))).toEqual({ from: '2026-12-04', to: '2026-12-10' });
  });
  it('spans the year boundary', () => {
    expect(defaultReportingWeek(new Date('2027-01-01T00:00:00Z'))).toEqual({ from: '2026-12-25', to: '2026-12-31' });
  });
  it('counts down to the Friday-midnight rollover', () => {
    expect(msUntilNextReportingWeek(new Date('2026-12-10T21:59:59Z'))).toBe(1000);
    expect(msUntilNextReportingWeek(new Date('2026-12-10T22:00:00Z'))).toBe(7 * 86_400_000);
    expect(msUntilNextReportingWeek(new Date('2026-12-14T22:00:00Z'))).toBe(3 * 86_400_000); // Tue 00:00 Harare -> Fri 00:00
  });
});

describe('labels', () => {
  it('fall back to the raw value for legacy data', () => {
    expect(typeMeta('regular').label).toBe('Regular');
    expect(typeMeta('mystery')).toEqual({ label: 'mystery', tone: 'neutral' });
    expect(statusMeta('pending').tone).toBe('warning');
    expect(planningMeta(null)).toBeNull();
    expect(payoutMeta('cash')).toBeNull();
    expect(payoutMeta('lieu')?.label).toBe('To be taken as leave');
  });
});

describe('similarRecords', () => {
  const rows = [
    rec({ id: 1, employee_id: 'C1', employee_name: 'Jane Doe', date: '2026-09-07' }),
    rec({ id: 2, employee_id: 'C1', employee_name: 'Jane Doe', date: '2026-09-08' }),
    rec({ id: 3, employee_id: 'C2', employee_name: 'Bo Ng', date: '2026-09-07' }),
    rec({ id: 4, employee_id: '', employee_name: 'Jane Doe', date: '2026-09-07' }),
  ];
  it('matches the same person on the same day only', () => {
    expect(similarRecords(rows, rows[0]).map(r => r.id)).toEqual([1, 4]);
  });
  it('falls back to the name when the ID is missing', () => {
    expect(similarRecords(rows, rows[3]).map(r => r.id)).toEqual([1, 4]);
  });
});

describe('weekly overtime report employee exclusions', () => {
  it('excludes the four mine numbers from the roster, hours and detail while retaining other people', () => {
    const excludedEmployees = ['TBA00002', 'TBA03', 'TBA34', 'C1202'].map((employee_id, index) => ({
      id: index + 2, employee_id, full_name: `Excluded Person ${index + 1}`,
    }));
    const employees: EmployeeLookup[] = [
      { id: 1, employee_id: 'C1', full_name: 'Jane Doe' },
      { id: 7, employee_id: 'C2', full_name: 'Eligible Person' },
      ...excludedEmployees,
    ];
    const records = [
      rec({ reason: 'Eligible repair' }),
      rec({ id: 2, employee_id: ' tba03 ', employee_name: 'Previous name', hours: 7 }),
      rec({ id: 3, employee_id: '', employee_name: '  EXCLUDED  PERSON 4 ', hours: 9 }),
      rec({ id: 4, employee_id: 'TBA34', employee_name: 'Former label', hours: 5 }),
    ];
    const view = weeklyView(records, employees, '2026-09-07', '2026-09-13', 'total');
    expect(view.rows.map(row => row.employee_id)).toEqual(['C1', 'C2']);
    expect(view.totals.all).toBe(3);
    expect(view.people.flatMap(person => person.instances.map(instance => instance.id))).toEqual([1]);
    expect(view.excluded).toBe(0);
  });
});

describe('bulkOutcomeSummary', () => {
  it('reads the mixed headline outcome', () => {
    expect(bulkOutcomeSummary({ saved: 3, already_saved: 4 })).toBe('3 saved · 4 already saved');
    expect(bulkOutcomeSummary({ saved: 3, already_saved: 4, needs_review: 1 })).toBe('3 saved · 4 already saved · 1 needs review');
  });

  it('still says 0 saved when a repeat submit finds everything already saved', () => {
    expect(bulkOutcomeSummary({ saved: 0, already_saved: 7 })).toBe('0 saved · 7 already saved');
  });

  it('omits zero parts and names failures and unconfirmed saves', () => {
    expect(bulkOutcomeSummary({ saved: 1, failed: 1 })).toBe('1 saved · 1 not saved');
    expect(bulkOutcomeSummary({ uncertain: 2 })).toBe('2 could not confirm');
    expect(bulkOutcomeSummary({})).toBe('Nothing saved');
  });
});
