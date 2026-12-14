// app/vehicles/calcVehicles.test.ts — countdown words/bars/expiry language.
import { describe, expect, it } from 'vitest';
import { barPct, countdownText, expiryText, expiryTone, formatHours, formatKm } from './calcVehicles';
import type { ServiceStatus } from './types';

const base: ServiceStatus = {
  vehicle_id: 1, current_km: 3500, current_hours: 120, service_recorded: true,
  km_left: 6500, hours_left: 380, days_left: 140, km_pct_left: 0.65, hours_pct_left: 0.76,
  worst_dimension: 'km', licence_days: 152, roadworthy_days: -3, state: 'ok',
};

describe('countdown words', () => {
  it('names the km countdown', () => {
    expect(countdownText(base)).toContain('km to service');
  });
  it('names hours when hours are worst', () => {
    expect(countdownText({ ...base, worst_dimension: 'hours', state: 'soon' })).toContain('to service');
    expect(countdownText({ ...base, worst_dimension: 'hours', state: 'due' })).toBe('Due now by engine hours');
  });
  it('names months as days', () => {
    expect(countdownText({ ...base, worst_dimension: 'months', state: 'soon', days_left: 21 })).toBe('21 days to service');
  });
  it('is honest with no reading and no plan', () => {
    expect(countdownText({ ...base, state: 'no_reading' })).toContain('Record a reading');
    expect(countdownText({ ...base, state: 'no_plan' })).toContain('No service interval');
  });
});

describe('bars and formats', () => {
  it('clamps bar percentages', () => {
    expect(barPct(0.65)).toBe(65);
    expect(barPct(-0.2)).toBe(0);
    expect(barPct(1.4)).toBe(100);
    expect(barPct(null)).toBe(0);
  });
  it('formats numbers with units', () => {
    expect(formatKm(6500).replace(/\D/g, '')).toBe('6500'); // separator is a locale NBSP; digits are what matter
    expect(formatKm(null)).toBe('—');
    expect(formatHours(380)).toContain('h');
  });
});

describe('expiry language', () => {
  it('counts down, expires today, and reports overdue', () => {
    expect(expiryText(152)).toBe('152 days left');
    expect(expiryText(1)).toBe('1 day left');
    expect(expiryText(0)).toBe('Expires today');
    expect(expiryText(-3)).toBe('Expired 3 days ago');
    expect(expiryText(null)).toBe('Not set');
  });
  it('tones follow urgency', () => {
    expect(expiryTone(-1)).toBe('danger');
    expect(expiryTone(30)).toBe('warning');
    expect(expiryTone(31)).toBe('success');
    expect(expiryTone(null)).toBe('neutral');
  });
});
