// app/overtime/overtimeLogic.ts — pure rules for the overtime page: hours of a record (one definition, used everywhere), the
// register's filters, summaries and month shortcuts, duplicate-slot detection, the tallies behind the insight charts, and the
// weekly summary's view model. The weekly roll-up itself and the reason grouping live in calcOvertime.ts.
import type { EmployeeLookup } from '@/hooks/useLookups';
import { WEEKDAYS } from './overtimeMeta';
import { addDays, buildWeeklyRows, calcHours, groupSimilarReasons, mondayOf, overtimeCostCentre, recordsForEngineeringCostCentreExport, toISODate } from './calcOvertime';
import { OT_TYPES, STATUSES, type OTRecord } from './types';
import { formatMonth } from '@/lib/format';

/** Hours entered directly win; otherwise the length of the start-to-end span. One definition, so the table, detail and totals agree. */
export const recordHours = (r: Pick<OTRecord, 'hours' | 'start_time' | 'end_time'>): number => r.hours ?? calcHours(r.start_time, r.end_time);
export const timeSpan = (r: Pick<OTRecord, 'start_time' | 'end_time'>): string => (r.start_time && r.end_time ? `${r.start_time} to ${r.end_time}` : 'Hours only');
const round1 = (n: number) => Math.round(n * 10) / 10;
const employeeKey = (r: { employee_id?: string; employee_db_id?: number | null }) =>
  r.employee_id || (r.employee_db_id != null ? `row:${r.employee_db_id}` : '');
const idOf = (r: Pick<OTRecord, 'employee_id' | 'employee_db_id' | 'employee_name'>) => employeeKey(r) || r.employee_name;

export interface OTFilters { search: string; status: string; type: string; from: string; to: string; employeeIds: string[] }
export const NO_FILTERS: OTFilters = { search: '', status: 'all', type: 'all', from: '', to: '', employeeIds: [] };
export const isFiltered = (f: OTFilters) => f.search.trim() !== '' || f.status !== 'all' || f.type !== 'all' || f.from !== '' || f.to !== '' || f.employeeIds.length > 0;

export function filterRecords(records: OTRecord[], f: OTFilters, order: 'asc' | 'desc' = 'desc'): OTRecord[] {
  const q = f.search.trim().toLowerCase();
  const ids = new Set(f.employeeIds);
  return records
    .filter(r => {
      if (f.status !== 'all' && r.status !== f.status) return false;
      if (f.type !== 'all' && r.overtime_type !== f.type) return false;
      if (f.from && r.date < f.from) return false;
      if (f.to && r.date > f.to) return false;
      if (ids.size > 0 && !ids.has(employeeKey(r))) return false;
      if (q && ![r.employee_name, r.employee_id, r.reason ?? '', r.position, overtimeCostCentre(r)].some(v => (v || '').toLowerCase().includes(q))) return false;
      return true;
    })
    .sort((a, b) => (order === 'asc' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));
}

export function summarise(records: OTRecord[]) {
  const hours = records.reduce((s, r) => s + recordHours(r), 0);
  return {
    total: records.length, pending: records.filter(r => r.status === 'pending').length, approved: records.filter(r => r.status === 'approved').length, rejected: records.filter(r => r.status === 'rejected').length,
    hours: round1(hours), employees: new Set(records.map(idOf)).size, avgHours: records.length ? round1(hours / records.length) : 0,
  };
}

export interface PersonOvertimeSummary {
  instances: number; hours: number;
  planned: { count: number; hours: number }; unplanned: { count: number; hours: number };
  /** Records with no planning status (counted as unplanned: "not known to be planned"). */
  unmarked: number;
  pending: number;
  /** Rejected/cancelled records, excluded from every figure above. */
  excluded: number;
}

/** Quick stats for one person's requests in a range: instances, hours, planned/unplanned split. Rejected and
 * cancelled requests are left out (they are not overtime worked or owed); records with no planning status
 * count as unplanned, the same convention as the weekly totals. */
export function summarisePerson(records: OTRecord[]): PersonOvertimeSummary {
  const live = records.filter(r => r.status !== 'rejected' && r.status !== 'cancelled');
  const hours = (rs: OTRecord[]) => round1(rs.reduce((s, r) => s + recordHours(r), 0));
  const planned = live.filter(r => r.planning_status === 'planned');
  const rest = live.filter(r => r.planning_status !== 'planned');
  return {
    instances: live.length, hours: hours(live),
    planned: { count: planned.length, hours: hours(planned) },
    unplanned: { count: rest.length, hours: hours(rest) },
    unmarked: rest.filter(r => !r.planning_status).length,
    pending: live.filter(r => r.status === 'pending').length,
    excluded: records.length - live.length,
  };
}

