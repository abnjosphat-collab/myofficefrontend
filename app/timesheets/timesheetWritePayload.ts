import { syncRosterNightFields } from './calcTotals';
import type { TimesheetEntry } from './types';

/** Fields the API accepts — strip grid-only `_auto` and accidental `id` on create. */
export function timesheetWritePayload(
  entry: Omit<TimesheetEntry, 'id'> & { id?: number; _auto?: TimesheetEntry['_auto'] },
): Omit<TimesheetEntry, 'id'> {
  const synced = syncRosterNightFields(entry as TimesheetEntry);
  const {
    id: _id,
    _auto: _autoFlag,
    _moduleApproval: _moduleApproval,
    ...rest
  } = synced as TimesheetEntry;
  return {
    ...rest,
    overtime_periods: rest.overtime_periods ?? [],
    callout_overtime_hours: rest.callout_overtime_hours ?? 0,
    callout_count: rest.callout_count ?? 0,
  };
}

/** Fill targets the SAVED base only — never the effective overlay. Projected module
 *  overtime, reasons, source approvals, standby and callout live in the read projection
 *  (effective) and must never leak into a write: every write path resolves the target
 *  here and builds a base-only row from it (newRowFromNormalHours / applyNormalHoursFill /
 *  applyOffFill). Protection against leave-covered days still reads the effective row —
 *  see isFillProtectedTarget at the fill call site. */
export function resolveFillTargetEntry(
  empId: string,
  date: string,
  saved: TimesheetEntry[],
  effective: TimesheetEntry[],
): TimesheetEntry | undefined {
  const sid = String(empId);
  const persisted = saved.find(ts => String(ts.employee_id) === sid && ts.date === date);
  if (persisted) return persisted;
  const merged = effective.find(ts => String(ts.employee_id) === sid && ts.date === date);
  if (!merged) return undefined;
  if (merged._auto) return { ...merged, id: undefined };
  return merged;
}
