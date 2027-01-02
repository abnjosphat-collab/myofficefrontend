// calcMonth.test.ts — day deltas, gap/boundary totals honesty, service status at
// exactly/above milestones (with and without confirmed completions), and the draft
// diff that decides what a day save sends. Synthetic January + February data.
import { describe, expect, it } from 'vitest';
import {
  buildMonth, buildMonthRow, dayChanges, daysInMonth, serviceStatus, shiftMonth,
  type MonthUnitInput,
} from './calcMonth';

const unit = (over: Partial<MonthUnitInput> = {}): MonthUnitInput => ({
  compressor_id: 1,
  name: 'Compressor 01',
  initial_running: 1000,
  initial_loaded: 800,
  predecessor: null,
  readings: [],
  completions: [],
  ...over,
});

const reading = (date: string, run: number, load: number, updated_at = 't') => ({
  date, total_running_hours: run, total_loaded_hours: load, updated_at,
});

describe('calendar helpers', () => {
  it('knows February lengths', () => {
    expect(daysInMonth('2027-02')).toBe(28);
    expect(daysInMonth('2024-02')).toBe(29);
    expect(daysInMonth('2026-04')).toBe(30);
    expect(daysInMonth('2026-01')).toBe(31);
  });
  it('shifts months across year boundaries', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });
});

describe('buildMonthRow deltas', () => {
  it('computes a zero-change day as 0, not missing', () => {
    const row = buildMonthRow(unit({ readings: [reading('2026-01-05', 1000, 800)] }), '2026-01');
    const cell = row.cells.find(c => c.date === '2026-01-05')!;
    expect(cell.runDelta).toBe(0);
    expect(cell.loadDelta).toBe(0);
    expect(row.totals).toEqual({ running: 0, loaded: 0, complete: true });
  });

  it('attributes a normal month-start change (predecessor on the last day before)', () => {
    const row = buildMonthRow(unit({
      predecessor: { date: '2025-12-31', total_running_hours: 1000, total_loaded_hours: 800 },
      readings: [reading('2026-01-01', 1020, 815)],
    }), '2026-01');
    expect(row.totals).toEqual({ running: 20, loaded: 15, complete: true });
    expect(row.cells[0].crossesBoundary).toBe(false);
  });

  it('marks a boundary-crossing interval incomplete and excludes it from exact totals', () => {
    const row = buildMonthRow(unit({
      predecessor: { date: '2025-12-20', total_running_hours: 900, total_loaded_hours: 700 },
      readings: [reading('2026-01-03', 1020, 815), reading('2026-01-04', 1030, 820)],
    }), '2026-01');
    const first = row.cells.find(c => c.date === '2026-01-03')!;
    expect(first.crossesBoundary).toBe(true);
    expect(first.gapDays).toBe(14);
    // Only the fully-in-month 10/5 counts; the 120/115 spanning the boundary does not.
    expect(row.totals.running).toBe(10);
    expect(row.totals.loaded).toBe(5);
    expect(row.totals.complete).toBe(false);
  });

  it('shows a multi-day gap on the reading day without spreading it', () => {
    const row = buildMonthRow(unit({
      readings: [reading('2026-01-02', 1010, 805), reading('2026-01-06', 1050, 835)],
    }), '2026-01');
    const cell = row.cells.find(c => c.date === '2026-01-06')!;
    expect(cell.runDelta).toBe(40);
    expect(cell.gapDays).toBe(4);
    expect(row.cells.find(c => c.date === '2026-01-04')!.reading).toBeUndefined();
    expect(row.totals).toEqual({ running: 50, loaded: 35, complete: true });
  });

  it('flags stored incompatible meters for review and keeps totals incomplete', () => {
    const row = buildMonthRow(unit({
      readings: [reading('2026-01-02', 1010, 805), reading('2026-01-03', 1005, 810)],
    }), '2026-01');
    const cell = row.cells.find(c => c.date === '2026-01-03')!;
    expect(cell.invalid).toBe(true);
    expect(row.totals.complete).toBe(false);
    expect(row.totals.running).toBe(10);
  });

  it('marks a first reading without any baseline as noBaseline', () => {
    const row = buildMonthRow(unit({
      initial_running: null, initial_loaded: null,
      readings: [reading('2026-01-10', 500, 400)],
    }), '2026-01');
    expect(row.cells.find(c => c.date === '2026-01-10')!.noBaseline).toBe(true);
    expect(row.totals.complete).toBe(false);
    expect(row.currentRunning).toBe(500);
  });

  it('previousBefore finds the latest meter before a chosen day', () => {
    const row = buildMonthRow(unit({
      predecessor: { date: '2025-12-31', total_running_hours: 1000, total_loaded_hours: 800 },
      readings: [reading('2026-01-03', 1020, 815), reading('2026-01-07', 1050, 830)],
    }), '2026-01');
    expect(row.previousBefore('2026-01-07')).toMatchObject({ date: '2026-01-03', total_running_hours: 1020 });
    expect(row.previousBefore('2026-01-02')).toMatchObject({ date: '2025-12-31' });
    expect(row.previousBefore('2025-12-31')).toBeUndefined();
  });
});

