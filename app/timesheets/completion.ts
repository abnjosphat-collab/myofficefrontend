import { toLocalISODate } from '@/lib/dates';

// Intent (F-7): a "timesheet completion weekday" is Mon–Fri INCLUDING public holidays.
// That is deliberately different from a leave working day (lib/calcLeaveDays.ts), which
// excludes holidays: a holiday cell still needs a decision (worked, paid credit, off),
// so it belongs in the completion denominator and can be the next missing day.

/** Mon–Fri, public holidays included — the timesheet completion rule (not leave). */
export function isTimesheetCompletionWeekday(dateStr: string): boolean {
  const dow = new Date(`${dateStr}T00:00:00`).getDay();
  return dow >= 1 && dow <= 5;
}

/** Count one filled cell per roster employee and completion weekday, matching the denominator. */
export function countPeriodCompletion(
  employeeIds: string[],
  days: Date[],
  entries: { employee_id: number | string; date: string }[],
) {
  const roster = new Set(employeeIds.map(String));
  const workingDates = new Set(days.filter(day => { const dow = day.getDay(); return dow >= 1 && dow <= 5; }).map(toLocalISODate));
  const filled = new Set(entries
    .filter(entry => roster.has(String(entry.employee_id)) && workingDates.has(entry.date))
    .map(entry => `${entry.employee_id}:${entry.date}`)).size;
  return { filled, possible: roster.size * workingDates.size };
}

/** A day is missing when it is a timesheet completion weekday (Mon–Fri including public holidays,
 *  matching the completion denominator — NOT a leave working day), it has arrived
 *  (not a future date), and it has no effective entry. Off, Absent and derived Leave/Overtime days all have
 *  entries, so they are covered and remain distinguishable from genuinely missing days. */
export function isMissingWorkingDay(dateStr: string, todayStr: string, hasEntry: boolean): boolean {
  if (hasEntry) return false;
  return isTimesheetCompletionWeekday(dateStr) && dateStr <= todayStr;
}

export interface MissingTarget {
  employeeId: string;
  dateStr: string;
  employeeIndex: number;
  dayIndex: number;
}

/** The next missing working day in roster-major order (people in displayed order, days left to right),
 *  starting after the cursor and wrapping once to the start. With `personId` set, only that person's
 *  days are searched (the person view). Returns null when nothing searched is missing. */
export function findNextMissingDay(opts: {
  employees: readonly { id: string }[];
  days: readonly Date[];
  entryKeys: ReadonlySet<string>;
  todayStr: string;
  cursor?: { employeeId: string; dateStr: string } | null;
  personId?: string | null;
}): MissingTarget | null {
  const { employees, days, entryKeys, todayStr, cursor, personId } = opts;
  const dateStrs = days.map(toLocalISODate);
  const empIndexes = employees.map((e, i) => i).filter(i => !personId || employees[i].id === personId);
  if (empIndexes.length === 0) return null;
  const isMissing = (ei: number, di: number) =>
    isMissingWorkingDay(dateStrs[di], todayStr, entryKeys.has(`${employees[ei].id}:${dateStrs[di]}`));
  const cursorPos = cursor
    ? { ei: employees.findIndex(e => e.id === cursor.employeeId), di: dateStrs.indexOf(cursor.dateStr) }
    : null;
  // Ordered positions to try: everything after the cursor, then wrap to the beginning.
  const positions: [number, number][] = [];
  for (const ei of empIndexes) for (let di = 0; di < days.length; di++) positions.push([ei, di]);
  let ordered = positions;
  if (cursorPos && cursorPos.ei >= 0 && cursorPos.di >= 0) {
    const at = positions.findIndex(([ei, di]) => ei === cursorPos.ei && di === cursorPos.di);
    if (at >= 0) ordered = [...positions.slice(at + 1), ...positions.slice(0, at + 1)];
  }
  for (const [ei, di] of ordered) {
    if (isMissing(ei, di)) return { employeeId: employees[ei].id, dateStr: dateStrs[di], employeeIndex: ei, dayIndex: di };
  }
  return null;
}
