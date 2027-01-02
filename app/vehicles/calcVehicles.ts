// app/vehicles/calcVehicles.ts — words and numbers for the service countdown.
// The countdown itself is computed on the server (app/vehicle_status.py); this file
// only turns it into plain language and bar widths, so the rules are testable here.
import type { ServiceState, ServiceStatus } from './types';

export const STATE_LABELS: Record<ServiceState, string> = {
  due: 'Service due',
  soon: 'Service soon',
  ok: 'OK',
  no_reading: 'No reading yet',
  no_plan: 'No service plan',
};

export const STATE_TONES: Record<ServiceState, 'danger' | 'warning' | 'success' | 'neutral'> = {
  due: 'danger',
  soon: 'warning',
  ok: 'success',
  no_reading: 'neutral',
  no_plan: 'neutral',
};

const nf = new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 0 });

export function formatKm(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : nf.format(value);
}

export function formatHours(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${nf.format(value)} h`;
}

/** "6,500 km to service" / "Due now by engine hours" — the worst dimension in words. */
export function countdownText(s: ServiceStatus): string {
  if (s.state === 'no_reading') {
    // The calendar reason can be known even with no meter reading yet.
    return s.worst_dimension === 'months' && s.days_left !== null
      ? `${s.days_left} ${s.days_left === 1 ? 'day' : 'days'} left on the calendar limit — record a reading`
      : 'Record a reading to start the countdown';
  }
  if (s.state === 'no_plan') return 'No service interval set for this type';
  const dim = s.worst_dimension;
  if (s.state === 'due') {
    return dim === 'hours' ? 'Due now by engine hours' : dim === 'months' ? 'Due now by time' : 'Due now by mileage';
  }
  if (dim === 'km' && s.km_left !== null) return `${formatKm(s.km_left)} km to service`;
  if (dim === 'hours' && s.hours_left !== null) return `${formatHours(s.hours_left)} to service`;
  if (dim === 'months' && s.days_left !== null) return `${s.days_left} days to service`;
  return 'Within service limits';
}

/** Bar fill 0-100: how much of the interval is left (100 = just serviced). */
export function barPct(pct: number | null | undefined): number {
  if (pct === null || pct === undefined) return 0;
  return Math.max(0, Math.min(100, Math.round(pct * 100)));
}

/** Expiry words: "152 days left", "12 days left", "Expired 3 days ago", "Not set". */
export function expiryText(days: number | null | undefined): string {
  if (days === null || days === undefined) return 'Not set';
  if (days < 0) return `Expired ${-days} ${-days === 1 ? 'day' : 'days'} ago`;
  if (days === 0) return 'Expires today';
  return `${days} ${days === 1 ? 'day' : 'days'} left`;
}

export function expiryTone(days: number | null | undefined): 'danger' | 'warning' | 'success' | 'neutral' {
  if (days === null || days === undefined) return 'neutral';
  if (days < 0) return 'danger';
  if (days <= 30) return 'warning';
  return 'success';
}