/** The twelve newest months present in the data, as ready-made date ranges. */
export function monthOptions(records: OTRecord[]) {
  const months = new Set(records.map(r => r.date?.slice(0, 7)).filter((m): m is string => !!m));
  return [...months].sort((a, b) => b.localeCompare(a)).slice(0, 12).map(m => {
    const [y, mo] = m.split('-').map(Number);
    return { key: m, label: formatMonth(new Date(y, mo - 1, 1), 'full'), from: `${m}-01`, to: `${m}-${String(new Date(y, mo, 0).getDate()).padStart(2, '0')}` };
  });
}

const clockMinutes = (t?: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? '');
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h <= 24 && min < 60 ? h * 60 + min : null;
};
const dayNumber = (d?: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? '');
  return m ? Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000) : null;
};
const MINUTES_PER_DAY = 24 * 60;
const SHIFT_START_MINUTES = 7 * 60;

/** Overtime dates label the shift that starts at 07:00. A start before 07:00 occurs the following morning. */
function timeWindow(date?: string, start?: string, end?: string): [number, number] | null {
  const day = dayNumber(date), from = clockMinutes(start);
  const to = clockMinutes(end);
  if (day === null || from === null || to === null) return null;
  const startAt = day * MINUTES_PER_DAY + from + (from < SHIFT_START_MINUTES ? MINUTES_PER_DAY : 0);
  const duration = to - from + (to <= from ? MINUTES_PER_DAY : 0);
  return [startAt, startAt + duration];
}

/**
 * Another live request for the same person whose time overlaps this one: the same hours, or part of them. Back-to-back requests and
 * separate shifts on one day (a call-out after a normal shift) do not overlap. The server applies the same rule when saving and is the
 * check that counts; this one tells the person before they submit. Requests with hours only have no window and are never compared.
 */
export function findDuplicate(records: OTRecord[], slot: { employee_id: string; employee_db_id?: number | null; date: string; start_time: string; end_time?: string }, ignoreId?: number | string): OTRecord | undefined {
  const key = employeeKey(slot);
  if (!key) return undefined;
  const mine = timeWindow(slot.date, slot.start_time, slot.end_time);
  if (!mine) return undefined;
  return records.find(r => {
    if (r.id === ignoreId || employeeKey(r) !== key || r.status === 'rejected' || r.status === 'cancelled') return false;
    const theirs = timeWindow(r.date, r.start_time, r.end_time);
    return !!theirs && mine[0] < theirs[1] && theirs[0] < mine[1];
  });
}
export const countDuplicates = (records: OTRecord[], employeeIds: string[], date: string, start: string, end?: string) => employeeIds.filter(id => findDuplicate(records, { employee_id: id, date, start_time: start, end_time: end })).length;

/** The one-line bulk outcome, e.g. "3 saved · 4 already saved · 1 needs review". Zero parts are
 * omitted, except that an all-already-saved batch still says "0 saved" so the repeat submit
 * reads as the success it is. */
export function bulkOutcomeSummary(counts: { saved?: number; already_saved?: number; needs_review?: number; failed?: number; uncertain?: number }): string {
  const parts: string[] = [];
  if (counts.saved) parts.push(`${counts.saved} saved`);
  else if (counts.already_saved) parts.push('0 saved');
  if (counts.already_saved) parts.push(`${counts.already_saved} already saved`);
  if (counts.needs_review) parts.push(`${counts.needs_review} needs review`);
  if (counts.failed) parts.push(`${counts.failed} not saved`);
  if (counts.uncertain) parts.push(`${counts.uncertain} could not confirm`);
  return parts.join(' · ') || 'Nothing saved';
}

// ── Insights tallies (client-side, instant) ───────────────────────────────────────────────────────────────
const KNOWN_SECTIONS = ['Mechanical', 'Electrical', 'Civil', 'Instrumentation'];
/** Section names arrive in mixed case; the same real section must always land in one bucket. */
export function normalizeSection(section?: string): string {
  const s = (section || '').trim();
  return s ? KNOWN_SECTIONS.find(c => c.toLowerCase() === s.toLowerCase()) ?? s : 'Unassigned';
}

