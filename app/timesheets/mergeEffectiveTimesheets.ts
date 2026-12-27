// Merges saved timesheet rows with approved leave, approved overtime (Overtime module),
// shift-roster standby flags, and ZW public-holiday gaps. Overtime hours use the same
// calc as the Overtime page; standby is a separate flat allowance (see calcTotals.ts).
import { calcHours as calcOvertimeHours } from '@/lib/calcHours';
import { computeDayStatus } from '@/lib/calcShifts';
import type { ShiftAssignment } from '@/lib/shiftTypes';
import { zimHolidayName } from '@/lib/zimHolidays';
import { nightExtensionIntervalFor, syncRosterNightFields, type NightInterval } from './calcTotals';
import { normalizeTimesheetEmployeeCode, timesheetEmployeeCodesMatch } from './employeeCode';
import { addModuleApproval, moduleRecordIncluded } from './moduleApproval';
import { isTransferredLieuLeave, type ApprovedLeaveRecord, type ApprovedOvertimeRecord, type StatusKey, type TimesheetEntry } from './types';

function resolveDbEmployeeId(humanCode: string, employeeIdByHuman: Map<string, string>, ambiguousCodes?: ReadonlySet<string>): string | undefined {
  const norm = normalizeTimesheetEmployeeCode(humanCode);
  // A mine number shared by two register rows cannot join safely (F-6): stay unresolved.
  if (!norm || ambiguousCodes?.has(norm)) return undefined;
  return employeeIdByHuman.get(norm) ?? employeeIdByHuman.get(humanCode.trim());
}

export const OT_TYPE_TO_BUCKET: Record<string, 'ot15' | 'ot20'> = {
  weekend: 'ot20',
  holiday: 'ot20',
  regular: 'ot15',
  emergency: 'ot15',
  project: 'ot15',
  night: 'ot15',
};

/** Hours exactly as recorded in the Overtime module (prefer stored `hours`). */
export function approvedOvertimeHours(ot: ApprovedOvertimeRecord): number {
  if (ot.hours != null && !Number.isNaN(ot.hours)) return Math.max(0, ot.hours);
  return calcOvertimeHours(ot.start_time, ot.end_time);
}

/** Identity of the roster standby period covering a date, so explicitly separate adjacent periods
 *  (or a standby-type assignment) can be told apart from one continuous period in calcEmployeeTotals. */
function standbyPeriodIdFor(assignment: ShiftAssignment, dateStr: string): string | undefined {
  if (assignment.shift_type === 'standby') return `roster:${assignment.id}`;
  const p = (assignment.standby_periods || []).find(p => dateStr >= p.from && dateStr <= p.to);
  return p ? `roster:${assignment.id}:${p.from}:${p.to}` : undefined;
}

function isOnStandbyRoster(assignment: ShiftAssignment | undefined, dateStr: string): boolean {
  if (!assignment || assignment.is_active === false) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const status = computeDayStatus(assignment, new Date(y, m - 1, d));
  return status === 'standby' || status === 'on+standby';
}

function findShiftAssignment(assignments: ShiftAssignment[], humanEmployeeId: string): ShiftAssignment | undefined {
  const key = normalizeTimesheetEmployeeCode(humanEmployeeId);
  return assignments.find(a =>
    a.is_active !== false && timesheetEmployeeCodesMatch(a.employee_id || '', key),
  );
}

export interface MergeEffectiveTimesheetsInput {
  timesheets: TimesheetEntry[];
  approvedLeaves: ApprovedLeaveRecord[];
  approvedOvertime: ApprovedOvertimeRecord[];
  shiftAssignments: ShiftAssignment[];
  dayStrs: string[];
  rosterIds: string[];
  employeeIdByHuman: Map<string, string>;
  leaveTypeToStatus: Record<string, StatusKey>;
  statusLabel: (status: StatusKey) => string;
  /** Normalized mine numbers shared by two register rows; code-based joins stay unresolved (F-6). */
  ambiguousHumanCodes?: ReadonlySet<string>;
  /** Out-param: counts of included module records that could not be matched to Personnel and
   *  were therefore left off the timesheet (F-6). Counts only — never identifiers. */
  unresolvedModuleRecords?: { leaves: number; overtime: number; standby: number };
}

