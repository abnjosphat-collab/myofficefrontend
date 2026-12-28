// app/timesheets/needsReview.ts — the pre-export worklist, derived from the
// data already on screen (saved rows plus the effective merge). Nothing is
// stored: a finding is a missing working day, a source-derived day that is
// not saved on the timesheet yet, or a day whose source record is still
// pending approval (provisional). Saved rows are never findings. The pattern
// proposal mirrors BulkAssign's approach: only a person's own dominant saved
// shift pattern is proposed, for still-missing weekdays, and applying goes
// through the same bulk-save path as every other write. No NEC rule changes.
import { toLocalISODate } from '@/lib/dates';
import { isMissingWorkingDay } from './completion';
import { settle, toEntry } from './entryForm';
import type { EntryForm, TimesheetEntry } from './types';

export type ReviewKind = 'missing' | 'derived' | 'pending';

export interface ReviewFinding {
  employeeId: string;
  dateStr: string;
  kind: ReviewKind;
  label: string;
}

const DERIVED_SOURCE: Record<string, string> = {
  leave: 'approved leave', overtime: 'the Overtime module', holiday: 'the public holiday', both: 'leave and overtime',
};

export function buildReviewFindings(opts: {
  employeeIds: readonly string[];
  days: readonly Date[];
  saved: readonly TimesheetEntry[];
  effective: readonly TimesheetEntry[];
  todayStr: string;
}): ReviewFinding[] {
  const { employeeIds, days, saved, effective, todayStr } = opts;
  const savedKeys = new Set(saved.map(s => `${s.employee_id}:${s.date}`));
  const effByKey = new Map(effective.map(e => [`${e.employee_id}:${e.date}`, e]));
  const findings: ReviewFinding[] = [];
  for (const employeeId of employeeIds) {
    for (const day of days) {
      const dateStr = toLocalISODate(day);
      const key = `${employeeId}:${dateStr}`;
      const eff = effByKey.get(key);
      if (eff?._moduleApproval && eff._moduleApproval.pending > 0) {
        findings.push({ employeeId, dateStr, kind: 'pending', label: 'Pending approval in a source module (provisional)' });
      } else if (!savedKeys.has(key) && eff?._auto) {
        findings.push({ employeeId, dateStr, kind: 'derived', label: `Derived from ${DERIVED_SOURCE[eff._auto] ?? 'a source module'} — not saved on the timesheet yet` });
      } else if (!eff && isMissingWorkingDay(dateStr, todayStr, false)) {
        findings.push({ employeeId, dateStr, kind: 'missing', label: 'Missing — no entry yet' });
      }
    }
  }
  return findings;
}

export interface PatternProposal {
  employeeId: string;
  status: TimesheetEntry['status'];
  startTime: string;
  endTime: string;
  dates: string[];
  sampleCount: number;
  share: number;
}

const WORKED_STATUSES = new Set(['work', 'weekend', 'holiday']);

/** A person's verified pattern: the dominant saved weekday shift, when at
 *  least 3 saved weekday shifts exist and one pattern covers at least 80%.
 *  Anything less clear is left alone — ambiguous means no proposal. */
export function proposePattern(opts: {
  employeeId: string;
  days: readonly Date[];
  saved: readonly TimesheetEntry[];
  effective: readonly TimesheetEntry[];
  todayStr: string;
}): PatternProposal | null {
  const { employeeId, days, saved, effective, todayStr } = opts;
  const mine = saved.filter(s => String(s.employee_id) === employeeId && s.id != null && WORKED_STATUSES.has(s.status) && s.start_time && s.end_time
    && [1, 2, 3, 4, 5].includes(new Date(`${s.date}T00:00:00`).getDay()));
  if (mine.length < 3) return null;
  const groups = new Map<string, { count: number; status: TimesheetEntry['status']; startTime: string; endTime: string }>();
  for (const s of mine) {
    const startTime = s.start_time!.slice(0, 5); const endTime = s.end_time!.slice(0, 5);
    const key = `${s.status}|${startTime}|${endTime}`;
    const g = groups.get(key) ?? { count: 0, status: s.status, startTime, endTime };
    g.count += 1; groups.set(key, g);
  }
  const best = [...groups.values()].sort((a, b) => b.count - a.count)[0];
  const share = best.count / mine.length;
  if (share < 0.8) return null;
  const effKeys = new Set(effective.map(e => `${e.employee_id}:${e.date}`));
  const dates = days.map(toLocalISODate).filter(ds => isMissingWorkingDay(ds, todayStr, false) && !effKeys.has(`${employeeId}:${ds}`));
  if (dates.length === 0) return null;
  return { employeeId, status: best.status, startTime: best.startTime, endTime: best.endTime, dates, sampleCount: mine.length, share };
}

/** The entries a proposal would save, built through the same form rules and
 *  payload builder as the single-day editor. */
export function patternEntries(proposal: PatternProposal, employeeDbId: number): Omit<TimesheetEntry, 'id'>[] {
  const form: EntryForm = {
    start_time: proposal.startTime, end_time: proposal.endTime, regular_hours: 0,
    nightshift_hours: 0, status: proposal.status, standby_allowance: false, nightshift_allowance: false,
    notes: '', callout_overtime_hours: '', callout_count: '',
  };
  const settled = settle(form);
  return proposal.dates.map(ds => toEntry(settled, employeeDbId, new Date(`${ds}T00:00:00`)));
}
