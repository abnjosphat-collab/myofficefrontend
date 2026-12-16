// app/experimental/nec-timesheets/calcXnec.ts — the experimental NEC timesheet's pure rules, distilled from
// docs/NEC_TIMESHEET_RULES.md (1440: 13th-12th cycle, overnight hours, 18:00-06:00 night allowance, the 208 cap
// and floor, standby runs) and the fewest-steps workflow in the workspace analysis doc. Deliberately a small,
// faithful subset for the prototype: double-time manual days, scan import and Excel parity stay with the real
// module (see the analysis doc's parity backlog).
import type { ProtoDay, ProtoDayKind, ProtoPerson } from './fixtures';

export const NEC_REG_CAP = 208;

/** Local ISO date (yyyy-mm-dd), never UTC-shifted. */
export const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The NEC cycle the page opens on for a given day: 13th of last month to the 12th of this one, rolling to the
 *  next cycle after the 16th (mirrors the real module's defaultPeriodMonth). */
export function necPeriodFor(today: Date = new Date()): { start: Date; end: Date } {
  const y = today.getFullYear();
  const m = today.getMonth() + (today.getDate() > 16 ? 1 : 0);
  return { start: new Date(y, m - 1, 13), end: new Date(y, m, 12) };
}

/** Every day of the period as local ISO strings, in order. */
export function periodDayIsos(start: Date, end: Date): string[] {
  const out: string[] = [];
  const d = new Date(start);
  while (d <= end) { out.push(isoDate(d)); d.setDate(d.getDate() + 1); }
  return out;
}

const toMins = (hhmm: string): number => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/** Shift length in hours; an end at or before the start runs past midnight (equal times = 0, as in the real calc). */
export function calcHours(start: string, end: string): number {
  const s = toMins(start); let e = toMins(end);
  if (e < s) e += 1440;
  return Math.max(0, (e - s) / 60);
}

/** Hours of a shift falling in the 18:00-06:00 night window (the night-shift allowance basis; automatic). */
export function nightOverlapHours(start: string, end: string): number {
  const s = toMins(start); let e = toMins(end);
  if (e < s) e += 1440;
  if (e <= s) return 0;
  const windows: [number, number][] = [[0, 360], [1080, 1440], [1440, 1800]];
  return windows.reduce((sum, [w0, w1]) => sum + Math.max(0, Math.min(e, w1) - Math.max(s, w0)), 0) / 60;
}

const fromMins = (mins: number): string => {
  const m = ((mins % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** The times a day is worked at: custom carries its own, standard starts 07:00 for the role's normal hours,
 *  night is the 18:00-06:00 roster shift. Off/absent/blank have no times. */
export function entryTimes(day: ProtoDay, person: ProtoPerson): { start: string; end: string } | null {
  if (day.kind === 'custom') return day.start && day.end ? { start: day.start, end: day.end } : null;
  if (day.kind === 'night') return { start: '18:00', end: '06:00' };
  if (day.kind === 'standard') return { start: '07:00', end: fromMins(420 + person.normalHours * 60) };
  return null;
}

/** A derived day the sources already cover (leave or a paid holiday): range actions must not overwrite it. */
export const isDerivedCovered = (day: ProtoDay): boolean => !!(day.derived?.leaveLabel || day.derived?.holidayPaid);

/** Normal (regular) hours for one day: entered kinds by their times or the role standard; derived leave and
 *  paid holidays credit 8; Off/Absent/blank credit 0. Module overtime is never normal hours. */
export function dayNormalHours(day: ProtoDay, person: ProtoPerson): number {
  const t = entryTimes(day, person);
  if (t) return calcHours(t.start, t.end);
  return isDerivedCovered(day) ? 8 : 0;
}

export interface PeriodTotals {
  actual: number; reg: number; excess: number; ot15: number; ot20: number;
  night: number; standby: number; payable: number;
}

/** Contiguous standby flags are one period (8h each), a gap starts a new period. */
export function standbyRuns(days: readonly ProtoDay[]): number {
  let runs = 0; let inRun = false;
  for (const d of days) { if (d.standby && !inRun) runs += 1; inRun = !!d.standby; }
  return runs;
}

/** The durable NEC totals for one person over one period (see docs/NEC_TIMESHEET_RULES.md). */
export function periodTotals(days: readonly ProtoDay[], person: ProtoPerson): PeriodTotals {
  const actual = days.reduce((sum, d) => sum + dayNormalHours(d, person), 0);
  const hasAbsent = days.some(d => d.kind === 'absent');
  const reg = actual >= NEC_REG_CAP ? NEC_REG_CAP : hasAbsent ? actual : NEC_REG_CAP;
  const excess = Math.max(0, actual - NEC_REG_CAP);
  const ot15 = excess + days.reduce((s, d) => s + (d.derived?.ot15 ?? 0), 0);
  const ot20 = days.reduce((s, d) => s + (d.derived?.ot20 ?? 0), 0);
  const night = days.reduce((s, d) => { const t = entryTimes(d, person); return s + (t ? nightOverlapHours(t.start, t.end) : 0); }, 0);
  const standby = standbyRuns(days) * 8;
  return { actual, reg, excess, ot15, ot20, night, standby, payable: reg + ot15 + ot20 + night + standby };
}

export interface Completion { filled: number; total: number; missing: string[]; }

/** Blank is not filled — but a derived leave/paid-holiday day is covered, so it is not missing. */
export function completionOf(days: readonly ProtoDay[]): Completion {
  const missing = days.filter(d => d.kind === 'blank' && !isDerivedCovered(d)).map(d => d.date);
  return { filled: days.length - missing.length, total: days.length, missing };
}

export interface FillResult { days: ProtoDay[]; filled: number; skippedEntered: number; skippedDerived: number; }

/** Fill a range with Standard or Off. Only blank, non-derived days are written; entered days and
 *  leave/holiday-covered days are skipped and counted. The source day itself is never rewritten. */
export function applyFill(days: readonly ProtoDay[], from: number, to: number, kind: Extract<ProtoDayKind, 'standard' | 'night' | 'off'>): FillResult {
  const [lo, hi] = from <= to ? [from, to] : [to, from];
  let filled = 0; let skippedEntered = 0; let skippedDerived = 0;
  const next = days.map((d, i) => {
    if (i < lo || i > hi || i === from) return d;
    if (d.kind !== 'blank') { skippedEntered += 1; return d; }
    if (isDerivedCovered(d)) { skippedDerived += 1; return d; }
    filled += 1;
    return { ...d, kind };
  });
  return { days: next, filled, skippedEntered, skippedDerived };
}

export interface CrewResult { daysByPerson: Record<number, ProtoDay[]>; filled: number; skipped: number; }

/** Crew day: write Standard or Off for one date for everyone whose day is blank and not derived-covered.
 *  Entered days are kept, never overwritten. */
export function applyCrewDay(
  daysByPerson: Record<number, ProtoDay[]>,
  dateIso: string,
  kind: Extract<ProtoDayKind, 'standard' | 'off'>,
): CrewResult {
  let filled = 0; let skipped = 0;
  const next: Record<number, ProtoDay[]> = {};
  for (const [pid, days] of Object.entries(daysByPerson)) {
    next[Number(pid)] = days.map(d => {
      if (d.date !== dateIso) return d;
      if (d.kind !== 'blank' || isDerivedCovered(d)) { skipped += 1; return d; }
      filled += 1;
      return { ...d, kind };
    });
  }
  return { daysByPerson: next, filled, skipped };
}
