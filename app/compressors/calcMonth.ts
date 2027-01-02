// app/compressors/calcMonth.ts — the pure month-grid maths behind the one-screen
// daily readings entry: per-day changes from cumulative meters, month totals that
// stay honest across gaps and month boundaries, per-row service status, and the
// draft diff that decides which rows a day save actually sends.
//
// Rules the calculations enforce (see docs in START_HERE brief):
// - A repeated meter is a valid zero-change day; a blank day is missing, never zero.
// - A change after a gap is shown on the day it was read and marked as spanning the
//   gap; it is never spread across the missing days.
// - A change whose interval crosses the month boundary is not charged to either month
//   as an exact figure: it is excluded and the month total is marked incomplete.
// - Legacy incompatible intervals (a meter going backwards, or loaded change above
//   running change) are flagged for review and excluded from exact totals.
// - Service status follows the confirmed milestone ladder: a milestone counts as
//   done only with a completed service at or past it; reaching or crossing the next
//   uncompleted milestone is due, never silently fine.
import { SERVICE_INTERVALS, readingProblems } from './calcCompressors';

export interface MonthReading {
  date: string;
  total_running_hours: number;
  total_loaded_hours: number;
  updated_at?: string | null;
}

export interface MonthUnitInput {
  compressor_id: number;
  name: string;
  initial_running?: number | null;
  initial_loaded?: number | null;
  predecessor?: { date: string; total_running_hours: number; total_loaded_hours: number } | null;
  readings: MonthReading[];
  completions: { at_hours?: number | null; service_type?: string | null }[];
}

export interface MonthCell {
  date: string;
  reading?: MonthReading;
  runDelta?: number;
  loadDelta?: number;
  /** Days between the previous reading and this one (1 = the very next day). */
  gapDays?: number;
  /** The interval started before this month, so the change belongs to neither month exactly. */
  crossesBoundary?: boolean;
  /** Stored meters that cannot both be right (backwards, or loaded change above running). */
  invalid?: boolean;
  /** A reading exists but no earlier meter/baseline exists to change against. */
  noBaseline?: boolean;
}

export interface MonthTotals { running: number; loaded: number; complete: boolean }

export type ServiceKind = 'due' | 'due-soon' | 'ok' | 'review';

export interface ServiceStatus {
  kind: ServiceKind;
  label: string;
  milestone?: number;
  hoursLeft?: number | null;
}

export interface MonthRow {
  unit: MonthUnitInput;
  cells: MonthCell[];
  totals: MonthTotals;
  /** Latest known running meter: last in-month reading, else predecessor/initials. */
  currentRunning: number | null;
  /** The totals the selected day's entry is checked against (latest reading before it). */
  previousBefore: (date: string) => { total_running_hours: number; total_loaded_hours: number; date: string } | undefined;
  service: ServiceStatus;
}

