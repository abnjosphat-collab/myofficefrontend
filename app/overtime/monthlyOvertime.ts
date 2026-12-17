// app/overtime/monthlyOvertime.ts — one person's monthly overtime slip: the two cycles artisans ask for
// (the calendar month, and the NEC 13th-to-12th cycle), the eligible entries inside the chosen cycle, and
// their totals by rate. Pure logic only; the workbook/PDF builders live in exportMonthlyOvertime.ts.
import { EXCLUDED_OT_STATUSES } from './budgetReport';
import { formatDate } from '@/lib/format';
import { normalizeTimesheetEmployeeCode } from '../timesheets/employeeCode';
import { OT_TYPE_TO_BUCKET } from '../timesheets/mergeEffectiveTimesheets';
import { cleanReasonText, toISODate } from './calcOvertime';
import { PLANNING_LABELS, STATUS_LABELS, TYPE_LABELS } from './overtimeMeta';
import { recordHours } from './overtimeLogic';
import type { OTRecord } from './types';

/** Which monthly cycle a slip is drawn for: the artisan calendar month, or the NEC 13th–12th cycle. */
export type MonthlyOvertimeCycle = 'calendar' | 'nec';

/** One inclusive monthly period: ISO start/end plus the human labels the slip prints. */
export interface MonthlyOvertimePeriod {
  cycle: MonthlyOvertimeCycle;
  /** The month the period is picked by: calendar month itself, or the month the NEC cycle ends in (its 12th). */
  monthKey: string;
  from: string;
  to: string;
  /** e.g. "1 Dec 2026 – 31 Dec 2026". */
  label: string;
  /** e.g. "Calendar month" or "NEC cycle (13th–12th)". */
  cycleLabel: string;
}

/** The person a slip belongs to, as the register's picker carries them. */
export interface MonthlyOvertimePerson {
  employeeId: string;
  name: string;
  /** Register employment type (`NEC`, `SALARIED`, …) when known — it picks the slip's cycle automatically. */
  employmentType?: string;
}

/** One eligible entry on the slip, with its display labels resolved. */
export interface MonthlyOvertimeEntry {
  record: OTRecord;
  date: string;
  hours: number;
  /** Overtime rate bucket: weekend/holiday types pay 2.0×, the rest 1.5×, anything unrecognised is kept apart. */
  rate: 'ot15' | 'ot20' | 'unclassified';
  rateLabel: string;
  typeLabel: string;
  planningLabel: string;
  statusLabel: string;
  reason: string;
}

/** Hour totals for the slip, split by rate, planning and status. */
export interface MonthlyOvertimeTotals {
  count: number;
  hours: number;
  ot15: number;
  ot20: number;
  unclassified: number;
  planned: number;
  unplanned: number;
  pending: number;
  approved: number;
  paid: number;
  otherStatus: number;
}

/** The complete slip data both exporters render from. */
export interface MonthlyOvertimeSummary {
  person: MonthlyOvertimePerson;
  period: MonthlyOvertimePeriod;
  entries: MonthlyOvertimeEntry[];
  /** Rejected/cancelled entries for this person inside the period — left off the slip, but counted on it. */
  excludedCount: number;
  totals: MonthlyOvertimeTotals;
}

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;
const pad2 = (n: number) => String(n).padStart(2, '0');
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Parse a `YYYY-MM` month key, or null when it is not a real month. */
function parseMonthKey(monthKey: string): { y: number; m: number } | null {
  const match = MONTH_KEY.exec(monthKey ?? '');
  return match ? { y: Number(match[1]), m: Number(match[2]) } : null;
}

/**
 * The monthly period a cycle + month key names, or null for a malformed key. Calendar is the 1st to the
 * last day of that month; NEC ending in that month runs from the 13th of the month before to its 12th.
 */
export function monthlyOvertimePeriod(cycle: MonthlyOvertimeCycle, monthKey: string): MonthlyOvertimePeriod | null {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return null;
  const { y, m } = parsed;
  if (cycle === 'calendar') {
    const last = new Date(y, m, 0).getDate();
    const from = `${y}-${pad2(m)}-01`;
    const to = `${y}-${pad2(m)}-${pad2(last)}`;
    return { cycle, monthKey, from, to, label: `${formatDate(from)} – ${formatDate(to)}`, cycleLabel: 'Calendar month' };
  }
  const pm = m === 1 ? 12 : m - 1;
  const py = m === 1 ? y - 1 : y;
  const from = `${py}-${pad2(pm)}-13`;
  const to = `${y}-${pad2(m)}-12`;
  return { cycle, monthKey, from, to, label: `${formatDate(from)} – ${formatDate(to)}`, cycleLabel: 'NEC cycle (13th–12th)' };
}

/** The NEC cycle containing an ISO date (on/after the 13th belongs to the cycle ending next month). */
export function necPeriodForDate(dateISO: string): MonthlyOvertimePeriod {
  const [y, m, d] = dateISO.split('-').map(Number);
  const endY = d >= 13 ? (m === 12 ? y + 1 : y) : y;
  const endM = d >= 13 ? (m === 12 ? 1 : m + 1) : m;
  return monthlyOvertimePeriod('nec', `${endY}-${pad2(endM)}`)!;
}

/**
 * The cycle a person's slip opens on, chosen from their register employment type: NEC employees work
 * the 13th-to-12th NEC cycle, everyone else (artisans included, and anyone whose type is not recorded)
 * the calendar month from the 1st to the last day. Any NEC wording counts ("NEC Casual" as well as
 * "NEC") — the register's free-text type column is not spelled one way everywhere.
 */
