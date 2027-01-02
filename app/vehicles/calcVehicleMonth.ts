// app/vehicles/calcVehicleMonth.ts — the pure month maths behind the Vehicles
// Month view. Vehicles differ from compressors in one load-bearing way: each meter
// (odometer km, engine hours) is observed independently. A kilometres-only day is a
// complete observation for kilometres and no observation at all for engine hours;
// the two chains never substitute for each other.
//
// Canonical daily checkpoint: a vehicle may have several reading rows on one day
// (history is preserved). The checkpoint is the highest-id row — the same row the
// dashboard has always read. When same-day rows disagree on a meter, that meter's
// day is flagged `conflict`: the Month entry must not silently choose one; the
// operator reviews the vehicle's history instead (the server enforces the same).
//
// Totals honesty mirrors the compressor grid, per meter: a change after a gap is
// shown on its reading day marked with the span; a change whose interval crosses
// the month boundary is excluded from the exact total and marks it incomplete.
import type { ServicePlan, ServiceStatus, VehicleReading } from './types';

export type Meter = 'km' | 'hours';
export const METERS: Meter[] = ['km', 'hours'];
export const meterField = (m: Meter) => (m === 'km' ? 'odometer_km' : 'engine_hours') as 'odometer_km' | 'engine_hours';
export const meterLabel = (m: Meter) => (m === 'km' ? 'Odometer' : 'Engine hours');

export interface MeterPoint { date: string; value: number }

export interface VehicleMonthUnitInput {
  vehicle: { id: number; fleet_number: string; plate: string | null; make_model: string | null; vehicle_type: string; status: string };
  readings: VehicleReading[];
  predecessor_km: MeterPoint | null;
  predecessor_hours: MeterPoint | null;
  plan: ServicePlan | null;
  service: ServiceStatus | null;
}

export interface DayCheckpoint {
  date: string;
  rowId?: number;
  km: number | null;
  hours: number | null;
  rowCount: number;
  kmConflict: boolean;
  hoursConflict: boolean;
}

export interface MeterCell {
  delta?: number;
  gapDays?: number;
  crossesBoundary?: boolean;
  invalid?: boolean;
  noBaseline?: boolean;
}

export interface MeterMonth {
  /** Per calendar day (index 0 = the 1st); undefined when the meter was not observed that day. */
  cells: Array<MeterCell | undefined>;
  /** Exact in-month use, or null when the meter has no in-month observation to total. */
  total: number | null;
  complete: boolean;
}

export interface VehicleMonthRow {
  unit: VehicleMonthUnitInput;
  checkpoints: Map<string, DayCheckpoint>;
  km: MeterMonth;
  hours: MeterMonth;
  previousBefore: (date: string, meter: Meter) => MeterPoint | undefined;
  nextAfter: (date: string, meter: Meter) => MeterPoint | undefined;
}

