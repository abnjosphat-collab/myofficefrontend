// app/timesheets/calcTotals.ts — NEC normal-hour Actual vs Reg (208 cap) vs overtime buckets.
import { overtimeMatchesTimesheetEmployee } from './employeeCode';
import { approvedOvertimeHours, OT_TYPE_TO_BUCKET } from './mergeEffectiveTimesheets';
import type { ApprovedOvertimeRecord, HourTotals, StatusKey, TimesheetEntry } from './types';
import { isNightExtensionExcluded } from './nightRosterOvertime';
import { moduleRecordIncluded } from './moduleApproval';

/** Full 18:00–06:00 night allowance window (12h). */
export const FULL_NIGHT_ALLOWANCE_HOURS = 12;

export const LEAVE_STATUSES = new Set<StatusKey>(['leave', 'sick', 'special_leave', 'training', 'maternity', 'study', 'lieu']);
export const DOUBLE_TIME_STATUSES = new Set<StatusKey>(['holiday', 'weekend']);
export const ZERO_HOUR_STATUSES = new Set<StatusKey>(['off', 'absent']);

export const NEC_REG_CAP = 208;

function parseClock(t: string): [number, number] {
  const parts = t.trim().split(':');
  if (parts.length < 2) return [NaN, NaN];
  return [Number(parts[0]), Number(parts[1])];
}

