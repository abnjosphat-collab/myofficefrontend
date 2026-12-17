// app/overtime/monthlyOvertime.test.ts — a person's monthly overtime slip: the two cycles artisans actually
// ask for (calendar month, and the NEC 13th-to-12th cycle), the entries inside them, and the workbook/PDF
// builders that carry exactly those entries.
import { describe, expect, it } from 'vitest';
import { buildMonthlyOvertimeSummary, defaultMonthKey, monthlyOvertimeFilename, monthlyOvertimePeriod, necPeriodForDate } from './monthlyOvertime';
import { buildMonthlyOvertimePdf, buildMonthlyOvertimeWorkbook } from './exportMonthlyOvertime';
import type { OTRecord } from './types';

const rec = (over: Record<string, unknown>): OTRecord => ({
  id: 1, employee_name: 'Jane Doe', employee_id: 'C1', position: 'Fitter', overtime_type: 'regular',
  date: '2026-12-02', start_time: '17:00', end_time: '20:00', status: 'pending', planning_status: 'planned',
  reason: 'Pump checks', ...over,
} as unknown as OTRecord);

const records: OTRecord[] = [
  rec({ id: 1 }),
  rec({ id: 1, reason: 'Duplicate fetch of the same record' }),
  rec({ id: 2, date: '2026-12-10', overtime_type: 'weekend', status: 'approved', hours: 4, start_time: null, end_time: null, reason: 'Saturday shutdown support' }),
  rec({ id: 3, date: '2026-12-12', overtime_type: 'mystery', planning_status: null, status: 'paid', hours: 2, start_time: null, end_time: null, reason: 'Legacy callout' }),
  rec({ id: 4, date: '2026-12-11', status: 'rejected', reason: 'Rejected job' }),
  rec({ id: 5, date: '2026-11-30', reason: 'November job outside December' }),
  rec({ id: 6, employee_name: 'Bo Ng', employee_id: 'C2', date: '2026-12-05', reason: 'Somebody else' }),
];

const person = { employeeId: 'C0001', name: 'Jane Doe' };

describe('monthlyOvertimePeriod', () => {
  it('artisan cycle is the calendar month, leap-aware', () => {
    expect(monthlyOvertimePeriod('calendar', '2024-02')).toMatchObject({ from: '2024-02-01', to: '2024-02-29', cycle: 'calendar' });
    expect(monthlyOvertimePeriod('calendar', '2026-12')).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('NEC cycle ends on the 12th and starts on the 13th of the month before', () => {
    expect(monthlyOvertimePeriod('nec', '2026-01')).toMatchObject({ from: '2025-12-13', to: '2026-01-12', cycle: 'nec' });
    expect(monthlyOvertimePeriod('nec', '2026-12')).toMatchObject({ from: '2026-11-13', to: '2026-12-12' });
  });

  it('rejects malformed month keys instead of guessing a period', () => {
    expect(monthlyOvertimePeriod('calendar', '2026-13')).toBeNull();
    expect(monthlyOvertimePeriod('nec', '2026-1')).toBeNull();
    expect(monthlyOvertimePeriod('calendar', 'December')).toBeNull();
  });

  it('the NEC cycle containing a date and the default month keys follow the 13th boundary', () => {
    expect(necPeriodForDate('2026-01-05')).toMatchObject({ from: '2025-12-13', to: '2026-01-12', monthKey: '2026-01' });
    expect(necPeriodForDate('2026-01-20')).toMatchObject({ from: '2026-01-13', to: '2026-02-12', monthKey: '2026-02' });
    expect(defaultMonthKey('calendar', new Date(2026, 11, 16))).toBe('2026-12');
    expect(defaultMonthKey('nec', new Date(2026, 11, 16))).toBe('2027-01');
    expect(defaultMonthKey('nec', new Date(2026, 11, 5))).toBe('2026-12');
  });
});

describe('buildMonthlyOvertimeSummary', () => {
  const period = monthlyOvertimePeriod('calendar', '2026-12')!;

  it('keeps this person’s eligible entries in the period, deduped, with rate buckets', () => {
    const s = buildMonthlyOvertimeSummary(records, person, period);
    expect(s.entries.map(e => e.record.id)).toEqual([1, 2, 3]);
    expect(s.totals).toMatchObject({ count: 3, hours: 9, ot15: 3, ot20: 4, unclassified: 2, pending: 1, approved: 1, paid: 1 });
    expect(s.totals.planned).toBe(7);
    expect(s.totals.unplanned).toBe(2);
    expect(s.excludedCount).toBe(1);
  });

  it('matches mine numbers by normalised code, not by raw string', () => {
    const s = buildMonthlyOvertimeSummary([rec({ employee_id: 'c1' })], person, period);
    expect(s.entries).toHaveLength(1);
  });

  it('an empty period still builds a slip with zero totals', () => {
    const s = buildMonthlyOvertimeSummary([], person, period);
    expect(s.entries).toEqual([]);
    expect(s.totals.hours).toBe(0);
    expect(monthlyOvertimeFilename(s, 'xlsx')).toContain('C0001');
    expect(monthlyOvertimeFilename(s, 'pdf')).toMatch(/\.pdf$/);
  });
});

describe('export builders', () => {
  const summary = buildMonthlyOvertimeSummary(records, person, monthlyOvertimePeriod('calendar', '2026-12')!);

  it('the workbook lists only the slip’s entries and totals', async () => {
    const wb = await buildMonthlyOvertimeWorkbook(summary);
    const ws = wb.getWorksheet('Monthly Overtime')!;
    expect(ws).toBeTruthy();
    const texts: string[] = [];
    ws.eachRow(row => row.eachCell(cell => { if (typeof cell.value === 'string' || typeof cell.value === 'number') texts.push(String(cell.value)); }));
    const joined = texts.join('\n');
    expect(joined).toContain('Jane Doe');
    expect(joined).toContain('Pump checks');
    expect(joined).toContain('Saturday shutdown support');
    expect(joined).not.toContain('November job outside December');
    expect(joined).not.toContain('Rejected job');
    expect(joined).not.toContain('Somebody else');
  });

  it('the PDF builds and carries the person and total hours', async () => {
    const doc = await buildMonthlyOvertimePdf(summary);
    const text = new TextDecoder('latin1').decode(await doc.output('blob').arrayBuffer());
    expect(text).toContain('Jane Doe');
    expect(text).toContain('9.00');
  });
});
