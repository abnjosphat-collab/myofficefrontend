// lib/sharedCalculators.test.ts — cross-module regression (F-3).
// The shared pure calculators moved to lib/ (calcHours, calcShifts, leaveTypes);
// their old feature modules are re-export shims. Reference identity proves there is
// exactly one implementation — the shim can never fork the logic — and the spot
// checks pin the behaviour both paths promise.
import { describe, expect, it } from 'vitest';
import { calcHours } from '@/lib/calcHours';
import { calcHours as calcHoursViaOvertime } from '@/app/overtime/calcOvertime';
import { computeDayStatus } from '@/lib/calcShifts';
import { computeDayStatus as computeDayStatusViaShifts } from '@/app/shifts/calcShifts';
import { LEAVE_TYPES, typeOf } from '@/lib/leaveTypes';
import { LEAVE_TYPES as LEAVE_TYPES_VIA_LEAVES, typeOf as typeOfViaLeaves } from '@/app/leaves/leaveTypes';
import type { ShiftAssignment } from '@/lib/shiftTypes';

describe('shared calculators — one implementation (F-3)', () => {
  it('calcHours is the same function via lib and via the overtime shim', () => {
    expect(calcHoursViaOvertime).toBe(calcHours);
    expect(calcHours('07:00', '17:00')).toBe(10);
    expect(calcHours('23:00', '00:00')).toBe(1); // overnight
    expect(calcHours('', '')).toBe(0);
    expect(calcHours('07:00', '07:00')).toBe(0);
  });

  it('computeDayStatus is the same function via lib and via the shifts shim', () => {
    expect(computeDayStatusViaShifts).toBe(computeDayStatus);
    const standby: ShiftAssignment = {
      id: 1, employee_id: 'C1', employee_name: 'Test', shift_type: 'standby',
      on_days: 0, off_days: 0, cycle_start_date: '2026-08-01', is_active: true,
    };
    expect(computeDayStatus(standby, new Date(2026, 7, 10))).toBe('standby');
    const cycle: ShiftAssignment = { ...standby, shift_type: '5-2', on_days: 4, off_days: 2, cycle_start_date: '2026-08-03' };
    expect(computeDayStatus(cycle, new Date(2026, 7, 3))).toBe('on'); // day 0 of cycle
    expect(computeDayStatus(cycle, new Date(2026, 7, 7))).toBe('off'); // day 4 of 4+2
  });

  it('leave vocabulary is the same object via lib and via the leaves shim', () => {
    expect(typeOfViaLeaves).toBe(typeOf);
    expect(LEAVE_TYPES_VIA_LEAVES).toBe(LEAVE_TYPES);
    expect(typeOf('compassionate').name).toBe('Special Leave');
    expect(typeOf('').name).toBe('Unknown type');
    expect(typeOf('mystery').shortName).toBe('mystery');
  });
});