/** Is an overtime window (start to end) inside a shift's own times? Overnight on either side is handled; no shift times means it is not inside. */
function insideShift(shiftStart?: string, shiftEnd?: string, otStart?: string, otEnd?: string): boolean {
  const mins = (v?: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(v ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const s = mins(shiftStart); let e = mins(shiftEnd); const os = mins(otStart); let oe = mins(otEnd);
  if (s === null || e === null || os === null || oe === null) return false;
  if (e <= s) e += 1440;
  if (oe <= os) oe += 1440;
  return (os >= s && oe <= e) || (os + 1440 >= s && oe + 1440 <= e);
}

export function mergeEffectiveTimesheets(input: MergeEffectiveTimesheetsInput): TimesheetEntry[] {
  const {
    timesheets, approvedLeaves, approvedOvertime, shiftAssignments,
    dayStrs, rosterIds, employeeIdByHuman, leaveTypeToStatus, statusLabel,
    ambiguousHumanCodes, unresolvedModuleRecords: unresolved,
  } = input;
  const registerIds = new Set(employeeIdByHuman.values());

  const merged = new Map<string, TimesheetEntry>();
  timesheets.forEach(({ _moduleApproval: _oldApproval, ...ts }) => merged.set(`${ts.employee_id}:${ts.date}`, ts));

  const dayStrSet = new Set(dayStrs);
  const rosterIdSet = new Set(rosterIds);

  const seenLeaveIds = new Set<number>();
  approvedLeaves.forEach(lv => {
    if (!moduleRecordIncluded(lv.status)) return;
    if (isTransferredLieuLeave(lv)) return;
    if (lv.id != null) {
      if (seenLeaveIds.has(lv.id)) return;
      seenLeaveIds.add(lv.id);
    }
    const status = leaveTypeToStatus[lv.leave_type];
    if (!status) return;
    // Stable link first (F-6 follow-up), mine number as the historical fallback.
    const byDbId = lv.employee_db_id != null;
    const dbId = byDbId ? String(lv.employee_db_id) : resolveDbEmployeeId(lv.employee_id, employeeIdByHuman, ambiguousHumanCodes);
    if (!dbId) { if (unresolved) unresolved.leaves += 1; return; }
    if (byDbId && !registerIds.has(dbId) && !rosterIdSet.has(dbId)) { if (unresolved) unresolved.leaves += 1; return; }
    if (!rosterIdSet.has(dbId)) return;
    dayStrs.forEach(ds => {
      if (ds < lv.start_date || ds > lv.end_date) return;
      const key = `${dbId}:${ds}`;
      const existing = merged.get(key);
      const tag = `Auto: ${statusLabel(status)} (leave module)`;
      merged.set(key, {
        employee_id: parseInt(dbId, 10),
        date: ds,
        status,
        regular_hours: 8,
        overtime_hours: existing?.overtime_hours ?? 0,
        holiday_overtime_hours: existing?.holiday_overtime_hours ?? 0,
        nightshift_hours: existing?.nightshift_hours ?? 0,
        nightshift_allowance: existing?.nightshift_allowance ?? false,
        standby_allowance: existing?.standby_allowance ?? false,
        total_hours: 8 + (existing?.overtime_hours ?? 0) + (existing?.holiday_overtime_hours ?? 0)
          + (existing?.nightshift_hours ?? 0) + (existing?.callout_overtime_hours ?? 0),
        start_time: existing?.start_time,
        end_time: existing?.end_time,
        notes: existing?.notes?.includes(tag) ? existing.notes : existing?.notes ? `${existing.notes}; ${tag}` : tag,
        id: existing?.id,
        _auto: existing?.id ? undefined : 'leave',
        _moduleApproval: addModuleApproval(existing?._moduleApproval, lv.status),
      });
    });
  });

  // Overtime module is authoritative per day — SET totals from approved records (deduped by id).
  // Do not add on top of saved row overtime_hours (that double-counts when rows already persisted module OT).
  type ModuleOtDay = { ot15: number; ot20: number; tags: string[]; approval?: TimesheetEntry['_moduleApproval'] };
  const moduleOtByKey = new Map<string, ModuleOtDay>();
  const holidayOtWindows = new Map<string, Array<{ start?: string; end?: string; hours: number }>>();
  const seenOvertimeIds = new Set<number>();
  approvedOvertime.forEach(ot => {
    if (!moduleRecordIncluded(ot.status)) return;
    if (ot.id != null) {
      if (seenOvertimeIds.has(ot.id)) return;
      seenOvertimeIds.add(ot.id);
    }
    const byDbId = ot.employee_db_id != null;
    const dbId = byDbId ? String(ot.employee_db_id) : resolveDbEmployeeId(ot.employee_id, employeeIdByHuman, ambiguousHumanCodes);
    if (!dbId) { if (unresolved && dayStrSet.has(ot.date)) unresolved.overtime += 1; return; }
    // A stored database link to nobody in the register is stale, not a silent non-roster skip.
    if (byDbId && !registerIds.has(dbId) && !rosterIdSet.has(dbId) && dayStrSet.has(ot.date)) { if (unresolved) unresolved.overtime += 1; }
    if (!rosterIdSet.has(dbId) || !dayStrSet.has(ot.date)) return;
    const bucket = OT_TYPE_TO_BUCKET[ot.overtime_type];
    if (!bucket) return;
    const hours = approvedOvertimeHours(ot);
    if (hours <= 0) return;
    const key = `${dbId}:${ot.date}`;
    const acc = moduleOtByKey.get(key) ?? { ot15: 0, ot20: 0, tags: [] };
    if (bucket === 'ot20') {
      acc.ot20 += hours;
      holidayOtWindows.set(key, [...(holidayOtWindows.get(key) ?? []), { start: ot.start_time, end: ot.end_time, hours }]);
    } else acc.ot15 += hours;
    acc.approval = addModuleApproval(acc.approval, ot.status);
    if (ot.reason?.trim()) {
      const tag = `OT (${ot.overtime_type}): ${ot.reason.trim()}`;
      if (!acc.tags.some(t => t === tag)) acc.tags.push(tag);
    }
    moduleOtByKey.set(key, acc);
  });

  moduleOtByKey.forEach((totals, key) => {
    const [dbId, date] = key.split(':');
    const existing = merged.get(key);
    const base: TimesheetEntry = existing ?? {
      employee_id: parseInt(dbId, 10),
      date,
      status: 'work',
      regular_hours: 0,
      overtime_hours: 0,
      holiday_overtime_hours: 0,
      nightshift_hours: 0,
      total_hours: 0,
      standby_allowance: false,
    };
    let notes = base.notes ?? '';
    totals.tags.forEach(tag => {
      notes = notes.includes(tag) ? notes : notes ? `${notes}; ${tag}` : tag;
    });
    merged.set(key, {
      ...base,
      overtime_hours: totals.ot15,
      holiday_overtime_hours: totals.ot20,
      total_hours: (base.regular_hours || 0) + totals.ot15 + totals.ot20
        + (base.nightshift_hours || 0) + (base.callout_overtime_hours || 0),
      notes: notes || base.notes,
      _auto: base._auto === 'leave' ? 'both' : base.id ? base._auto : 'overtime',
      _moduleApproval: {
        approved: (base._moduleApproval?.approved ?? 0) + (totals.approval?.approved ?? 0),
        pending: (base._moduleApproval?.pending ?? 0) + (totals.approval?.pending ?? 0),
      },
    });
  });

  dayStrs.forEach(ds => {
    const holidayName = zimHolidayName(ds);
    if (!holidayName) return;
    rosterIds.forEach(id => {
      const key = `${id}:${ds}`;
      if (merged.has(key)) return;
      merged.set(key, {
        employee_id: parseInt(id, 10),
        date: ds,
        status: 'holiday_paid',
        regular_hours: 8,
        overtime_hours: 0,
        holiday_overtime_hours: 0,
        nightshift_hours: 0,
        total_hours: 8,
        standby_allowance: false,
        notes: `Auto: Paid Public Holiday (${holidayName})`,
        _auto: 'holiday',
      });
    });
  });

  rosterIds.forEach(dbId => {
    const humanId = [...employeeIdByHuman.entries()].find(([, v]) => v === dbId)?.[0];
    if (!humanId) return;
    const assignment = findShiftAssignment(shiftAssignments, humanId);
    dayStrs.forEach(ds => {
      if (!isOnStandbyRoster(assignment, ds)) return;
      const key = `${dbId}:${ds}`;
      const existing = merged.get(key);
      const periodId = assignment ? standbyPeriodIdFor(assignment, ds) : undefined;
      if (existing?.id) {
        if (!existing.standby_allowance || existing._standbyPeriodId !== periodId) {
          merged.set(key, { ...existing, standby_allowance: true, _standbyPeriodId: periodId });
        }
        return;
      }
      const base: TimesheetEntry = existing ?? {
        employee_id: parseInt(dbId, 10),
        date: ds,
        status: 'work',
        regular_hours: 0,
        overtime_hours: 0,
        holiday_overtime_hours: 0,
        nightshift_hours: 0,
        total_hours: 0,
        standby_allowance: false,
      };
      merged.set(key, {
        ...base,
        standby_allowance: true,
        _standbyPeriodId: periodId,
        notes: base.notes?.includes('Standby roster') ? base.notes : base.notes ? `${base.notes}; Standby roster` : 'Auto: Standby roster',
      });
    });
  });

  // Roster assignments naming nobody in the register cannot join (F-6); count them once each.
  // Assignments for register people outside this roster (e.g. salaried) are ordinary, not counted.
  if (unresolved) {
    shiftAssignments.forEach(a => {
      if (a.is_active === false) return;
      const norm = normalizeTimesheetEmployeeCode(a.employee_id || '');
      if (norm && !ambiguousHumanCodes?.has(norm) && !employeeIdByHuman.has(norm)) unresolved.standby += 1;
    });
  }

  // Night-extension candidates by employee:date (deduped by record id). Roster evidence and
  // abutment are applied per entry in rosterNightAllowanceHours; callout/breakdown/emergency
  // records never become candidates (nightExtensionIntervalFor).
  const nightExtensionByKey = new Map<string, NightInterval[]>();
  const seenExtensionIds = new Set<number>();
  approvedOvertime.forEach(ot => {
    if (!moduleRecordIncluded(ot.status)) return;
    const iv = nightExtensionIntervalFor(ot);
    if (!iv) return;
    const dbId = ot.employee_db_id != null ? String(ot.employee_db_id) : resolveDbEmployeeId(ot.employee_id, employeeIdByHuman, ambiguousHumanCodes);
    if (!dbId || !rosterIdSet.has(dbId) || !dayStrSet.has(ot.date)) return;
    if (ot.id != null) {
      if (seenExtensionIds.has(ot.id)) return;
      seenExtensionIds.add(ot.id);
    }
    const key = `${dbId}:${ot.date}`;
    nightExtensionByKey.set(key, [...(nightExtensionByKey.get(key) ?? []), iv]);
  });

  return [...merged.values()].map(raw => {
    // Worked public holiday: every hour worked is paid at 2.0x, so the 2.0x column carries the whole day, never just the extra. The hours
    // also stay in the normal column, which counts the shift. The day is the shift (regular hours, plus module 1.5x) and any holiday overtime
    // that falls outside the shift's own times; overtime inside the shift (a night shift's 04:00 to 07:00 tail) is already in those hours.
    // A larger figure already in 2.0x (a scan's) is kept. Leave, off days, the auto paid holiday and weekend/holiday statuses are untouched.
    const rawKey = `${raw.employee_id}:${raw.date}`;
    const outsideOt20 = (holidayOtWindows.get(rawKey) ?? []).reduce((sum, w) => sum + (insideShift(raw.start_time, raw.end_time, w.start, w.end) ? 0 : w.hours), 0);
    const worked = (raw.regular_hours || 0) + (raw.overtime_hours || 0) + outsideOt20;
    const mirror = raw.status === 'work' && !!zimHolidayName(raw.date) && worked > 0 && (raw.holiday_overtime_hours || 0) < worked;
    const e: TimesheetEntry = mirror
      ? { ...raw, holiday_overtime_hours: worked, total_hours: (raw.regular_hours || 0) + (raw.overtime_hours || 0) + worked + (raw.nightshift_hours || 0) + (raw.callout_overtime_hours || 0) }
      : raw;
    const key = `${e.employee_id}:${e.date}`;
    return syncRosterNightFields(e, { nightExtensionIntervals: nightExtensionByKey.get(key) });
  });
}
