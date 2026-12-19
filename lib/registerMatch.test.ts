import { describe, expect, it } from 'vitest';
import { formatMineNumber, indexRegister, matchToRegister } from './registerMatch';

const register = indexRegister([
  { id: 7, employee_id: 'C1042', first_name: 'Tariro', last_name: 'Moyo' },
  { id: 8, employee_id: 'C2001', first_name: 'Anesu', last_name: 'Dube', archived: true } as never,
]);

describe('matchToRegister', () => {
  it('links a record whose mine number is on the register, ignoring case and spaces', () => {
    expect(matchToRegister({ employee_id: ' c1042 ', employee_name: 'Anyone' }, register)).toBe('linked');
  });
  it('treats an archived person as still on the register', () => {
    expect(matchToRegister({ employee_id: 'C2001', employee_name: 'Anesu Dube' }, register)).toBe('linked');
  });
  it('says the number differs when only the name matches', () => {
    expect(matchToRegister({ employee_id: 'C9999', employee_name: 'tariro  moyo' }, register)).toBe('number-differs');
  });
  it('says the number differs when the record holds the internal row id', () => {
    expect(matchToRegister({ employee_id: '7', employee_name: 'T. Moyo' }, register)).toBe('number-differs');
  });
  it('says not on register when neither the number nor the name matches', () => {
    expect(matchToRegister({ employee_id: 'X-1', employee_name: 'Nobody Here' }, register)).toBe('not-on-register');
    expect(matchToRegister({ employee_id: '', employee_name: '' }, register)).toBe('not-on-register');
  });

  // Owner, 19 Dec 2026: dummy mine numbers removed, so numberless people are
  // matched by name instead of flagged.
  const withNumberless = indexRegister([
    { id: 9, employee_id: null, first_name: 'Tafadzwa', last_name: 'Matangira' },
    { id: 10, employee_id: 'C3000', first_name: 'Tafadzwa', last_name: 'Moyo' },
  ]);

  it('links a blank-number record to a numberless register person with the same name', () => {
    expect(matchToRegister({ employee_id: null, employee_name: 'Tafadzwa Matangira' }, withNumberless)).toBe('linked');
    expect(matchToRegister({ employee_id: '', employee_name: 'tafadzwa  matangira' }, withNumberless)).toBe('linked');
  });

  it('still flags a blank-number record whose name belongs to a numbered person', () => {
    expect(matchToRegister({ employee_id: null, employee_name: 'Tafadzwa Moyo' }, withNumberless)).toBe('number-differs');
  });

  it('still flags a record carrying a non-register number for a numberless person', () => {
    expect(matchToRegister({ employee_id: 'TBA34', employee_name: 'Tafadzwa Matangira' }, withNumberless)).toBe('number-differs');
  });

  it('treats a blank record as ambiguous when the name exists both ways', () => {
    const ambiguous = indexRegister([
      { id: 11, employee_id: null, first_name: 'John', last_name: 'Doe' },
      { id: 12, employee_id: 'C4000', first_name: 'John', last_name: 'Doe' },
    ]);
    expect(matchToRegister({ employee_id: null, employee_name: 'John Doe' }, ambiguous)).toBe('number-differs');
  });
});

describe('formatMineNumber', () => {
  it('shows dotted and blank mine numbers as words', () => {
    expect(formatMineNumber('.............')).toBe('No mine number');
    expect(formatMineNumber('')).toBe('No mine number');
    expect(formatMineNumber(null)).toBe('No mine number');
    expect(formatMineNumber('C1165')).toBe('C1165');
  });
});