export function tally(records: OTRecord[], employees: EmployeeLookup[]) {
  const empById = new Map(employees.map(e => [e.employee_id || `row:${e.id}`, e]));
  const byType = OT_TYPES.map(type => ({ type, count: records.filter(r => r.overtime_type === type).length })).filter(x => x.count > 0);
  const byStatus = STATUSES.map(status => ({ status, count: records.filter(r => r.status === status).length })).filter(x => x.count > 0);
  const sections: Record<string, { hours: number; count: number }> = {};
  const artisans = new Map<string, { employee_id: string; employee_name: string; position: string; hours: number; count: number }>();
  const weekday = WEEKDAYS.map(() => ({ hours: 0, count: 0 }));
  let spareCost = 0;
  for (const r of records) {
    const h = recordHours(r);
    const sec = normalizeSection(empById.get(employeeKey(r))?.section);
    (sections[sec] ??= { hours: 0, count: 0 }).hours += h; sections[sec].count += 1;
    const a = artisans.get(idOf(r));
    if (a) { a.hours += h; a.count += 1; } else artisans.set(idOf(r), { employee_id: r.employee_id, employee_name: r.employee_name, position: r.position, hours: h, count: 1 });
    if (r.date) { const dow = (new Date(`${r.date}T00:00:00`).getDay() + 6) % 7; weekday[dow].hours += h; weekday[dow].count += 1; }
    spareCost += (r.spares_used || []).reduce((s, sp) => s + (sp.total_cost ?? (sp.unit_price ?? 0) * (sp.quantity ?? 0)), 0);
  }
  const byWeekday = WEEKDAYS.map((day, i) => ({ day, hours: round1(weekday[i].hours), count: weekday[i].count }));
  const busiest = byWeekday.reduce((best, d) => (d.hours > best.hours ? d : best), byWeekday[0]);
  const totalHours = round1(records.reduce((s, r) => s + recordHours(r), 0));
  return {
    byType, byStatus, byWeekday,
    bySection: Object.entries(sections).map(([section, v]) => ({ section, hours: round1(v.hours), count: v.count })),
    byArtisan: [...artisans.values()].sort((a, b) => b.hours - a.hours).slice(0, 8).map(a => ({ ...a, hours: round1(a.hours) })),
    stats: { employees: new Set(records.map(idOf)).size, totalHours, avgHours: records.length ? round1(totalHours / records.length) : 0, busiestDay: busiest.hours > 0 ? busiest.day : '', spareCost: Math.round(spareCost) },
  };
}

// ── Weekly summary ────────────────────────────────────────────────────────────────────────────────────────
export type WeeklySort = 'name' | 'total' | 'mineNumber';

/** The most recently completed Monday-to-Sunday week, on any day of the week. */
export function lastCompletedWeek(now = new Date()): { from: string; to: string } {
  const monday = addDays(mondayOf(now), -7);
  return { from: toISODate(monday), to: toISODate(addDays(monday, 6)) };
}

// ── Weekly summary reporting week (Friday to Thursday, Africa/Harare) ────────────────────────────────
// The Friday report covers Friday→Thursday. From 00:00 Harare on Friday the just-ended week becomes the
// default and stays the default through the following Thursday. All arithmetic is on Harare calendar
// dates (via Intl parts read as UTC), so the result is the same whatever timezone the device is in.

/** Harare wall-clock parts of an instant, as numbers. */
function harareParts(instant: Date): { y: number; mo: number; d: number; h: number; mi: number; s: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Harare', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const num = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return { y: num('year'), mo: num('month'), d: num('day'), h: num('hour'), mi: num('minute'), s: num('second') };
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const isoFromUtcWall = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
};

/** The Friday→Thursday reporting week to default to at `now`: the most recent week that has ended. */
export function defaultReportingWeek(now = new Date()): { from: string; to: string } {
  const { y, mo, d } = harareParts(now);
  const todayWall = Date.UTC(y, mo - 1, d);
  const weekday = new Date(todayWall).getUTCDay(); // 0 Sun … 4 Thu … 5 Fri
  // Days since the Thursday that just ended; on Thursday itself that week ends at tonight's midnight, so step back a full week.
  const sinceThursday = weekday === 4 ? 7 : (weekday - 4 + 7) % 7;
  const toWall = todayWall - sinceThursday * 86_400_000;
  return { from: isoFromUtcWall(toWall - 6 * 86_400_000), to: isoFromUtcWall(toWall) };
}

