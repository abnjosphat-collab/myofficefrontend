import { describe, it, expect } from 'vitest';
import { getZimHolidays, zimHolidayName } from './zimHolidays';
import parityFixture from './zimHolidays.fixture.json';

describe('getZimHolidays', () => {
  it('includes the fixed-date holidays for a given year', () => {
    const holidays = getZimHolidays(2026).map(h => h.date);
    expect(holidays).toContain('2026-01-01');
    expect(holidays).toContain('2026-04-18');
    expect(holidays).toContain('2026-05-01');
    expect(holidays).toContain('2026-05-25');
    expect(holidays).toContain('2026-12-22');
    expect(holidays).toContain('2026-12-25');
    expect(holidays).toContain('2026-12-26');
  });

  it('computes Easter-based holidays correctly (2026: Easter Sunday is Apr 5)', () => {
    const byName = Object.fromEntries(getZimHolidays(2026).map(h => [h.name, h.date]));
    expect(byName['Good Friday']).toBe('2026-04-03');
    expect(byName['Easter Saturday']).toBe('2026-04-04');
    expect(byName['Easter Sunday']).toBe('2026-04-05');
    expect(byName['Easter Monday']).toBe('2026-04-06');
  });

  it("computes Heroes' Day as the 2nd Monday of August, Defence Forces Day the day after", () => {
    const byName = Object.fromEntries(getZimHolidays(2026).map(h => [h.name, h.date]));
    // Aug 1 2026 is a Saturday, so the 2nd Monday is Aug 10.
    expect(byName["Heroes' Day"]).toBe('2026-08-10');
    expect(byName['Defence Forces Day']).toBe('2026-08-11');
  });

  it('includes Munhumutapa Day from 2026 (15 September)', () => {
    expect(getZimHolidays(2025).some(h => h.name === 'Munhumutapa Day')).toBe(false);
    const byName = Object.fromEntries(getZimHolidays(2026).map(h => [h.name, h.date]));
    expect(byName['Munhumutapa Day']).toBe('2026-09-15');
    expect(zimHolidayName('2026-09-15')).toBe('Munhumutapa Day');
  });

  it('matches the shared FE/BE parity fixture for 2026–2028 (F-7)', () => {
    for (const [year, expected] of Object.entries(parityFixture)) {
      const actual = Object.fromEntries(getZimHolidays(Number(year)).map(h => [h.date, h.name]));
      expect(actual, `parity fixture year ${year}`).toEqual(expected);
    }
  });

  it('observes Sunday holidays on the following Monday (Act s2 proviso)', () => {
    const byDate = Object.fromEntries(getZimHolidays(2027).map(h => [h.date, h.name]));
    expect(byDate['2027-02-21']).toContain('Youth Day');
    expect(byDate['2027-02-22']).toBe('Robert Gabriel Mugabe National Youth Day (observed)');
    expect(byDate['2027-04-19']).toBe('Independence Day (observed)');
    expect(byDate['2027-12-27']).toBe('Boxing Day (observed)');
    // Easter Sunday's Monday is Easter Monday itself — no duplicate observance.
    expect(getZimHolidays(2026).filter(h => h.date === '2026-04-06')).toHaveLength(1);
  });

  it('returns 15 holidays in 2026 and 2025, sorted by date', () => {
    // 2025: 13 scheduled (Good Friday/Independence share Apr 18) + Easter Sunday
    // + Africa Day observed (25 May 2025 is a Sunday).
    expect(getZimHolidays(2025)).toHaveLength(15);
    const holidays = getZimHolidays(2026);
    expect(holidays).toHaveLength(15);
    const dates = holidays.map(h => h.date);
    expect(dates).toEqual([...dates].sort());
  });
});

describe('zimHolidayName', () => {
  it('returns the holiday name for a known holiday date', () => {
    expect(zimHolidayName('2026-12-25')).toBe('Christmas Day');
  });

  it('returns null for a non-holiday date', () => {
    expect(zimHolidayName('2026-03-15')).toBeNull();
  });

  it('returns null for an empty/invalid date', () => {
    expect(zimHolidayName('')).toBeNull();
  });

  it('works across different years independently', () => {
    expect(zimHolidayName('2025-01-01')).toBe("New Year's Day");
    expect(zimHolidayName('2027-01-01')).toBe("New Year's Day");
  });
});