const DAY_MS = 86_400_000;
const parseUtc = (d: string) => { const [y, m, day] = d.split('-').map(Number); return Date.UTC(y, m - 1, day); };
const daysBetween = (a: string, b: string) => Math.round((parseUtc(b) - parseUtc(a)) / DAY_MS);
const isoDay = (ms: number) => { const d = new Date(ms); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`; };

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function distinctValues(rows: VehicleReading[], field: 'odometer_km' | 'engine_hours'): number {
  return new Set(rows.map(r => r[field]).filter((v): v is number => v != null)).size;
}

/** The canonical checkpoint per date from raw history rows (highest id wins; disagreements flagged). */
export function checkpointsOf(readings: VehicleReading[]): Map<string, DayCheckpoint> {
  const byDate = new Map<string, VehicleReading[]>();
  for (const r of readings) {
    const list = byDate.get(r.reading_date) ?? [];
    list.push(r);
    byDate.set(r.reading_date, list);
  }
  const out = new Map<string, DayCheckpoint>();
  for (const [date, rows] of byDate) {
    const sorted = [...rows].sort((a, b) => a.id - b.id);
    const cp = sorted[sorted.length - 1];
    out.set(date, {
      date,
      rowId: cp.id,
      km: cp.odometer_km,
      hours: cp.engine_hours,
      rowCount: rows.length,
      kmConflict: distinctValues(rows, 'odometer_km') > 1,
      hoursConflict: distinctValues(rows, 'engine_hours') > 1,
    });
  }
  return out;
}

function buildMeterMonth(
  meter: Meter,
  checkpoints: Map<string, DayCheckpoint>,
  predecessor: MeterPoint | null,
  month: string,
  days: number,
): MeterMonth {
  const monthStart = `${month}-01`;
  const startMs = parseUtc(monthStart);
  const boundary = isoDay(startMs - DAY_MS);
  const field = meter === 'km' ? 'km' : 'hours';
  const observations: MeterPoint[] = [];
  if (predecessor) observations.push(predecessor);
  for (const cp of checkpoints.values()) {
    const value = cp[field];
    if (value != null) observations.push({ date: cp.date, value });
  }
  observations.sort((a, b) => a.date.localeCompare(b.date));

  const cells: Array<MeterCell | undefined> = Array.from({ length: days }, () => undefined);
  let total = 0;
  let observed = 0;
  let complete = true;
  observations.forEach((obs, idx) => {
    if (obs.date < monthStart) return; // predecessor: chain head only
    const dayIdx = Number(obs.date.slice(8)) - 1;
    if (dayIdx < 0 || dayIdx >= days) return;
    observed++;
    const prev = idx > 0 ? observations[idx - 1] : undefined;
    if (!prev) { cells[dayIdx] = { noBaseline: true }; complete = false; return; }
    const delta = Math.round((obs.value - prev.value) * 100) / 100;
    const crossesBoundary = prev.date < boundary;
    const invalid = delta < 0;
    cells[dayIdx] = { delta, gapDays: daysBetween(prev.date, obs.date), crossesBoundary, invalid };
    if (invalid || crossesBoundary) complete = false;
    else total = Math.round((total + delta) * 100) / 100;
  });
  return { cells, total: observed > 0 ? total : null, complete };
}

export function buildVehicleMonthRow(unit: VehicleMonthUnitInput, month: string): VehicleMonthRow {
  const days = daysInMonth(month);
  const checkpoints = checkpointsOf(unit.readings);
  const km = buildMeterMonth('km', checkpoints, unit.predecessor_km, month, days);
  const hours = buildMeterMonth('hours', checkpoints, unit.predecessor_hours, month, days);

  const points = (meter: Meter): MeterPoint[] => {
    const pred = meter === 'km' ? unit.predecessor_km : unit.predecessor_hours;
    const field = meter === 'km' ? 'km' : 'hours';
    const pts: MeterPoint[] = pred ? [pred] : [];
    for (const cp of checkpoints.values()) {
      const value = cp[field];
      if (value != null) pts.push({ date: cp.date, value });
    }
    return pts.sort((a, b) => a.date.localeCompare(b.date));
  };
  const previousBefore = (date: string, meter: Meter) =>
    points(meter).filter(p => p.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
  const nextAfter = (date: string, meter: Meter) =>
    points(meter).filter(p => p.date > date).sort((a, b) => a.date.localeCompare(b.date))[0];

  return { unit, checkpoints, km, hours, previousBefore, nextAfter };
}

export function buildVehicleMonth(units: VehicleMonthUnitInput[], month: string): VehicleMonthRow[] {
  return units.map(u => buildVehicleMonthRow(u, month));
}

export interface VehicleDayDraft { km: string; hours: string }

export interface VehicleChangedRow {
  vehicle_id: number;
  odometer_km?: number;
  engine_hours?: number;
  expected_km?: number | null;
  expected_hours?: number | null;
}

/** Parse a draft field: blank stays undefined (not entered), junk stays NaN (invalid). */
export function parseVehicleDraft(text: string): number | undefined {
  const t = text.trim();
  if (t === '') return undefined;
  return Number(t);
}

function meterConflict(row: VehicleMonthRow, date: string, meter: Meter): boolean {
  const cp = row.checkpoints.get(date);
  return !!cp && (meter === 'km' ? cp.kmConflict : cp.hoursConflict);
}

/**
 * Which drafted rows a day save sends. A completely blank row sends nothing. A meter
 * typed but unchanged versus the checkpoint is dropped; the other meter still sends.
 * Every sent row carries the checkpoint pair it was edited against so the server can
 * refuse to overwrite someone else's save. Invalid meters are reported per row with
 * the same wording the server uses; the row is not sent (its draft stays for fixing).
 */
export function vehicleDayChanges(
  entries: { row: VehicleMonthRow; date: string; draft: VehicleDayDraft | undefined }[],
): { ready: VehicleChangedRow[]; invalid: { vehicle_id: number; message: string }[] } {
  const ready: VehicleChangedRow[] = [];
  const invalid: { vehicle_id: number; message: string }[] = [];
  for (const { row, date, draft } of entries) {
    if (!draft) continue;
    const km = parseVehicleDraft(draft.km);
    const hours = parseVehicleDraft(draft.hours);
    if (km === undefined && hours === undefined) continue;
    const cp = row.checkpoints.get(date);
    const changed: Partial<Record<Meter, number>> = {};
    let problem: string | undefined;
    for (const meter of METERS) {
      const value = meter === 'km' ? km : hours;
      if (value === undefined) continue;
      const label = meterLabel(meter);
      const savedValue = cp ? (meter === 'km' ? cp.km : cp.hours) : null;
      if (savedValue != null && Number.isFinite(value) && Math.abs(value - savedValue) < 1e-9) continue;
      if (!Number.isFinite(value)) { problem = `${label} must be a number.`; break; }
      if (value < 0) { problem = `${label} cannot be negative.`; break; }
      if (meterConflict(row, date, meter)) {
        problem = `Several different ${meter === 'km' ? 'kilometre' : 'engine-hour'} readings exist for this day. Review the vehicle's reading history before saving.`;
        break;
      }
      const prev = row.previousBefore(date, meter);
      if (prev && value < prev.value) {
        problem = `${label} below the previous reading on ${prev.date} (${prev.value}). A lower meter needs review — check for a meter reset or replacement and record the evidence.`;
        break;
      }
      const next = row.nextAfter(date, meter);
      if (next && value > next.value) {
        problem = `${label} above the next saved reading on ${next.date} — correct one of them.`;
        break;
      }
      changed[meter] = value;
    }
    if (problem) { invalid.push({ vehicle_id: row.unit.vehicle.id, message: problem }); continue; }
    if (changed.km === undefined && changed.hours === undefined) continue;
    ready.push({
      vehicle_id: row.unit.vehicle.id,
      ...(changed.km !== undefined ? { odometer_km: changed.km } : {}),
      ...(changed.hours !== undefined ? { engine_hours: changed.hours } : {}),
      expected_km: cp?.km ?? null,
      expected_hours: cp?.hours ?? null,
    });
  }
  return { ready, invalid };
}
