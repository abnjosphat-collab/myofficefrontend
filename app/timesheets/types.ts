// app/timesheets/types.ts — the timesheets page's data model: employee/entry/period
// shapes and the leave/overtime records projected onto the grid. Split out of page.tsx
// as part of the standing "decompose on touch" convention. Component *prop* interfaces
// (BulkAssignDialogProps and the rest, mostly inline-destructured) stay in page.tsx —
// they're coupled to one component, not the page's data contract. EntryForm and RowData
// are included here (not prop types) since, like ppe's FormState, they mirror a
// create/display data shape rather than describing a component's own props.
import type { ElementType } from 'react';
import type { ModuleApprovalSummary } from './moduleApproval';

export interface Employee {
  id: string; employeeId: string; name: string; position: string;
  department: string; email: string; is_active: boolean;
  employmentType: 'NEC' | 'SALARIED' | '';
  /** Left the company: kept off the automatic roster, still addable by hand. */
  archived?: boolean;
}

// Legacy shape — no longer created by the UI (overtime is entered exclusively in the
// Overtime module now; see effectiveTimesheets in page.tsx). Kept only so old saved
// records that still carry this field don't break the type.
export interface OvertimePeriodData {
  start_time: string; end_time: string; overtime_type: '1.5x' | '2.0x';
  overtime_hours?: number; nightshift_hours?: number; reason?: string;
}

export interface TimesheetEntry {
  id?: number; employee_id: number; date: string; start_time?: string; end_time?: string;
  regular_hours: number; overtime_hours?: number; holiday_overtime_hours?: number;
  nightshift_hours?: number; standby_allowance?: boolean; nightshift_allowance?: boolean; total_hours?: number;
  status: StatusKey; notes?: string; overtime_periods?: OvertimePeriodData[];
  callout_overtime_hours?: number; callout_count?: number;
  updated_at?: string;
  /** Sent back on a save as the updated_at the row had when the editor OPENED, so a stale
   *  copy is refused (409). Null on create means "no saved row existed at open" (F-4). */
  expected_updated_at?: string | null;
  /** Client-side only — this cell was derived from approved leave/overtime (or, for
   *  'holiday', an un-touched Zimbabwe public holiday auto-credited 8h), not saved by a
   *  person. No `id`, so it isn't in the DB yet: clicking it opens the editor pre-filled,
   *  and saving turns it into a real entry. Never sent to the backend. */
  _auto?: 'leave' | 'overtime' | 'both' | 'holiday';
  /** Rebuilt from source modules on each merge; never persisted or drag-copied. */
  _moduleApproval?: ModuleApprovalSummary;
  /** Roster standby period identity from the shift assignment; rebuilt on each merge, never persisted. */
  _standbyPeriodId?: string;
}

/** Minimal shape pulled from the Leaves page's records — only what's needed to project an
 *  approved leave onto the timesheet grid. */
export interface ApprovedLeaveRecord {
  id?: number;
  /** Stable register link stamped by the backend beside the mine number (null on rows
   *  predating it, or when the number was ambiguous at stamp time). Preferred over the code. */
  employee_db_id?: number | string | null;
  employee_id: string; leave_type: string; start_date: string; end_date: string; status: string;
  reason?: string;
  /** Set only on lieu leave transferred from the Overtime module (take-as-leave): the OT record it pays off. */
  overtime_id?: number | null;
}

/** A leave transferred from overtime never shows on timesheets: the time off was earned by worked hours, not lost to absence. */
export const isTransferredLieuLeave = (leave: ApprovedLeaveRecord): boolean => leave.overtime_id != null;

/** Minimal shape pulled from the Overtime page's records — only what's needed to add
 *  approved overtime hours onto the timesheet grid. */
export interface ApprovedOvertimeRecord {
  id?: number;
  employee_db_id?: number | null;
  employee_id: string; overtime_type: string; date: string; start_time?: string; end_time?: string; status: string;
  /** Set when the overtime entry was logged via the "pressed for time" hours-only fast path. */
  hours?: number;
  reason?: string;
}

export interface Period { start: Date; end: Date; }
export interface EditCell { employee: Employee; date: Date; entry?: TimesheetEntry; }
export interface HourTotals {
  reg: number; ot15: number;
  /** Module / row-stored overtime at 1.5× (excludes normal excess over 208). */
  ot15Module?: number;
  ot20: number; night: number; standbyBonus: number;
  /** Rostered 18:00–06:00 hours plus qualifying extension overtime (`rosterNightAllowanceHours` in calcTotals.ts) — never callout/breakdown OT. */
  nightAllowanceBonus: number;
  /** Uncapped sum of normal (regular) hours for the period — includes leave-as-8h via regular_hours
   *  and worked-holiday normal shift hours (also paid at 2.0×); excludes worked weekends (2.0× only). */
  actual: number;
  /** Normal hours above {@link NEC_REG_CAP} before module OT — subset of ot15, for display. */
  excess?: number;
  total: number;
}

export const NEC_REG_CAP = 208;

/** 'holiday' = worked ON a public holiday (2.0x, "PPH"). 'holiday_paid' = the holiday
 *  passed with no entry, auto-credited 8 regular hours (see lib/zimHolidays.ts +
 *  effectiveTimesheets in page.tsx). */
export type StatusKey = 'work' | 'leave' | 'sick' | 'special_leave' | 'holiday' | 'holiday_paid' | 'training' | 'off' | 'absent' | 'weekend' | 'maternity' | 'study' | 'lieu';

export interface StatusConfig { label: string; hex: string; Icon: ElementType; }

/** TimesheetEntryDialog's local form state — mirrors the create/update payload shape. */
export interface EntryForm {
  start_time: string; end_time: string; regular_hours: number;
  nightshift_hours: number; status: StatusKey; standby_allowance: boolean; nightshift_allowance: boolean;
  notes: string; /** Typed text, parsed at the edge. */ callout_overtime_hours: string; /** Typed text, parsed at the edge. */ callout_count: string;
}

/** DownloadDialog's per-day display row, built from a TimesheetEntry for one employee. */
export interface RowData { day: string; date: string; status: string; start: string; end: string; reg: string; ot15: string; ot20: string; night: string; notes: string; }