/** Milliseconds from `now` until the next Friday 00:00 in Harare, when the default week rolls over. */
export function msUntilNextReportingWeek(now = new Date()): number {
  const p = harareParts(now);
  const todayWall = Date.UTC(p.y, p.mo - 1, p.d);
  const weekday = new Date(todayWall).getUTCDay();
  const daysUntilFriday = (5 - weekday + 7) % 7 || 7;
  const targetWall = Date.UTC(p.y, p.mo - 1, p.d + daysUntilFriday);
  const nowWall = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return Math.max(0, targetWall - nowWall);
}

// Mine numbers approved for exclusion from the weekly overtime report.
const WEEKLY_OVERTIME_EXCLUDED_MINE_NUMBERS = new Set(['TBA00002', 'TBA03', 'TBA34', 'C1202']);
const isExcludedWeeklyMineNumber = (id?: string) => WEEKLY_OVERTIME_EXCLUDED_MINE_NUMBERS.has(id?.trim().toUpperCase() ?? '');
export const normalizeWeeklyName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

export function weeklyView(records: OTRecord[], employees: EmployeeLookup[], from: string, to: string, sort: WeeklySort) {
  const engineering = recordsForEngineeringCostCentreExport(records);
  const excludedNames = new Set<string>();
  const eligibleEmployees = employees.filter(employee => {
    if (!isExcludedWeeklyMineNumber(employee.employee_id)) return true;
    const name = employee.full_name || employee.name || `${employee.first_name || ''} ${employee.last_name || ''}`;
    if (name.trim()) excludedNames.add(normalizeWeeklyName(name));
    return false;
  });
  // Legacy records without a mine number can still match the excluded roster by full name.
  const eligibleRecords = engineering.filter(record => !isExcludedWeeklyMineNumber(record.employee_id)
    && (!!employeeKey(record) || !excludedNames.has(normalizeWeeklyName(record.employee_name || ''))));
  const { rows: byName, days } = buildWeeklyRows(eligibleRecords, from, to, eligibleEmployees);
  const rows = sort === 'total' ? [...byName].sort((a, b) => b.total - a.total) : sort === 'mineNumber' ? [...byName].sort((a, b) => a.employee_id.localeCompare(b.employee_id, undefined, { numeric: true })) : byName;
  const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + pick(r), 0);
  // Records with no planning status are shown as Unplanned: "not known to be planned".
  const totals = { all: sum(r => r.total), r15: sum(r => r.total15), r20: sum(r => r.total20), planned: sum(r => r.plannedHours), unplanned: sum(r => r.unplannedHours + r.unclassifiedHours) };
  const dayTotals = days.map(d => { const ds = toISODate(d); return rows.reduce((s, r) => s + (r.byDate.get(ds) || 0), 0); });
  const week = eligibleRecords.filter(r => r.date >= from && r.date <= to);
  const people = byName.filter(r => r.total > 0).sort((a, b) => b.total - a.total).map(emp => {
    const instances = week.filter(r => idOf(r) === (employeeKey(emp) || emp.employee_name)).sort((a, b) => recordHours(b) - recordHours(a));
    return { ...emp, instances, mainCause: groupSimilarReasons(instances)[0] ?? null };
  });
  return { rows, days, dayTotals, totals, people, excluded: records.length - engineering.length, topShare: totals.all > 0 && people[0] ? Math.round((people[0].total / totals.all) * 100) : 0 };
}

/** Same person: the personnel number when both records carry one, otherwise the name. Two anonymous records never match. */
const samePerson = (a: Pick<OTRecord, 'employee_id' | 'employee_db_id' | 'employee_name'>, b: Pick<OTRecord, 'employee_id' | 'employee_db_id' | 'employee_name'>): boolean =>
  employeeKey(a) && employeeKey(b) ? employeeKey(a) === employeeKey(b) : !!a.employee_name && a.employee_name === b.employee_name;

/** Requests from the same person on the same day, for "select similar" before a bulk edit. */
export const similarRecords = (records: OTRecord[], r: Pick<OTRecord, 'employee_id' | 'employee_db_id' | 'employee_name' | 'date'>): OTRecord[] =>
  records.filter(x => x.date === r.date && samePerson(x, r));
