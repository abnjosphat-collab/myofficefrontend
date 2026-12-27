// app/timesheets/nightRosterOvertime.ts — which overtime records can never extend a rostered night
// shift for allowance purposes. Confirmed rule (owner, docs/handoffs/documentation-system-nec-rules):
// qualifying overtime that extends a rostered night shift accrues night allowance for its worked
// time inside 18:00–06:00, but callouts and breakdown overtime never do. Extension itself (same
// person and date, an overtime interval that overlaps or abuts the rostered shift) is proven in
// calcTotals against the roster evidence; an early start time or a generic overtime label alone
// is not evidence.
import type { ApprovedOvertimeRecord } from './types';

/** Callouts, breakdown work and emergency overtime never accrue night allowance as a roster extension. */
export function isNightExtensionExcluded(ot: ApprovedOvertimeRecord): boolean {
  const reason = ot.reason ?? '';
  return /call[ -]?out|breakdown/i.test(reason) || ot.overtime_type === 'emergency';
}
