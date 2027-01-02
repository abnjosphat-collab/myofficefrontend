// calcVehicleMonth.test.ts — per-meter chains, canonical checkpoints with same-day
// disagreement flags, boundary honesty per meter, and partial-draft diffs.
import { describe, expect, it } from 'vitest';
import {
  buildVehicleMonthRow, checkpointsOf, vehicleDayChanges, type VehicleMonthUnitInput,
} from './calcVehicleMonth';
import type { VehicleReading } from './types';

const reading = (id: number, date: string, km: number | null, hours: number | null): VehicleReading => ({
  id, vehicle_id: 1, reading_date: date, odometer_km: km, engine_hours: hours, recorded_by: 'x', notes: null,
});

const unit = (over: Partial<VehicleMonthUnitInput> = {}): VehicleMonthUnitInput => ({
  vehicle: { id: 1, fleet_number: 'P09', plate: null, make_model: null, vehicle_type: 'Open truck', status: 'active' },
  readings: [],
  predecessor_km: { date: '2025-12-31', value: 9000 },
  predecessor_hours: { date: '2025-12-20', value: 470 },
  plan: null,
  service: null,
  ...over,
});

describe('checkpointsOf', () => {
  it('picks the highest-id row and flags per-meter disagreement', () => {
    const cps = checkpointsOf([
      reading(1, '2026-01-05', 9500, 480),
      reading(2, '2026-01-05', 9510, 480),
      reading(3, '2026-01-06', null, 490),
    ]);
    const d5 = cps.get('2026-01-05')!;
    expect(d5.rowId).toBe(2);
    expect(d5.km).toBe(9510);
    expect(d5.kmConflict).toBe(true);
    expect(d5.hoursConflict).toBe(false); // hours agree across the day's rows
    expect(cps.get('2026-01-06')!.rowId).toBe(3);
  });
});

describe('per-meter month chains', () => {
  it('a km-only day advances kilometres and leaves the hours chain untouched', () => {
    const row = buildVehicleMonthRow(unit({
      predecessor_hours: { date: '2025-12-31', value: 470 },
      readings: [reading(1, '2026-01-05', 9500, null), reading(2, '2026-01-09', 9600, 500)],
    }), '2026-01');
    expect(row.km.cells[4]).toMatchObject({ delta: 500, gapDays: 5 });
    expect(row.hours.cells[4]).toBeUndefined();
    // Hours delta is measured from its own predecessor (31 Dec), spanning the km-only days.
    expect(row.hours.cells[8]).toMatchObject({ delta: 30, gapDays: 9 });
    expect(row.km.total).toBe(600);
    expect(row.hours.total).toBe(30);
  });

  it('zero usage is a visible 0, distinct from a missing day', () => {
    const row = buildVehicleMonthRow(unit({
      predecessor_km: { date: '2025-12-31', value: 9000 },
      readings: [reading(1, '2026-01-02', 9000, null)],
    }), '2026-01');
    expect(row.km.cells[1]).toMatchObject({ delta: 0 });
    expect(row.km.total).toBe(0);
    expect(row.km.complete).toBe(true);
    expect(row.hours.total).toBeNull(); // never observed in month: no invented zero
  });

  it('marks only the affected meter incomplete when its interval crosses the boundary', () => {
    const row = buildVehicleMonthRow(unit({
      predecessor_km: { date: '2025-12-10', value: 8000 }, // crosses into January
      predecessor_hours: { date: '2025-12-31', value: 470 },
      readings: [reading(1, '2026-01-03', 9000, 480), reading(2, '2026-01-04', 9050, 485)],
    }), '2026-01');
    expect(row.km.cells[2]!.crossesBoundary).toBe(true);
    expect(row.km.complete).toBe(false);
    expect(row.km.total).toBe(50); // only the fully-in-month change
    expect(row.hours.complete).toBe(true);
    expect(row.hours.total).toBe(15);
  });

  it('a first observation with no predecessor is noBaseline for that meter only', () => {
    const row = buildVehicleMonthRow(unit({
      predecessor_km: null,
      readings: [reading(1, '2026-01-03', 100, 480)],
    }), '2026-01');
    expect(row.km.cells[2]).toMatchObject({ noBaseline: true });
    expect(row.km.complete).toBe(false);
    expect(row.hours.cells[2]).toMatchObject({ delta: 10 });
  });

  it('previousBefore/nextAfter are per meter', () => {
    const row = buildVehicleMonthRow(unit({
      readings: [reading(1, '2026-01-05', 9500, null), reading(2, '2026-01-09', null, 500)],
    }), '2026-01');
    expect(row.previousBefore('2026-01-09', 'km')).toMatchObject({ date: '2026-01-05', value: 9500 });
    expect(row.previousBefore('2026-01-09', 'hours')).toMatchObject({ date: '2025-12-20', value: 470 });
    expect(row.nextAfter('2026-01-05', 'hours')).toMatchObject({ date: '2026-01-09', value: 500 });
  });
});

describe('vehicleDayChanges', () => {
  const row = () => buildVehicleMonthRow(unit({
    readings: [reading(7, '2026-01-10', 9500, 480)],
  }), '2026-01');

  it('sends a km-only change with the checkpoint pair it was edited against', () => {
    const { ready, invalid } = vehicleDayChanges([
      { row: row(), date: '2026-01-11', draft: { km: '9600', hours: '' } },
    ]);
    expect(invalid).toEqual([]);
    expect(ready).toEqual([{
      vehicle_id: 1, odometer_km: 9600, expected_km: null, expected_hours: null,
    }]);
  });

  it('drops an unchanged meter but keeps the changed one', () => {
    const { ready, invalid } = vehicleDayChanges([
      { row: row(), date: '2026-01-10', draft: { km: '9500', hours: '485' } },
    ]);
    expect(invalid).toEqual([]);
    expect(ready).toEqual([{
      vehicle_id: 1, engine_hours: 485, expected_km: 9500, expected_hours: 480,
    }]);
  });

  it('rejects a km regression against the km predecessor (hours chain irrelevant)', () => {
    const { ready, invalid } = vehicleDayChanges([
      { row: row(), date: '2026-01-11', draft: { km: '9400', hours: '490' } },
    ]);
    expect(ready).toEqual([]);
    expect(invalid[0].message).toContain('below the previous reading on 2026-01-10');
  });

  it('blocks a meter whose same-day rows disagree, with the history message', () => {
    const r = buildVehicleMonthRow(unit({
      readings: [reading(1, '2026-01-10', 9500, 480), reading(2, '2026-01-10', 9510, 480)],
    }), '2026-01');
    const { ready, invalid } = vehicleDayChanges([
      { row: r, date: '2026-01-10', draft: { km: '9520', hours: '' } },
    ]);
    expect(ready).toEqual([]);
    expect(invalid[0].message).toContain('reading history');
  });

  it('skips untouched rows and rows typed back to the saved values', () => {
    const { ready, invalid } = vehicleDayChanges([
      { row: row(), date: '2026-01-11', draft: undefined },
      { row: row(), date: '2026-01-10', draft: { km: '9500', hours: '480' } },
      { row: row(), date: '2026-01-12', draft: { km: '', hours: '' } },
    ]);
    expect(ready).toEqual([]);
    expect(invalid).toEqual([]);
  });
});