describe('serviceStatus', () => {
  it('is calm well below the next milestone and due-soon within 240 h', () => {
    expect(serviceStatus(100, []).kind).toBe('ok');
    expect(serviceStatus(100, []).label).toBe('300 h to 400 h service');
    expect(serviceStatus(200, []).kind).toBe('due-soon');
    expect(serviceStatus(160, []).kind).toBe('due-soon'); // exactly 240 h left
    expect(serviceStatus(159, []).kind).toBe('ok');
  });

  it('is due exactly at a milestone and stays due (with overage) above it without completion', () => {
    expect(serviceStatus(400, [])).toMatchObject({ kind: 'due', milestone: 400, label: 'Service due now — 400 h' });
    expect(serviceStatus(450, [])).toMatchObject({ kind: 'due', milestone: 400, label: 'Service due — 400 h (50 h over)' });
    // A jump over two milestones still reports the first uncompleted one.
    expect(serviceStatus(1050, [])).toMatchObject({ kind: 'due', milestone: 400 });
  });

  it('moves to the next milestone only with a confirmed completion at or past it', () => {
    expect(serviceStatus(450, [{ at_hours: 400 }])).toMatchObject({ kind: 'ok', milestone: 800, label: '350 h to 800 h service' });
    expect(serviceStatus(450, [{ at_hours: 399 }])).toMatchObject({ kind: 'due', milestone: 400 });
    expect(serviceStatus(450, [{ at_hours: null }, { at_hours: 800 }])).toMatchObject({ kind: 'ok', milestone: 1000 });
  });

  it('past the final milestone is a review state, not silently fine', () => {
    expect(serviceStatus(8000, []).kind).toBe('due');
    expect(serviceStatus(8000, [{ at_hours: 8000 }]).kind).toBe('review');
    expect(serviceStatus(9000, [{ at_hours: 8100 }]).kind).toBe('review');
  });

  it('with no meter on record is a review state', () => {
    expect(serviceStatus(null, []).kind).toBe('review');
    const row = buildMonthRow(unit({ initial_running: null, initial_loaded: null }), '2026-01');
    expect(row.currentRunning).toBeNull();
    expect(row.service.kind).toBe('review');
  });
});

describe('dayChanges', () => {
  const jan = (over: Partial<MonthUnitInput> = {}) => buildMonthRow(unit({
    predecessor: { date: '2025-12-31', total_running_hours: 1000, total_loaded_hours: 800 },
    readings: [reading('2026-01-10', 1050, 830, 'stamp-10')],
    ...over,
  }), '2026-01');

  it('sends only changed rows, with the saved stamp for concurrency', () => {
    const row = jan();
    const { ready, incomplete, invalid } = dayChanges([
      { row, date: '2026-01-11', draft: { running: '1060', loaded: '838' } },
      { row, date: '2026-01-10', draft: { running: '1050', loaded: '830' } },
    ]);
    expect(incomplete).toEqual([]);
    expect(invalid).toEqual([]);
    expect(ready).toEqual([{ compressor_id: 1, running: 1060, loaded: 838 }]);
  });

  it('carries expected_updated_at when editing an already-saved day', () => {
    const row = jan();
    const { ready } = dayChanges([{ row, date: '2026-01-10', draft: { running: '1055', loaded: '833' } }]);
    expect(ready).toEqual([{ compressor_id: 1, running: 1055, loaded: 833, expected_updated_at: 'stamp-10' }]);
  });

  it('keeps a half-entered row out of the save as incomplete', () => {
    const row = jan();
    const { ready, incomplete } = dayChanges([{ row, date: '2026-01-11', draft: { running: '1060', loaded: '' } }]);
    expect(ready).toEqual([]);
    expect(incomplete).toEqual([1]);
  });

  it('rejects a regression against the previous reading with the shared message', () => {
    const row = jan();
    const { ready, invalid } = dayChanges([{ row, date: '2026-01-11', draft: { running: '1040', loaded: '835' } }]);
    expect(ready).toEqual([]);
    expect(invalid[0].message).toContain('previous total of 1050');
  });

  it('rejects loaded increase above running increase before anything is sent', () => {
    const row = jan();
    const { ready, invalid } = dayChanges([{ row, date: '2026-01-11', draft: { running: '1055', loaded: '850' } }]);
    expect(ready).toEqual([]);
    expect(invalid[0].message).toContain('exceed the hours run');
  });

  it('skips untouched and cleared rows entirely (missing stays missing)', () => {
    const row = jan();
    const { ready, incomplete, invalid } = dayChanges([
      { row, date: '2026-01-11', draft: undefined },
      { row, date: '2026-01-12', draft: { running: '', loaded: '' } },
    ]);
    expect(ready).toEqual([]);
    expect(incomplete).toEqual([]);
    expect(invalid).toEqual([]);
  });

  it('buildMonth maps every unit independently', () => {
    const rows = buildMonth([unit(), unit({ compressor_id: 2, name: 'B', readings: [reading('2026-01-01', 1010, 805)] })], '2026-01');
    expect(rows).toHaveLength(2);
    expect(rows[1].totals.running).toBe(10);
  });
});