function endTimeFromStartAndHours(startHHMM: string, hours: number): string {
  const [h, m] = parseClock(startHHMM);
  if (Number.isNaN(h)) return '';
  const total = h * 60 + m + Math.round(hours * 60);
  const hh = Math.floor(total / 60) % 24;
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Total shift length on the clock (handles overnight). */
export function shiftClockHours(start: string, end: string): number {
  if (!start || !end) return 0;
  const [sh, sm] = parseClock(start);
  const [eh, em] = parseClock(end);
  if ([sh, sm, eh, em].some(Number.isNaN)) return 0;
  const s = sh + sm / 60;
  let e = eh + em / 60;
  if (e <= s) e += 24;
  return e - s;
}

/** End time is after midnight (e.g. 04:00) on a night roster. */
function isPostMidnightShiftEnd(end: string): boolean {
  const [h] = parseClock(end);
  return !Number.isNaN(h) && h < 12;
}

/** Overlap with 18:00–06:00 from roster start/end (same rules as the entry editor). */
export function calcNightHours(start: string, end: string): number {
  if (!start || !end) return 0;
  const [sh, sm] = parseClock(start);
  const [eh, em] = parseClock(end);
  if ([sh, sm, eh, em].some(Number.isNaN)) return 0;
  const s = sh + sm / 60;
  let e = eh + em / 60;
  if (e <= s) e += 24;
  const ov = (a: number, b: number) => Math.max(0, Math.min(e, b) - Math.max(s, a));
  return ov(0, 6) + ov(18, 24) + ov(24, 30);
}

export type RosterNightAllowanceEntry = Pick<
  TimesheetEntry,
  'nightshift_hours' | 'start_time' | 'end_time' | 'status' | 'nightshift_allowance'
> & {
  regular_hours?: number;
  overtime_hours?: number;
  holiday_overtime_hours?: number;
};

/** Module OT that starts before 06:00 — tail of a night roster on this payroll date. */
export function isEarlyMorningOvertimeStart(start?: string): boolean {
  if (!start?.trim()) return false;
  const [h] = parseClock(start);
  return !Number.isNaN(h) && h < 6;
}

/** Minutes on the payroll-date axis: 18:00 is 1080 and the night window runs to 06:00 next day (1800). */
export interface NightInterval { startMin: number; endMin: number }

const NIGHT_WINDOWS: ReadonlyArray<readonly [number, number]> = [[0, 360], [1080, 1800]];

function clockMinutes(t: string | undefined): number | null {
  if (!t?.trim()) return null;
  const [h, m] = parseClock(t);
  return Number.isNaN(h) || Number.isNaN(m) ? null : h * 60 + m;
}

function mergeNightIntervals(intervals: NightInterval[]): NightInterval[] {
  const sorted = [...intervals].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const merged: NightInterval[] = [];
  for (const iv of sorted) {
    const last = merged[merged.length - 1];
    if (last && iv.startMin <= last.endMin) last.endMin = Math.max(last.endMin, iv.endMin);
    else merged.push({ ...iv });
  }
  return merged;
}

function nightWindowOverlapMinutes(intervals: NightInterval[]): number {
  let total = 0;
  for (const iv of mergeNightIntervals(intervals)) {
    for (const [ws, we] of NIGHT_WINDOWS) total += Math.max(0, Math.min(iv.endMin, we) - Math.max(iv.startMin, ws));
  }
  return total;
}

/** Rostered shift on the payroll axis (a post-midnight end rolls into the next day, as calcNightHours). */
function rosterInterval(start: string, end: string): NightInterval {
  const s = clockMinutes(start) ?? 0;
  let e = clockMinutes(end) ?? 0;
  if (e <= s) e += 1440;
  return { startMin: s, endMin: e };
}

/**
 * One overtime record as a night-extension candidate interval, or null when it can never extend a
 * night roster (rejected, callout/breakdown/emergency, no start time, or no hours). Whether a
 * candidate actually extends a roster is decided per entry against the rostered shift.
 */
export function nightExtensionIntervalFor(ot: ApprovedOvertimeRecord): NightInterval | null {
  if (!moduleRecordIncluded(ot.status)) return null;
  if (isNightExtensionExcluded(ot)) return null;
  const start = clockMinutes(ot.start_time);
  const hours = approvedOvertimeHours(ot);
  if (start === null || !(hours > 0)) return null;
  // Pre-noon starts sit on the night that began the previous evening (04:00 → 28:00 on this axis).
  const startMin = start < 720 ? start + 1440 : start;
  return { startMin, endMin: startMin + Math.round(hours * 60) };
}

/** Extension-candidate intervals by payroll date for one employee, deduped by record id. */
export function buildNightExtensionByDate(
  humanEmpId: string,
  approved: ApprovedOvertimeRecord[],
  dbEmpId?: string,
  ambiguousCodes?: ReadonlySet<string>,
): Record<string, NightInterval[]> {
  const out: Record<string, NightInterval[]> = {};
  const seen = new Set<number>();
  approved.forEach(ot => {
    if (!overtimeMatchesTimesheetEmployee(ot, humanEmpId, dbEmpId, ambiguousCodes)) return;
    if (ot.id != null) {
      if (seen.has(ot.id)) return;
      seen.add(ot.id);
    }
    const iv = nightExtensionIntervalFor(ot);
    if (iv) (out[ot.date] ??= []).push(iv);
  });
  return out;
}

/**
 * Shift clock span for night overlap: the rostered shift (start and end as recorded; with no end, start plus the regular hours).
 * Qualifying module overtime that extends this shift joins it in rosterNightAllowanceHours; overtime on its own never does.
 */
export function resolveShiftTimesForNight(e: RosterNightAllowanceEntry): { start: string; end: string } | null {
  const st = e.start_time?.trim();
  if (!st) return null;
  let en = e.end_time?.trim() || '';
  const reg = e.regular_hours || 0;
  if (!en && reg > 0) en = endTimeFromStartAndHours(st, reg);
  else if (en && isPostMidnightShiftEnd(en) && reg > shiftClockHours(st, en) + 0.01) en = endTimeFromStartAndHours(st, reg); // regular hours are the shift: a stale end time does not shorten it
  if (!en) return null;
  return { start: st, end: en };
}

/** Whether roster clock times exist to compute the allowance from (legacy stored hours then cannot add on top). */
export function hasRosterTimesForNight(e: RosterNightAllowanceEntry): boolean {
  return resolveShiftTimesForNight(e) !== null;
}

export type NightAllowanceCalcOpts = {
  /** Extension-candidate overtime intervals for this date (see buildNightExtensionByDate). */
  nightExtensionIntervals?: NightInterval[];
};

/**
 * Night shift allowance (confirmed rule): rostered hours inside 18:00–06:00, plus qualifying module
 * overtime that extends that rostered night shift, for its actual worked time inside the window.
 * Overlapping roster/overtime time counts once (union). Extension requires roster evidence: the
 * rostered shift itself must reach into the window, and the overtime interval must overlap or abut
 * it. Callout/breakdown/emergency overtime is excluded at candidate building. Legacy behaviour is
 * unchanged when there are no roster times (stored hours count only when the allowance flag is set).
 */
export function rosterNightAllowanceHours(
  e: RosterNightAllowanceEntry,
  opts?: NightAllowanceCalcOpts,
): number {
  if (LEAVE_STATUSES.has(e.status) || ZERO_HOUR_STATUSES.has(e.status)) return 0;
  const times = resolveShiftTimesForNight(e);
  if (times) {
    const roster = rosterInterval(times.start, times.end);
    const intervals = [roster];
    if (nightWindowOverlapMinutes([roster]) > 0) {
      for (const iv of opts?.nightExtensionIntervals ?? []) {
        if (iv.startMin <= roster.endMin && iv.endMin >= roster.startMin) intervals.push(iv);
      }
    }
    return nightWindowOverlapMinutes(intervals) / 60;
  }
  const nh = e.nightshift_hours || 0;
  if (nh > 0 && e.nightshift_allowance) return nh;
  return 0;
}

export function deriveNightshiftAllowanceFlag(e: RosterNightAllowanceEntry): boolean {
  return rosterNightAllowanceHours(e) > 0;
}

export type SyncRosterNightOpts = NightAllowanceCalcOpts;

/** Align stored night fields with shift times (grid display + exports). */
export function syncRosterNightFields<T extends TimesheetEntry>(e: T, opts?: SyncRosterNightOpts): T {
  if (LEAVE_STATUSES.has(e.status) || ZERO_HOUR_STATUSES.has(e.status)) return e;
  const allow = rosterNightAllowanceHours(e, opts);
  if (allow > 0) {
    return { ...e, nightshift_hours: allow, nightshift_allowance: true };
  }
  // Roster times now compute no allowance: stale stored night hours must not keep charging.
  if (hasRosterTimesForNight(e) && (e.nightshift_hours || 0) > 0) {
    return { ...e, nightshift_hours: 0, nightshift_allowance: false };
  }
  return e;
}

export type CalcEmployeeTotalsOpts = {
  periodDates?: string[];
  /** NEC: Reg defaults to 208 when Actual < 208 unless the employee was Absent (not Off). */
  applyRegFloorWithoutAbsent?: boolean;
  /** Night-extension candidate overtime intervals by date (see buildNightExtensionByDate). */
  nightExtensionByDate?: Record<string, NightInterval[]>;
};

/** True if the employee has any deliberate **Absent** day in the period (Off/rest does not count). */
export function employeeHasAbsentInPeriod(
  empId: string,
  timesheets: TimesheetEntry[],
  periodDates: string[],
): boolean {
  const byDate = new Map(
    timesheets
      .filter(t => String(t.employee_id) === String(empId))
      .map(t => [t.date, t]),
  );
  return periodDates.some(d => {
    const e = byDate.get(d);
    return e != null && e.status === 'absent';
  });
}

/** @deprecated Use calcEmployeeTotals — kept for tests that target the cap helper directly. */
export const apply208 = (reg: number, ot15: number) =>
  reg <= NEC_REG_CAP ? { reg, ot15 } : { reg: NEC_REG_CAP, ot15: ot15 + (reg - NEC_REG_CAP) };

/** Whole days from date a to date b (YYYY-MM-DD), or null when either is unparseable. */
function daysBetweenDates(a: string, b: string): number | null {
  const parse = (v: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
  };
  const d = parse(b) - parse(a);
  return Number.isNaN(d) ? null : Math.round(d / 86400000);
}

export function calcEmployeeTotals(
  empId: string,
  timesheets: TimesheetEntry[],
  opts?: CalcEmployeeTotalsOpts,
): HourTotals {
  let normalSum = 0;
  let ot15Module = 0;
  let ot20 = 0;
  let night = 0;
  let standbyBonus = 0;
  let inStandbyRun = false;
  let standbyRunKey = '';
  let prevStandbyDate = '';
  let nightAllowanceBonus = 0;

  timesheets
    .filter(t => String(t.employee_id) === String(empId))
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach(e => {
      if (e.status === 'holiday') {
        // Worked public holiday (confirmed rule): every worked hour is at 2.0x AND the normal shift
        // hours stay in Normal/Actual (a 10h shift plus 2h overtime is 10 Normal and 12 at 2.0x).
        normalSum += e.regular_hours || 0;
        ot20 += (e.regular_hours || 0) + (e.overtime_hours || 0) + (e.holiday_overtime_hours || 0);
      } else if (DOUBLE_TIME_STATUSES.has(e.status)) {
        ot20 += (e.regular_hours || 0) + (e.overtime_hours || 0) + (e.holiday_overtime_hours || 0);
      } else {
        normalSum += e.regular_hours || 0;
        ot15Module += e.overtime_hours || 0;
        ot20 += e.holiday_overtime_hours || 0;
      }
      // Night allowance: rostered hours inside 18:00–06:00 plus qualifying extension overtime (union,
      // counted once). With roster times the computed figure is authoritative: legacy stored night
      // hours above it never add a second charge for the same hours.
      const nh = e.nightshift_hours || 0;
      const allowH = rosterNightAllowanceHours(e, { nightExtensionIntervals: opts?.nightExtensionByDate?.[e.date] });
      nightAllowanceBonus += allowH;
      if (!hasRosterTimesForNight(e) && nh > allowH) night += nh - allowH;
      // Standby: flat 8h once per distinct period. A run continues only across adjacent calendar
      // days in the same period: a date gap (even with no saved row) or a different explicitly
      // separate roster period starts a new 8h.
      if (e.standby_allowance) {
        const key = e._standbyPeriodId ?? '__manual__';
        const gap = prevStandbyDate ? daysBetweenDates(prevStandbyDate, e.date) : null;
        if (!inStandbyRun || key !== standbyRunKey || gap !== 1) standbyBonus += 8;
        inStandbyRun = true;
        standbyRunKey = key;
        prevStandbyDate = e.date;
      } else {
        inStandbyRun = false;
        standbyRunKey = '';
        prevStandbyDate = '';
      }
    });

  const actual = normalSum;
  let reg = Math.min(normalSum, NEC_REG_CAP);
  const periodDates = opts?.periodDates ?? [];
  const hasAbsent = periodDates.length > 0
    ? employeeHasAbsentInPeriod(empId, timesheets, periodDates)
    : false;
  if (opts?.applyRegFloorWithoutAbsent && !hasAbsent && actual < NEC_REG_CAP) {
    reg = NEC_REG_CAP;
  }
  const excess = Math.max(0, normalSum - NEC_REG_CAP);
  const ot15 = excess + ot15Module;

  return {
    reg,
    ot15,
    ot15Module,
    ot20,
    night,
    standbyBonus,
    nightAllowanceBonus,
    actual,
    excess,
    total: reg + ot15 + ot20 + night + standbyBonus + nightAllowanceBonus,
  };
}

/** Individual 1.5× module OT lines for Excel (approved OT entries, then any row-only remainder). */
export function moduleOt15FormulaAddends(
  dbEmpId: string,
  humanEmpId: string,
  timesheets: TimesheetEntry[],
  approvedOvertime: ApprovedOvertimeRecord[],
  periodDates: string[],
  ambiguousCodes?: ReadonlySet<string>,
): number[] {
  const periodSet = new Set(periodDates);
  const seenOtIds = new Set<number>();
  type Part = { date: string; order: number; hours: number };
  const parts: Part[] = [];
  let order = 0;

  approvedOvertime
    .filter(ot => {
      if (!moduleRecordIncluded(ot.status)) return false;
      if (!periodSet.has(ot.date)) return false;
      if (!overtimeMatchesTimesheetEmployee(ot, humanEmpId, dbEmpId, ambiguousCodes)) return false;
      return OT_TYPE_TO_BUCKET[ot.overtime_type] === 'ot15';
    })
    .sort((a, b) => a.date.localeCompare(b.date) || (a.id ?? 0) - (b.id ?? 0))
    .forEach(ot => {
      if (ot.id != null) {
        if (seenOtIds.has(ot.id)) return;
        seenOtIds.add(ot.id);
      }
      const h = approvedOvertimeHours(ot);
      if (h > 0) parts.push({ date: ot.date, order: order++, hours: h });
    });

  const approvedByDate = new Map<string, number>();
  parts.forEach(p => approvedByDate.set(p.date, (approvedByDate.get(p.date) || 0) + p.hours));

  timesheets
    .filter(t => String(t.employee_id) === String(dbEmpId) && periodSet.has(t.date))
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach(e => {
      if (DOUBLE_TIME_STATUSES.has(e.status)) return;
      const rowOt = e.overtime_hours || 0;
      const appr = approvedByDate.get(e.date) || 0;
      const rem = rowOt - appr;
      if (rem > 0.005) parts.push({ date: e.date, order: order++, hours: rem });
    });

  parts.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);

  const rowModuleTotal = timesheets
    .filter(t => String(t.employee_id) === String(dbEmpId) && periodSet.has(t.date))
    .reduce((s, e) => (DOUBLE_TIME_STATUSES.has(e.status) ? s : s + (e.overtime_hours || 0)), 0);
  const partSum = parts.reduce((s, p) => s + p.hours, 0);

  const perDayRowAddends = () => timesheets
    .filter(t => String(t.employee_id) === String(dbEmpId) && periodSet.has(t.date))
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap(e => {
      if (DOUBLE_TIME_STATUSES.has(e.status)) return [];
      const h = e.overtime_hours || 0;
      return h > 0 ? [Number(h.toFixed(2))] : [];
    });

  if (parts.length === 0 && rowModuleTotal > 0) return perDayRowAddends();
  if (Math.abs(partSum - rowModuleTotal) > 0.05) return perDayRowAddends();

  return parts.map(p => Number(p.hours.toFixed(2)));
}
