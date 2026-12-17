// app/overtime/monthlyOvertime.test.ts — a person's monthly overtime slip: the two cycles artisans actually
// ask for (calendar month, and the NEC 13th-to-12th cycle), the entries inside them, and the workbook/PDF
// builders that carry exactly those entries.
import { describe, expect, it } from 'vitest';
import { buildMonthlyOvertimeSummary, defaultMonthKey, monthlyCycleForEmploymentType, monthlyOvertimeFilename, monthlyOvertimePeriod, necPeriodForDate, shiftMonthKey } from './monthlyOvertime';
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

  it('the cycle follows the person: NEC employees get the 13th–12th cycle, everyone else the calendar month', () => {
    expect(monthlyCycleForEmploymentType('NEC')).toBe('nec');
    expect(monthlyCycleForEmploymentType(' nec ')).toBe('nec');
    expect(monthlyCycleForEmploymentType('SALARIED')).toBe('calendar');
    expect(monthlyCycleForEmploymentType('')).toBe('calendar');
    expect(monthlyCycleForEmploymentType(undefined)).toBe('calendar');
    expect(monthlyCycleForEmploymentType(null)).toBe('calendar');
    // Register wording varies in the wild; any NEC wording still means the NEC cycle.
    expect(monthlyCycleForEmploymentType('NEC Casual')).toBe('nec');
    expect(monthlyCycleForEmploymentType('Casual NEC')).toBe('nec');
  });

  it('stepping the month key crosses year boundaries and rejects malformed keys', () => {
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthKey('2027-01', -1)).toBe('2026-12');
    expect(shiftMonthKey('2026-12', -1)).toBe('2026-11');
    expect(shiftMonthKey('2026-01', -2)).toBe('2025-11');
    expect(shiftMonthKey('2026-13', 1)).toBeNull();
    expect(shiftMonthKey('December', -1)).toBeNull();
    // The periods the steppers walk between, for both cycles.
    expect(monthlyOvertimePeriod('nec', shiftMonthKey('2027-01', -1)!)).toMatchObject({ from: '2026-11-13', to: '2026-12-12' });
    expect(monthlyOvertimePeriod('nec', shiftMonthKey('2027-01', 1)!)).toMatchObject({ from: '2027-01-13', to: '2027-02-12' });
    expect(monthlyOvertimePeriod('calendar', shiftMonthKey('2026-12', 1)!)).toMatchObject({ from: '2027-01-01', to: '2027-01-31' });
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

  it('the NEC cycle containing 13 Dec excludes that person’s early-December entries (the Togara report)', () => {
    const necPeriod = monthlyOvertimePeriod('nec', '2027-01')!; // 13 Dec 2026 – 12 Jan 2027
    const rows = [
      rec({ id: 11, date: '2026-12-08' }),
      rec({ id: 12, date: '2026-12-09' }),
      rec({ id: 13, date: '2026-12-11' }),
      rec({ id: 14, date: '2026-12-13' }),
      rec({ id: 15, date: '2027-01-05' }),
      rec({ id: 16, date: '2027-01-12' }),
      rec({ id: 17, date: '2027-01-13' }),
    ];
    const s = buildMonthlyOvertimeSummary(rows, person, necPeriod);
    expect(s.entries.map(e => e.record.id)).toEqual([14, 15, 16]);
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

  it('the workbook is minimalist: date, day, start, end, hours, reason and the grand total only', async () => {
    const wb = await buildMonthlyOvertimeWorkbook(summary);
    const ws = wb.getWorksheet('Monthly Overtime')!;
    const rows: string[][] = [];
    ws.eachRow(row => rows.push(((row.values ?? []) as unknown[]).slice(1).map(v => (v === null || v === undefined ? '' : String(v)))));
    const header = rows.find(r => r.includes('Date'))!;
    expect(header).toEqual(['Date', 'Day', 'Start', 'End', 'Hours', 'Reason']);
    const flat = rows.flat();
    // The owner-ordered removals: no Entries status line, no Total-hours rate breakdown, no rate/type/planning/status columns.
    expect(flat).not.toContain('Entries');
    expect(flat).not.toContain('Total hours');
    expect(flat.join('\n')).not.toMatch(/entries ·|1\.5×|2\.0×|Unclassified|pending|approved|paid/);
    expect(flat).not.toContain('Rate');
    expect(flat).not.toContain('Status');
    // The grand total row carries the person's total hours for the period.
    const totalRow = rows.find(r => r.includes('TOTAL'))!;
    expect(totalRow[4]).toBe('9');
  });

  it('the PDF builds and carries the person and total hours', async () => {
    const doc = await buildMonthlyOvertimePdf(summary);
    const text = new TextDecoder('latin1').decode(await doc.output('blob').arrayBuffer());
    expect(text).toContain('Jane Doe');
    expect(text).toContain('9.00');
  });

  it('the PDF is minimalist: no signatures, no footer note, no rate breakdown', async () => {
    const doc = await buildMonthlyOvertimePdf(summary);
    const text = new TextDecoder('latin1').decode(await doc.output('blob').arrayBuffer());
    expect(text).toContain('TOTAL');
    expect(text).not.toContain('signature');
    expect(text).not.toContain('Generated from MyOffice');
    expect(text).not.toContain('rejected/cancelled excluded');
    expect(text).not.toContain('entries');
    expect(text).toMatch(/\(Date\)|Date/);
  });
});