const DAY_MS = 86_400_000;
const parseUtc = (d: string) => { const [y, m, day] = d.split('-').map(Number); return Date.UTC(y, m - 1, day); };
const daysBetween = (a: string, b: string) => Math.round((parseUtc(b) - parseUtc(a)) / DAY_MS);
const isoDay = (ms: number) => { const d = new Date(ms); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`; };

/** Days in `month` (YYYY-MM) — a pure calendar fact, February included. */
export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The calendar month before `month` and after it, as YYYY-MM. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

interface Baseline { date: string; running: number; loaded: number }

function baselineOf(unit: MonthUnitInput, monthStart: string): Baseline | undefined {
  if (unit.predecessor) {
    return { date: unit.predecessor.date, running: unit.predecessor.total_running_hours, loaded: unit.predecessor.total_loaded_hours };
  }
  if (unit.initial_running != null || unit.initial_loaded != null) {
    // The starting meter sits at the month boundary: the first in-month change is
    // wholly inside the month (its interval ends on the reading date).
    return { date: isoDay(parseUtc(monthStart) - DAY_MS), running: unit.initial_running ?? 0, loaded: unit.initial_loaded ?? 0 };
  }
  return undefined;
}

/**
 * Compact service status for one row. `currentRunning` null means no meter is on
 * record at all (review). Due-soon reuses the established urgency threshold:
 * 30 days at the assumed 8 running hours a day (240 h), matching the register's
 * "services due soon" band.
 */
export function serviceStatus(
  currentRunning: number | null,
  completions: { at_hours?: number | null }[],
  milestones: readonly number[] = SERVICE_INTERVALS,
): ServiceStatus {
  if (currentRunning == null || !Number.isFinite(currentRunning)) {
    return { kind: 'review', label: 'Service plan unconfirmed — no meter on record' };
  }
  const doneAt = completions.map(c => c.at_hours).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const next = milestones.find(m => !doneAt.some(at => at >= m));
  if (next === undefined) {
    return { kind: 'review', label: `Past the final ${milestones[milestones.length - 1]} h milestone — plan unconfirmed` };
  }
  if (currentRunning >= next) {
    const over = Math.round((currentRunning - next) * 10) / 10;
    return {
      kind: 'due',
      milestone: next,
      hoursLeft: 0,
      label: over > 0 ? `Service due — ${next} h (${over} h over)` : `Service due now — ${next} h`,
    };
  }
  const left = Math.round((next - currentRunning) * 10) / 10;
  return {
    kind: left <= 240 ? 'due-soon' : 'ok',
    milestone: next,
    hoursLeft: left,
    label: `${left} h to ${next} h service`,
  };
}

/** Build one grid row per unit for `month` (YYYY-MM), cells in calendar order. */
export function buildMonthRow(unit: MonthUnitInput, month: string): MonthRow {
  const days = daysInMonth(month);
  const monthStart = `${month}-01`;
  const startMs = parseUtc(monthStart);
  const byDate = new Map<string, MonthReading>();
  for (const r of unit.readings) byDate.set(r.date, r);
  const sorted = [...unit.readings].sort((a, b) => a.date.localeCompare(b.date));

  const chain: Baseline[] = [];
  const base = baselineOf(unit, monthStart);
  if (base) chain.push(base);
  for (const r of sorted) chain.push({ date: r.date, running: r.total_running_hours, loaded: r.total_loaded_hours });

  const cells: MonthCell[] = [];
  const totals: MonthTotals = { running: 0, loaded: 0, complete: true };
  for (let i = 0; i < days; i++) {
    const date = isoDay(startMs + i * DAY_MS);
    const reading = byDate.get(date);
    if (!reading) { cells.push({ date }); continue; }
    const idx = chain.findIndex(c => c.date === date && c.running === reading.total_running_hours && c.loaded === reading.total_loaded_hours);
    const prev = idx > 0 ? chain[idx - 1] : undefined;
    if (!prev) { cells.push({ date, reading, noBaseline: true }); totals.complete = false; continue; }
    const runDelta = Math.round((reading.total_running_hours - prev.running) * 100) / 100;
    const loadDelta = Math.round((reading.total_loaded_hours - prev.loaded) * 100) / 100;
    const crossesBoundary = prev.date < isoDay(startMs - DAY_MS);
    const invalid = runDelta < 0 || loadDelta < 0 || loadDelta > runDelta;
    cells.push({ date, reading, runDelta, loadDelta, gapDays: daysBetween(prev.date, date), crossesBoundary, invalid });
    if (invalid || crossesBoundary) totals.complete = false;
    else { totals.running = Math.round((totals.running + runDelta) * 100) / 100; totals.loaded = Math.round((totals.loaded + loadDelta) * 100) / 100; }
  }

  const last = sorted[sorted.length - 1];
  const currentRunning = last ? last.total_running_hours : (base ? base.running : null);
  const previousBefore = (date: string) => {
    const prior = chain.filter(c => c.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
    return prior ? { total_running_hours: prior.running, total_loaded_hours: prior.loaded, date: prior.date } : undefined;
  };
  return { unit, cells, totals, currentRunning, previousBefore, service: serviceStatus(currentRunning, unit.completions) };
}

export function buildMonth(units: MonthUnitInput[], month: string): MonthRow[] {
  return units.map(u => buildMonthRow(u, month));
}

/** Parse a draft field: blank stays undefined (missing), junk stays NaN (invalid). */
export function parseDraft(text: string): number | undefined {
  const t = text.trim();
  if (t === '') return undefined;
  return Number(t);
}

export interface DayDraft { running: string; loaded: string }

export interface ChangedRow {
  compressor_id: number;
  running: number;
  loaded: number;
  expected_updated_at?: string | null;
}

/**
 * Which drafted rows a day save should send: only rows actually changed versus what
 * is saved. A row with one field still blank cannot be sent (listed in `incomplete`
 * so the screen can say so); a row failing the shared reading rules is listed in
 * `invalid` with the same message the drawer and server use.
 */
export function dayChanges(
  entries: { row: MonthRow; date: string; draft: DayDraft | undefined }[],
): { ready: ChangedRow[]; incomplete: number[]; invalid: { compressor_id: number; message: string }[] } {
  const ready: ChangedRow[] = [];
  const incomplete: number[] = [];
  const invalid: { compressor_id: number; message: string }[] = [];
  for (const { row, date, draft } of entries) {
    if (!draft) continue;
    const saved = row.cells.find(c => c.date === date)?.reading;
    const running = parseDraft(draft.running);
    const loaded = parseDraft(draft.loaded);
    const savedRun = saved?.total_running_hours;
    const savedLoad = saved?.total_loaded_hours;
    const touched = !!draft.running.trim() || !!draft.loaded.trim();
    if (!touched) continue;
    const unchanged = savedRun !== undefined && running !== undefined && loaded !== undefined
      && Math.abs(running - savedRun) < 1e-9 && Math.abs(loaded - savedLoad!) < 1e-9;
    if (unchanged) continue;
    if (running === undefined || loaded === undefined) { incomplete.push(row.unit.compressor_id); continue; }
    const problems = readingProblems(row.previousBefore(date), running, loaded);
    const first = problems.running ?? problems.loaded;
    if (first) { invalid.push({ compressor_id: row.unit.compressor_id, message: first }); continue; }
    ready.push({
      compressor_id: row.unit.compressor_id,
      running,
      loaded,
      ...(saved ? { expected_updated_at: saved.updated_at ?? null } : {}),
    });
  }
  return { ready, incomplete, invalid };
}
