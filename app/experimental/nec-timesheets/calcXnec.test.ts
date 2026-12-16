// calcXnec.test.ts — the durable NEC rules in miniature: overnight hours, the 18:00-06:00 night window,
// the 208 cap and floor, standby runs, and the no-overwrite fill/crew-day writes.
import { describe, expect, it } from 'vitest';
import { applyCrewDay, applyFill, calcHours, completionOf, necPeriodFor, nightOverlapHours, periodTotals, standbyRuns } from './calcXnec';
import type { ProtoDay, ProtoPerson } from './fixtures';
import { PROTO_PEOPLE, initialDaysByPerson } from './fixtures';

const person = (normalHours: number): ProtoPerson => ({ ...PROTO_PEOPLE[0], normalHours });
const day = (patch: Partial<ProtoDay> = {}): ProtoDay => ({ date: '2026-12-01', kind: 'blank', ...patch });
const std = (n: number) => Array.from({ length: n }, () => day({ kind: 'standard' }));

describe('calcHours and nightOverlapHours', () => {
  it('counts day and overnight shifts', () => {
    expect(calcHours('07:00', '17:00')).toBe(10);
    expect(calcHours('18:00', '06:00')).toBe(12);
    expect(calcHours('07:00', '07:00')).toBe(0);
    expect(calcHours('03:00', '15:00')).toBe(12);
  });
  it('counts only the 18:00-06:00 overlap as night allowance', () => {
    expect(nightOverlapHours('18:00', '06:00')).toBe(12);
    expect(nightOverlapHours('03:00', '15:00')).toBe(3);
    expect(nightOverlapHours('07:00', '17:00')).toBe(0);
    expect(nightOverlapHours('15:00', '23:00')).toBe(5);
    expect(nightOverlapHours('22:00', '02:00')).toBe(4);
  });
});

describe('periodTotals', () => {
  it('caps Reg at 208 and pays the excess at 1.5x plus module overtime', () => {
    const days = [...std(21), day({ derived: { ot15: 3 } })];
    const t = periodTotals(days, person(10));
    expect(t.actual).toBe(210);
    expect(t.reg).toBe(208);
    expect(t.excess).toBe(2);
    expect(t.ot15).toBe(5);
    expect(t.payable).toBe(208 + 5);
  });
  it('floors Reg to 208 when under the cap with no Absent day, but not with one', () => {
    expect(periodTotals(std(10), person(10)).reg).toBe(208);
    const withAbsent = [...std(10), day({ kind: 'absent' })];
    expect(periodTotals(withAbsent, person(10)).reg).toBe(100);
  });
  it('credits derived leave and paid holidays at 8h and keeps module OT separate', () => {
    const days = [day({ derived: { leaveLabel: 'Annual leave' } }), day({ derived: { holidayPaid: true, ot20: 4 } })];
    const t = periodTotals(days, person(10));
    expect(t.actual).toBe(16);
    expect(t.ot20).toBe(4);
  });
  it('pays standby 8h per contiguous run', () => {
    const days = [day({ kind: 'standard', standby: true }), day({ kind: 'off', standby: true }), day({ kind: 'off' }), day({ kind: 'standard', standby: true })];
    expect(standbyRuns(days)).toBe(2);
    expect(periodTotals(days, person(10)).standby).toBe(16);
  });
  it('counts night allowance from night shifts only', () => {
    const days = [day({ kind: 'night' }), day({ kind: 'standard' })];
    expect(periodTotals(days, person(10)).night).toBe(12);
  });
});

describe('completionOf', () => {
  it('counts entered and derived-covered days as filled, blanks as missing', () => {
    const days = [day({ kind: 'standard' }), day({ kind: 'off' }), day({}), day({ derived: { leaveLabel: 'Sick leave' } })];
    const c = completionOf(days);
    expect(c.filled).toBe(3);
    expect(c.missing).toHaveLength(1);
  });
});

describe('applyFill and applyCrewDay', () => {
  it('fill writes only blank non-derived days and reports the skips', () => {
    const days = [day({ kind: 'standard' }), day({}), day({ derived: { leaveLabel: 'Annual leave' } }), day({ kind: 'off' }), day({})];
    const r = applyFill(days, 0, 4, 'off');
    expect(r.filled).toBe(2);
    expect(r.skippedDerived).toBe(1);
    expect(r.skippedEntered).toBe(1);
    expect(r.days[1].kind).toBe('off');
    expect(r.days[2].kind).toBe('blank');
  });
  it('crew day never overwrites entered or derived-covered days', () => {
    const a = [day({ date: '2026-12-01' }), day({ date: '2026-12-02', kind: 'standard' })];
    const b = [day({ date: '2026-12-01', derived: { leaveLabel: 'Annual leave' } }), day({ date: '2026-12-02' })];
    const r = applyCrewDay({ 1: a, 2: b }, '2026-12-01', 'standard');
    expect(r.filled).toBe(1);
    expect(r.skipped).toBe(1);
    expect(r.daysByPerson[1][0].kind).toBe('standard');
    expect(r.daysByPerson[2][0].kind).toBe('blank');
  });
});

describe('fixtures and period', () => {
  it('the NEC period runs 13th to 12th and rolls after the 16th', () => {
    const mid = necPeriodFor(new Date(2026, 11, 10));
    expect([mid.start.getDate(), mid.end.getDate(), mid.end.getMonth()]).toEqual([13, 12, 11]);
    const late = necPeriodFor(new Date(2026, 11, 20));
    expect([late.start.getMonth(), late.end.getMonth()]).toEqual([11, 0]);
  });
  it('fixtures generate a full period per person with a standby run and an absent day for Ann', () => {
    const all = initialDaysByPerson();
    for (const p of PROTO_PEOPLE) expect(all[p.id].length).toBeGreaterThanOrEqual(28);
    expect(standbyRuns(all[1])).toBe(1);
    expect(all[1].some(d => d.kind === 'absent')).toBe(true);
    expect(completionOf(all[6]).missing.length).toBeGreaterThan(20);
  });
});
