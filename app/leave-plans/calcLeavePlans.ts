// app/leave-plans/calcLeavePlans.ts — month maths for the plan calendar bars.
import type { MonthEntry } from './types';

export interface MonthBounds {
  year: number;
  month: number; // 0-based
  label: string;
  from: string; // YYYY-MM-01
  to: string; // last day YYYY-MM-DD
  days: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthBounds(year: number, month: number): MonthBounds {
  const days = new Date(year, month + 1, 0).getDate();
  const label = `${MONTH_NAMES[month]} ${year}`;
  return {
    year,
    month,
    label,
    from: `${year}-${pad(month + 1)}-01`,
    to: `${year}-${pad(month + 1)}-${pad(days)}`,
    days,
  };
}

export function shiftMonth(b: MonthBounds, delta: number): MonthBounds {
  const total = b.year * 12 + b.month + delta;
  return monthBounds(Math.floor(total / 12), total % 12);
}

/** Bar position for an entry, clamped to the visible month. Percentages of month width. */
export function entryBar(entry: MonthEntry, bounds: MonthBounds): { leftPct: number; widthPct: number } {
  const dayNum = (iso: string) => {
    const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
    return Math.round((d.getTime() - new Date(bounds.year, bounds.month, 1).getTime()) / 86400000);
  };
  const start = Math.max(0, dayNum(entry.date_from));
  const end = Math.min(bounds.days - 1, dayNum(entry.date_to));
  const safeEnd = Math.max(start, end);
  return {
    leftPct: (start / bounds.days) * 100,
    widthPct: ((safeEnd - start + 1) / bounds.days) * 100,
  };
}

export function entryDaysInMonth(entry: MonthEntry, bounds: MonthBounds): number {
  return Math.round(entryBar(entry, bounds).widthPct / 100 * bounds.days);
}
