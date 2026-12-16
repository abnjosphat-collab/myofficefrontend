// app/employee-dashboard/calcDashboard.ts — pure cross-module maths for the Employee dashboard: grouping the
// board registers by person, naming what is due (PPE and training), the leave span around today, and today's
// roster status via the Shifts cell logic. Kept pure so every rule is tested without a network.
import type { Tone } from '@/components/ui-system';
import { summarisePerson, type CertRow, type LeaveRow, type OvertimeRow, type PersonRows, type PersonSummary, type PpeRow } from '../employees/personRecords';
import { recordHours } from '../overtime/overtimeLogic';
import { cellFor } from '../shifts/cellLogic';
import { buildHolidayMap } from '../shifts/calcShifts';
import type { LeaveRecord, ShiftAssignment } from '../shifts/types';

const DUE_SOON_DAYS = 30;

/** A date `days` after `today` (both YYYY-MM-DD), in the same local format. */
function plusDays(today: string, days: number): string {
  const d = new Date(`${today}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const byExpiry = (a: { expiry: string | null }, b: { expiry: string | null }) => (a.expiry ?? '9999-12-31').localeCompare(b.expiry ?? '9999-12-31');

/** The month `delta` months away from a YYYY-MM month, in the same format. */
export function shiftMonth(monthIso: string, delta: number): string {
  const [y, m] = monthIso.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A YYYY-MM month as "December 2026". */
export function monthLabel(monthIso: string): string {
  const [y, m] = monthIso.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** Overtime in one month (YYYY-MM): hours from countable rows plus the waiting count in that month. */
export function overtimeInMonth(rows: OvertimeRow[], monthIso: string): PersonSummary['overtime'] {
  const inMonth = rows.filter(r => (r.date || '').startsWith(monthIso));
  const countable = inMonth.filter(r => r.status !== 'rejected' && r.status !== 'cancelled');
  const total = countable.reduce((sum, r) => sum + recordHours(r), 0);
  return { hoursThisMonth: Math.round(total * 10) / 10, pending: inMonth.filter(r => r.status === 'pending').length };
}

/** Leave in one month (YYYY-MM): approved days starting in the month, plus the waiting count in that month. */
export function leaveInMonth(rows: LeaveRow[], monthIso: string): PersonSummary['leave'] {
  const inMonth = rows.filter(r => (r.start_date || '').startsWith(monthIso));
  return {
    daysThisYear: inMonth.filter(r => r.status === 'approved').reduce((sum, r) => sum + (r.total_days || 0), 0),
    pending: inMonth.filter(r => r.status === 'pending').length,
  };
}

/** One named item needing attention: an overdue record, or one due within 30 days. */
export interface DueItem {
  label: string;
  expiry: string | null;
  state: 'overdue' | 'soon';
}

/** The person's PPE items that are overdue or due within 30 days, named — overdue first, then soonest expiry. */
export function duePpeItems(rows: PpeRow[], today: string): DueItem[] {
  const soonIso = plusDays(today, DUE_SOON_DAYS);
  const held = rows.filter(r => r.status === 'active' || r.status === 'expired');
  const items: DueItem[] = held.flatMap(r => {
    const overdue = r.status === 'expired' || (!!r.expiry_date && r.expiry_date < today);
    const soon = !overdue && !!r.expiry_date && r.expiry_date >= today && r.expiry_date <= soonIso;
    if (!overdue && !soon) return [];
    return [{ label: (r.item_name || '').trim() || r.ppe_type || 'PPE item', expiry: r.expiry_date ?? null, state: overdue ? 'overdue' as const : 'soon' as const }];
  });
  return items.sort((a, b) => (a.state === b.state ? byExpiry(a, b) : a.state === 'overdue' ? -1 : 1));
}

/** Training certificates needing attention (expired, then due soon), named and soonest expiry first within each. */
export function dueTrainingItems(rows: CertRow[]): DueItem[] {
  const items: DueItem[] = [];
  for (const r of rows) {
    const label = (r.certification_name || '').trim() || 'Certificate';
    if (r.status === 'Expired') items.push({ label, expiry: r.expiry_date ?? null, state: 'overdue' });
    else if (r.status === 'Due Soon') items.push({ label, expiry: r.expiry_date ?? null, state: 'soon' });
  }
  return items.sort((a, b) => (a.state === b.state ? byExpiry(a, b) : a.state === 'overdue' ? -1 : 1));
}

/** The approved leave covering today, and the next approved leave after today. */
export function leaveSpan(rows: LeaveRow[], today: string): { current: { from: string; to: string } | null; next: { from: string; to: string } | null } {
  const approved = rows.filter(r => r.status === 'approved' && !!r.start_date);
  const span = (r: LeaveRow) => ({ from: r.start_date as string, to: r.end_date || (r.start_date as string) });
  const current = approved.find(r => r.start_date! <= today && today <= (r.end_date || r.start_date!)) ?? null;
  const next = approved.filter(r => r.start_date! > today).sort((a, b) => a.start_date!.localeCompare(b.start_date!))[0] ?? null;
  return { current: current ? span(current) : null, next: next ? span(next) : null };
}

/** Today's roster status for one person, in the Shifts cell's own words. */
export interface TodayStatus {
  kind: 'event' | 'leave' | 'holiday' | 'on' | 'standby' | 'off' | 'none';
  label: string;
  tone: Tone | null;
  pending: boolean;
}

const normName = (s?: string) => (s || '').toLowerCase().trim().replace(/\s+/g, ' ');

function findAssignment(employeeId: string, employeeName: string, assignments: ShiftAssignment[]): ShiftAssignment | undefined {
  const byId = employeeId ? assignments.find(a => a.employee_id === employeeId) : undefined;
  return byId ?? assignments.find(a => normName(a.employee_name) === normName(employeeName));
}

/** The person's Shifts cell for today, or "Not rostered today" when the roster has no assignment for them. */
export function todayStatus(employeeId: string, employeeName: string, assignments: ShiftAssignment[], leaves: LeaveRecord[], today: string): TodayStatus {
  const assignment = findAssignment(employeeId, employeeName, assignments);
  if (!assignment) return { kind: 'none', label: 'Not rostered today', tone: null, pending: false };
  const date = new Date(`${today}T00:00:00`);
  const cell = cellFor(assignment, date, today, leaves, buildHolidayMap([date]));
  return { kind: cell.kind, label: cell.label, tone: cell.tone, pending: cell.pending };
}

/** The next standby day within `withinDays` of today (today included), or null when the roster shows none. */
export function nextStandby(employeeId: string, employeeName: string, assignments: ShiftAssignment[], leaves: LeaveRecord[], today: string, withinDays = 30): { date: string; label: string } | null {
  const assignment = findAssignment(employeeId, employeeName, assignments);
  if (!assignment) return null;
  for (let offset = 0; offset <= withinDays; offset += 1) {
    const iso = plusDays(today, offset);
    const date = new Date(`${iso}T00:00:00`);
    const cell = cellFor(assignment, date, iso, leaves, buildHolidayMap([date]));
    if (cell.kind === 'standby' || cell.label.toLowerCase().includes('standby')) return { date: iso, label: cell.label };
  }
  return null;
}

/** Board-register row shapes (the fields the summaries read), keyed by mine number. */
export interface BoardRows {
  ppe: Array<PpeRow & { employee_id?: string }>;
  leaves: Array<LeaveRow & { employee_id?: string }>;
  overtime: Array<OvertimeRow & { employee_id?: string }>;
  certs: Array<CertRow & { employee_id?: string }>;
}

/** Summarise every register for the people listed, grouped by mine number. People with no mine number are skipped.
 *  Overtime and leave figures are scoped to `monthIso` (default: today's month); PPE and training stay upcoming-from-today. */
export function summariseForPeople(people: readonly { employee_id?: string | null }[], rows: BoardRows, today: string, monthIso: string = today.slice(0, 7)): Map<string, PersonSummary> {
  const group = <T extends { employee_id?: string }>(list: T[]): Map<string, T[]> => {
    const grouped = new Map<string, T[]>();
    for (const row of list) {
      const id = (row.employee_id || '').trim();
      if (!id) continue;
      grouped.set(id, [...(grouped.get(id) ?? []), row]);
    }
    return grouped;
  };
  const byModule = { ppe: group(rows.ppe), leaves: group(rows.leaves), overtime: group(rows.overtime), certs: group(rows.certs) };
  const summaries = new Map<string, PersonSummary>();
  for (const person of people) {
    const id = (person.employee_id || '').trim();
    if (!id || summaries.has(id)) continue;
    const personRows: PersonRows = {
      ppe: byModule.ppe.get(id) ?? [],
      leaves: byModule.leaves.get(id) ?? [],
      overtime: byModule.overtime.get(id) ?? [],
      certs: byModule.certs.get(id) ?? [],
    };
    const summary = summarisePerson(personRows, today);
    summaries.set(id, { ...summary, overtime: overtimeInMonth(personRows.overtime, monthIso), leave: leaveInMonth(personRows.leaves, monthIso) });
  }
  return summaries;
}
