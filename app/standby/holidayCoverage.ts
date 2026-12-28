// app/standby/holidayCoverage.ts — who is scheduled on a chosen date (a
// holiday, by default), purely derived from the rosters the Standby page
// already loads. Scheduled, confirmed-to-work and actual attendance stay
// three separate facts: a confirmation is a plan marker only (it creates no
// hours or overtime), and actual attendance comes from saved timesheets.
import { getZimHolidays } from '@/lib/zimHolidays';
import type { LeaveRecord } from '@/app/shifts/types';
import { dutyScopes, heldCrew, heldStint, leaveOn, officialOn, sameEmployee, sameScope } from './standbyRoster';
import type { DutyEntry, DutyRotation, RotationCover, StandbyRotation } from './types';

export interface ScheduledPerson {
  employeeId: string;
  employeeName: string;
  kind: 'standby' | 'duty';
  detail: string;
}

export interface CoverageConfirmation {
  id: string;
  employeeId: string;
  employeeName: string;
  section: string;
  confirmedBy: string;
}

export interface CoverageRow extends ScheduledPerson {
  leave?: LeaveRecord;
  confirmation?: CoverageConfirmation;
  actual: boolean;
}

/** The next Zimbabwe public holiday on or after `todayISO`, or null when the calendar has none. */
export function nextHoliday(todayISO: string): { date: string; name: string } | null {
  const year = Number(todayISO.slice(0, 4));
  const upcoming = [...getZimHolidays(year), ...getZimHolidays(year + 1)]
    .filter(h => h.date >= todayISO)
    .sort((a, b) => a.date.localeCompare(b.date));
  return upcoming[0] ?? null;
}

/**
 * Everyone scheduled on `date` — standby holders (with their crew, and any
 * cover holding in their place) and duty officials — optionally only those
 * for one section (mine-wide rows always count). Pure derivation from the
 * roster data already loaded; no new reads.
 */
export function scheduledForDay(args: {
  rotations: StandbyRotation[];
  dutyRotations: DutyRotation[];
  dutyEntries: DutyEntry[];
  covers: RotationCover[];
  date: string;
  section: string | null;
}): ScheduledPerson[] {
  const { rotations, dutyRotations, dutyEntries, covers, date, section } = args;
  const rows: ScheduledPerson[] = [];
  const seen = new Set<string>();
  const push = (row: ScheduledPerson) => {
    const key = `${row.kind}|${row.employeeId.trim().toUpperCase()}`;
    if (!row.employeeId || seen.has(key)) return;
    seen.add(key);
    rows.push(row);
  };
  for (const rotation of rotations) {
    if (!rotation.is_active) continue;
    if (section && rotation.section && !sameScope(rotation.section, section)) continue;
    const held = heldStint('standby', rotation, covers, date);
    if (!held) continue;
    const holder = held.cover
      ? { id: held.cover.cover_employee_id, name: held.cover.cover_employee_name, note: ` covering ${held.member.employee_name}` }
      : { id: held.member.employee_id, name: held.member.employee_name, note: '' };
    push({ employeeId: holder.id, employeeName: holder.name, kind: 'standby', detail: `${rotation.name}${holder.note}` });
    for (const crew of heldCrew(held.member, covers, rotation.id, date)) {
      const person = crew.cover
        ? { id: crew.cover.cover_employee_id, name: crew.cover.cover_employee_name, note: ` covering ${crew.member.employee_name}` }
        : { id: crew.member.employee_id, name: crew.member.employee_name, note: '' };
      push({ employeeId: person.id, employeeName: person.name, kind: 'standby', detail: `${rotation.name} crew${person.note}` });
    }
  }
  const scopes = section ? [null, section] : dutyScopes(dutyRotations, dutyEntries);
  for (const scope of scopes) {
    const rotation = dutyRotations.find(r => r.is_active && sameScope(r.department, scope));
    const official = officialOn(rotation, dutyEntries, covers, date, scope);
    if (!official) continue;
    const person = official.cover
      ? { id: official.cover.cover_employee_id, name: official.cover.cover_employee_name, note: ` covering ${official.employee_name}` }
      : { id: official.employee_id, name: official.employee_name, note: '' };
    push({ employeeId: person.id, employeeName: person.name, kind: 'duty', detail: `${scope ?? 'Mine-wide'} duty${person.note}` });
  }
  return rows;
}

/** Fold the three separate facts (leave, plan confirmation, actual attendance) onto the scheduled rows. */
export function mergeCoverage(
  scheduled: ScheduledPerson[],
  args: { leaves: LeaveRecord[]; confirmations: CoverageConfirmation[]; actualEmployeeIds: Iterable<string>; date: string },
): CoverageRow[] {
  const actual = new Set([...args.actualEmployeeIds].map(id => (id ?? '').trim().toUpperCase()));
  return scheduled.map(row => ({
    ...row,
    leave: leaveOn(args.leaves, row.employeeId, row.employeeName, args.date),
    confirmation: args.confirmations.find(c => sameEmployee(c.employeeId, row.employeeId)),
    actual: actual.has(row.employeeId.trim().toUpperCase()),
  }));
}