export function monthlyCycleForEmploymentType(employmentType?: string | null): MonthlyOvertimeCycle {
  return /\bNEC\b/.test(String(employmentType ?? '').trim().toUpperCase()) ? 'nec' : 'calendar';
}

/**
 * Move a `YYYY-MM` month key by whole months (the prev/next period steppers), or null for a malformed
 * key. Stepping the key moves the period within the same cycle: for NEC, one key back from the cycle
 * ending 12 Jan 2027 is the cycle 13 Nov–12 Dec 2026.
 */
export function shiftMonthKey(monthKey: string, deltaMonths: number): string | null {
  const parsed = parseMonthKey(monthKey);
  if (!parsed || !Number.isFinite(deltaMonths)) return null;
  const total = parsed.y * 12 + (parsed.m - 1) + Math.trunc(deltaMonths);
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return `${y}-${pad2(m)}`;
}

/** The month key a cycle picker should open on: this month, or the NEC cycle containing today. */
export function defaultMonthKey(cycle: MonthlyOvertimeCycle, today: Date = new Date()): string {
  if (cycle === 'calendar') return `${today.getFullYear()}-${pad2(today.getMonth() + 1)}`;
  return necPeriodForDate(toISODate(today)).monthKey;
}

const normName = (s: string | null | undefined): string => (s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Same-person test for the slip: normalised mine number when the person has one, name only as the fallback. */
function matchesPerson(record: OTRecord, person: MonthlyOvertimePerson): boolean {
  const mine = normalizeTimesheetEmployeeCode(person.employeeId);
  if (mine) {
    return normalizeTimesheetEmployeeCode(record.employee_id ?? '') === mine
      || (!record.employee_id && normName(record.employee_name) === normName(person.name));
  }
  return normName(record.employee_name) === normName(person.name);
}

/**
 * Build one person's slip for a period from register rows: pending/approved/paid entries inside the period,
 * deduped by record id and sorted by day; rejected/cancelled entries are excluded but counted.
 */
export function buildMonthlyOvertimeSummary(records: readonly OTRecord[], person: MonthlyOvertimePerson, period: MonthlyOvertimePeriod): MonthlyOvertimeSummary {
  const seen = new Set<string>();
  const entries: MonthlyOvertimeEntry[] = [];
  let excludedCount = 0;
  for (const record of records ?? []) {
    const idKey = String(record.id);
    if (seen.has(idKey)) continue;
    seen.add(idKey);
    if (!record.date || record.date < period.from || record.date > period.to) continue;
    if (!matchesPerson(record, person)) continue;
    const status = String(record.status ?? '').trim().toLowerCase();
    if (EXCLUDED_OT_STATUSES.has(status)) { excludedCount += 1; continue; }
    const bucket = OT_TYPE_TO_BUCKET[String(record.overtime_type ?? '')];
    const rate: MonthlyOvertimeEntry['rate'] = bucket === 'ot20' ? 'ot20' : bucket === 'ot15' ? 'ot15' : 'unclassified';
    const planning = String(record.planning_status ?? '').trim().toLowerCase();
    entries.push({
      record,
      date: record.date,
      hours: round2(Math.max(0, recordHours(record))),
      rate,
      rateLabel: rate === 'ot20' ? '2.0×' : rate === 'ot15' ? '1.5×' : 'Unclassified',
      typeLabel: TYPE_LABELS[record.overtime_type] ?? String(record.overtime_type ?? '—'),
      planningLabel: record.planning_status ? (PLANNING_LABELS[planning as keyof typeof PLANNING_LABELS] ?? record.planning_status) : 'Unplanned',
      statusLabel: STATUS_LABELS[status as keyof typeof STATUS_LABELS] ?? (record.status || '—'),
      reason: cleanReasonText(record.reason ?? ''),
    });
  }
  entries.sort((a, b) => a.date.localeCompare(b.date) || String(a.record.start_time ?? '').localeCompare(String(b.record.start_time ?? '')) || Number(a.record.id) - Number(b.record.id));

  const sum = (pick: (e: MonthlyOvertimeEntry) => boolean) => round2(entries.filter(pick).reduce((s, e) => s + e.hours, 0));
  const statusOf = (e: MonthlyOvertimeEntry) => String(e.record.status ?? '').trim().toLowerCase();
  const totals: MonthlyOvertimeTotals = {
    count: entries.length,
    hours: round2(entries.reduce((s, e) => s + e.hours, 0)),
    ot15: sum(e => e.rate === 'ot15'),
    ot20: sum(e => e.rate === 'ot20'),
    unclassified: sum(e => e.rate === 'unclassified'),
    planned: sum(e => String(e.record.planning_status ?? '').trim().toLowerCase() === 'planned'),
    unplanned: sum(e => String(e.record.planning_status ?? '').trim().toLowerCase() !== 'planned'),
    pending: entries.filter(e => statusOf(e) === 'pending').length,
    approved: entries.filter(e => statusOf(e) === 'approved').length,
    paid: entries.filter(e => statusOf(e) === 'paid').length,
    otherStatus: entries.filter(e => !['pending', 'approved', 'paid'].includes(statusOf(e))).length,
  };
  return { person, period, entries, excludedCount, totals };
}

/** Download filename for a slip, e.g. `Monthly_Overtime_C0001_2026-12-01_to_2026-12-31.xlsx`. */
export function monthlyOvertimeFilename(summary: MonthlyOvertimeSummary, ext: 'xlsx' | 'pdf'): string {
  const safe = (summary.person.employeeId || summary.person.name || 'employee')
    .replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_') || 'employee';
  return `Monthly_Overtime_${safe}_${summary.period.from}_to_${summary.period.to}.${ext}`;
}
