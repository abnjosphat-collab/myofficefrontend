import { describe, expect, it } from 'vitest';
import { indexRegister, matchToRegister } from '@/lib/registerMatch';
import { NO_DUE_FILTERS, NO_EMPLOYEE_FILTERS, countBulkIssueDupes, dueItems, dueLookupRows, expiryFor, filterEmployees, formProblems, groupByEmployee, nearestDue, renewalTarget, sectionCounts, sectionDueRows, sizeCounts, standing, summarise, trailingBonusCount } from './ppeLogic';
import { enrichPPERecords } from './calcPPE';
import { conditionMeta, statusMeta, typeName } from './ppeMeta';
import { todayLocal, addMonths } from '@/lib/dates';
import type { EmployeeRow, PPERecord } from './types';

const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const rec = (o: Partial<PPERecord> = {}): PPERecord => ({ id: '1', employee_id: 'C1', employee_name: 'Ann Alpha', position: 'Fitter', department: '', ppe_type: 'helmet', item_name: 'Helmet', size: 'L', issue_date: day(-100), expiry_date: day(200), condition: 'good', status: 'active', notes: '', issued_by: '', location: '', mine_section: 'Mechanical', ...o });

describe('standing', () => {
  it('is overdue from the expiry day, soon within 30 days, ok beyond, and none unless active', () => {
    expect(standing(rec({ expiry_date: day(0) }))).toBe('overdue');
    expect(standing(rec({ expiry_date: day(-5) }))).toBe('overdue');
    expect(standing(rec({ expiry_date: day(10) }))).toBe('soon');
    expect(standing(rec({ expiry_date: day(31) }))).toBe('ok');
    expect(standing(rec({ expiry_date: null }))).toBe('ok');
    expect(standing(rec({ status: 'returned', expiry_date: day(-5) }))).toBe('none');
    expect(standing(rec({ status: 'archived', expiry_date: day(-5) }))).toBe('none');
  });
});

describe('nearestDue', () => {
  const holder = (records: PPERecord[]) => ({ employee_id: 'C1', employee_name: 'Ann Alpha', position: '', section: '', archived: false, records });
  it('picks the earliest active expiry, overdue first', () => {
    const e = holder([rec({ id: '1', expiry_date: day(100) }), rec({ id: '2', expiry_date: day(-3) }), rec({ id: '3', expiry_date: day(10) })]);
    expect(nearestDue(e)?.record.id).toBe('2');
    expect(nearestDue(e)?.standing).toBe('overdue');
  });
  it('ignores dateless and non-active items', () => {
    const e = holder([rec({ id: '1', expiry_date: null }), rec({ id: '2', status: 'returned', expiry_date: day(-9) })]);
    expect(nearestDue(e)).toBeNull();
  });
  it('reports soon within 30 days', () => {
    expect(nearestDue(holder([rec({ expiry_date: day(12) })]))?.standing).toBe('soon');
  });
});

describe('due lookup and section printout', () => {
  const holder = (records: PPERecord[]) => ({ employee_id: 'C1', employee_name: 'Ann Alpha', position: '', section: 'Mechanical', records });
  it('lists active items soonest first with no-expiry items last', () => {
    const rows = dueLookupRows(holder([rec({ id: '1', expiry_date: null }), rec({ id: '2', expiry_date: day(90) }), rec({ id: '3', expiry_date: day(-2) }), rec({ id: '4', status: 'returned', expiry_date: day(1) })]));
    expect(rows.map(r => r.record.id)).toEqual(['3', '2', '1']);
    expect(rows[0].standing).toBe('overdue');
  });
  it('section rows include overdue and the chosen range only', () => {
    const all = [rec({ id: '1', expiry_date: day(-5) }), rec({ id: '2', expiry_date: day(20) }), rec({ id: '3', expiry_date: day(45) }), rec({ id: '4', expiry_date: null }), rec({ id: '5', status: 'archived', expiry_date: day(1) })];
    expect(sectionDueRows(all, 30, day(0)).map(r => r.id)).toEqual(['1', '2']);
    expect(sectionDueRows(all, 60, day(0)).map(r => r.id)).toEqual(['1', '2', '3']);
  });
});

describe('who holds what', () => {
  const roster: EmployeeRow[] = [{ employee_id: 'C1', employee_name: 'Ann Alpha', position: 'Fitter', department: '', section: 'Electrical' }, { employee_id: 'C9', employee_name: 'Zed Nine', position: 'Welder', department: '', section: 'Mechanical' }];
  const rows = [rec({ id: '1' }), rec({ id: '2', ppe_type: 'gloves', expiry_date: day(5) }), rec({ id: '3', employee_id: 'C2', employee_name: 'Bo Beta', mine_section: '', expiry_date: day(-2) })];
  const holders = groupByEmployee(rows, roster);
  it('groups per person, taking the section from the live roster first', () => {
    expect(holders.map(h => h.employee_id)).toEqual(['C1', 'C2', 'C9']);
    expect(holders[0]).toMatchObject({ section: 'Electrical' });
    expect(holders[0].records).toHaveLength(2);
  });
  it('gives a register person with no PPE a blank card, and flags off-roster ids as unmatched', () => {
    expect(holders[2]).toMatchObject({ employee_id: 'C9', employee_name: 'Zed Nine', position: 'Welder', section: 'Mechanical', archived: false, records: [] });
    expect(holders[2].unmatched).toBeUndefined();
    expect(holders[1]).toMatchObject({ employee_id: 'C2', unmatched: true, archived: false });
  });
  it('marks a holder archived from the roster, and never marks off-roster holders', () => {
    const withArchived: EmployeeRow[] = [...roster, { employee_id: 'C2', employee_name: 'Bo Beta', position: '', department: '', section: '', archived: true }];
    const hs = groupByEmployee(rows, withArchived);
    expect(hs.find(h => h.employee_id === 'C2')?.archived).toBe(true);
    expect(hs.find(h => h.employee_id === 'C1')?.archived).toBe(false);
    expect(groupByEmployee(rows, []).every(h => h.archived === false)).toBe(true);
  });
  it('attaches blank-number records to the numberless register person of the same name', () => {
    const numberless: EmployeeRow[] = [
      { employee_id: '', employee_name: 'Tafadzwa Matangira', position: 'Fitter', department: '', section: 'Electrical' },
      { employee_id: 'C9', employee_name: 'Zed Nine', position: 'Welder', department: '', section: 'Mechanical' },
    ];
    const blankRows = [
      rec({ id: '10', employee_id: '', employee_name: 'Tafadzwa Matangira', employee_db_id: null }),
      rec({ id: '11', employee_id: '   ', employee_name: 'tafadzwa  matangira', employee_db_id: null, ppe_type: 'gloves' }),
    ];
    const hs = groupByEmployee(blankRows, numberless);
    expect(hs).toHaveLength(2);
    const tafadzwa = hs.find(h => h.employee_name === 'Tafadzwa Matangira');
    expect(tafadzwa?.unmatched).toBeUndefined();
    expect(tafadzwa?.records.map(r => r.id)).toEqual(['10', '11']);
  });
  it('keeps a blank-number record naming a numbered person as an unmatched pseudo-holder', () => {
    const hs = groupByEmployee([rec({ id: '12', employee_id: '', employee_name: 'Ann Alpha', employee_db_id: null })], roster);
    const pseudo = hs.find(h => h.unmatched === true);
    expect(pseudo?.records.map(r => r.id)).toEqual(['12']);
    expect(hs.find(h => h.employee_id === 'C1')?.records).toHaveLength(0);
  });
  it('filters by view, section and search, and counts sections in order', () => {
    const ids = (f: Partial<typeof NO_EMPLOYEE_FILTERS>) => filterEmployees(holders, { ...NO_EMPLOYEE_FILTERS, ...f }).map(h => h.employee_id);
    expect(ids({ view: 'soon' })).toEqual(['C1']);
    expect(ids({ view: 'overdue' })).toEqual(['C2']);
    expect(ids({ view: 'none' })).toEqual(['C9']);
    expect(ids({ section: 'Electrical' })).toEqual(['C1']);
    expect(ids({ search: 'bo b' })).toEqual(['C2']);
    expect(sectionCounts(holders)).toEqual([['Mechanical', 1], ['Electrical', 1], ['Unassigned', 1]]);
  });
  it('counts items and people', () => {
    // Two register people (Ann and the blank Zed); Bo's pseudo-holder is records to fix, not a person.
    expect(summarise(rows, holders)).toMatchObject({ employees: 2, active: 3, soon: 1, overdue: 1, employeesSoon: 1, employeesOverdue: 1 });
  });
});

describe('due items', () => {
  const rows = [rec({ id: 'a', expiry_date: day(-1), size: '8', ppe_type: 'safety_shoes', item_name: 'Boots' }), rec({ id: 'b', expiry_date: day(-9), size: '8' }), rec({ id: 'c', expiry_date: day(5) }), rec({ id: 'd', expiry_date: day(-3), status: 'not_required' })];
  it('lists the chosen state oldest first and ignores items marked not required', () => {
    expect(dueItems(rows, 'overdue', NO_DUE_FILTERS).map(r => r.id)).toEqual(['b', 'a']);
    expect(dueItems(rows, 'soon', NO_DUE_FILTERS).map(r => r.id)).toEqual(['c']);
  });
  it('narrows by search and date range', () => {
    expect(dueItems(rows, 'overdue', { ...NO_DUE_FILTERS, search: 'boots' }).map(r => r.id)).toEqual(['a']);
    expect(dueItems(rows, 'overdue', { ...NO_DUE_FILTERS, from: day(-5) }).map(r => r.id)).toEqual(['a']);
  });
  it('narrows by the shared type lens, include or exclude', () => {
    expect(dueItems(rows, 'overdue', NO_DUE_FILTERS, { types: ['safety_shoes'], mode: 'include' }).map(r => r.id)).toEqual(['a']);
    expect(dueItems(rows, 'overdue', NO_DUE_FILTERS, { types: ['safety_shoes'], mode: 'exclude' }).map(r => r.id)).toEqual(['b']);
  });
  it('counts sizes, biggest first, naming a blank size', () => {
    expect(sizeCounts([rec({ size: '8' }), rec({ size: '8' }), rec({ size: '' })])).toEqual([['8', 2], ['Unspecified', 1]]);
  });
});

describe('expiry from the matrix and the form', () => {
  it('adds the months, clears for a type that does not expire, and leaves an unknown type alone', () => {
    expect(expiryFor('helmet', '2026-01-15', { helmet: 24 })).toBe(addMonths('2026-01-15', 24));
    expect(expiryFor('gloves', '2026-01-15', { gloves: 0 })).toBe('');
    expect(expiryFor('mystery', '2026-01-15', { helmet: 24 })).toBeUndefined();
    expect(expiryFor('helmet', '', { helmet: 24 })).toBeUndefined();
  });
  it('names what an issue is missing', () => {
    const base = { employee_id: 'C1', employee_name: 'A', position: 'P', item_name: 'Helmet', ppe_type: 'helmet', issue_date: todayLocal(), expiry_date: '' };
    expect(formProblems(base)).toEqual({});
    expect(formProblems({ ...base, employee_id: ' ', item_name: '' })).toEqual({ employee_id: 'Pick the person from the register.', item_name: 'Enter the item or brand.' });
    expect(formProblems({ ...base, issue_date: '2026-05-10', expiry_date: '2026-05-01' }).expiry_date).toMatch(/before the issue date/);
  });
  it('labels with fallbacks', () => {
    expect(typeName('helmet')).toBe('Safety Helmet');
    expect(typeName('mystery')).toBe('mystery');
    expect(statusMeta('expired').label).toBe('Due');
    expect(conditionMeta('weird').tone).toBe('neutral');
  });
});

describe('stale stored positions (live register wins)', () => {
  // Shaped like Tafadzwa Matangira: PPE rows stored position "Maintenance Engineer" while the register says
  // "Planning Superintendent". The page enriches by register id before grouping, so the live value wins.
  const roster: EmployeeRow[] = [{ employee_id: 'TBA34', employee_name: 'Tafadzwa Matangira', position: 'Planning Superintendent', department: '', section: 'Planning' }];
  it('shows the live designation and section once the record links to the register id', () => {
    const stale = rec({ id: '9', employee_id: 'TBA34', employee_name: 'Tafadzwa  Matangira', position: 'Maintenance Engineer', mine_section: 'Management' });
    const holders = groupByEmployee(enrichPPERecords([stale], roster), roster);
    expect(holders).toHaveLength(1);
    expect(holders[0]).toMatchObject({ employee_name: 'Tafadzwa Matangira', position: 'Planning Superintendent', section: 'Planning' });
    expect(matchToRegister(holders[0], indexRegister(roster))).toBe('linked');
  });
  it('keeps the stored copy, flagged as unmatched, when the record id matches nobody', () => {
    // His rows actually say TBA2, which is on no register row: enrichment cannot help until the link is fixed,
    // so the page must show the stored values and flag the broken link rather than silently showing stale data.
    // TBA34 himself gets a blank card: he is on the register with nothing linked to him.
    const broken = rec({ id: '9', employee_id: 'TBA2', employee_name: 'Tafadzwa  Matangira', position: 'Maintenance Engineer', mine_section: 'Management' });
    const holders = groupByEmployee(enrichPPERecords([broken], roster), roster);
    expect(holders).toHaveLength(2);
    const pseudo = holders.find(h => h.unmatched) ?? holders[0];
    expect(pseudo).toMatchObject({ employee_id: 'TBA2', position: 'Maintenance Engineer', section: 'Management' });
    expect(holders.find(h => h.employee_id === 'TBA34')).toMatchObject({ records: [] });
    // The register flag indexes the personnel rows (first/last name), as useRegisterCheck does in production.
    const lookup = [{ id: 38839, employee_id: 'TBA34', first_name: 'Tafadzwa', last_name: 'Matangira' }];
    expect(matchToRegister(pseudo, indexRegister(lookup))).toBe('number-differs');
  });
});

describe('register-driven join edges', () => {
  it('merges record ids that differ only by case or spaces into one card', () => {
    const holders = groupByEmployee([rec({ id: '1', employee_id: 'PM453' }), rec({ id: '2', employee_id: ' pm453 ' })], []);
    expect(holders).toHaveLength(1);
    expect(holders[0].records).toHaveLength(2);
  });
  it('hides an archived person with no PPE, but keeps one who holds something', () => {
    const arch: EmployeeRow[] = [{ employee_id: 'C7', employee_name: 'Gone No Records', position: '', department: '', section: '', archived: true }];
    expect(groupByEmployee([], arch)).toHaveLength(0);
    const kept = groupByEmployee([rec({ id: '1', employee_id: 'C7', employee_name: 'Gone No Records' })], arch);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ archived: true });
  });
});

describe('renewalTarget (issuing from the order list renews the item in place; nothing is marked returned)', () => {
  const issue = { employee_id: 'C1', ppe_type: 'helmet' };
  it('renews an item that was overdue', () => {
    const old = rec({ id: '7', expiry_date: day(-5) });
    expect(renewalTarget([old], '7', issue)).toBe(old);
  });
  it('renews an item that was not yet due, in date or only expiring soon, exactly the same way', () => {
    const inDate = rec({ id: '7', expiry_date: day(200) });
    const soon = rec({ id: '8', expiry_date: day(10) });
    expect(renewalTarget([inDate], '7', issue)).toBe(inDate);
    expect(renewalTarget([soon], '8', issue)).toBe(soon);
  });
  it('renews an item with no expiry', () => {
    const old = rec({ id: '7', expiry_date: null });
    expect(renewalTarget([old], '7', issue)).toBe(old);
  });
  it('finds the record by id whatever the type of the id, and ignores the other records', () => {
    const other = rec({ id: '3' }); const old = rec({ id: '12' });
    expect(renewalTarget([other, old], '12', issue)).toBe(old);
  });
  it('matches the person by normalised employee ID and the kind of PPE without regard to case or spaces', () => {
    const old = rec({ id: '7', employee_id: ' c1 ', ppe_type: 'Helmet ' });
    expect(renewalTarget([old], '7', { employee_id: 'C1', ppe_type: 'helmet' })).toBe(old);
  });
  it('is a plain new issue when there is no order entry', () => {
    expect(renewalTarget([rec({ id: '7' })], null, issue)).toBeUndefined();
    expect(renewalTarget([rec({ id: '7' })], undefined, issue)).toBeUndefined();
    expect(renewalTarget([rec({ id: '7' })], '', issue)).toBeUndefined();
  });
  it('is a plain new issue when the record is gone or already closed', () => {
    expect(renewalTarget([], '7', issue)).toBeUndefined();
    for (const status of ['returned', 'lost', 'damaged', 'not_required', 'expired', 'archived'] as const) expect(renewalTarget([rec({ id: '7', status })], '7', issue)).toBeUndefined();
  });
  it('never touches the record when the issue is for another person or another kind of PPE', () => {
    const old = rec({ id: '7' });
    expect(renewalTarget([old], '7', { employee_id: 'C2', ppe_type: 'helmet' })).toBeUndefined();
    expect(renewalTarget([old], '7', { employee_id: 'C1', ppe_type: 'gloves' })).toBeUndefined();
  });
});

describe('countBulkIssueDupes (bulk-issue warning only; the server 409 is the refusal)', () => {
  const rows = [
    rec({ id: '1', employee_id: 'C1', ppe_type: 'helmet', issue_date: day(0) }),
    rec({ id: '2', employee_id: 'C2', ppe_type: 'Helmet ', issue_date: day(0) }),
    rec({ id: '3', employee_id: 'C3', ppe_type: 'helmet', issue_date: day(-1) }),
    rec({ id: '4', employee_id: 'C4', ppe_type: 'helmet', issue_date: day(0), status: 'returned' }),
    rec({ id: '5', employee_id: 'C5', ppe_type: 'gloves', issue_date: day(0) }),
  ];
  it('counts each person once when they hold the kind issued that day, ignoring case, spacing, other days, closed records and other kinds', () => {
    expect(countBulkIssueDupes(rows, ['C1', 'C2', 'C3', 'C4', 'C5', 'C9'], 'helmet', day(0))).toBe(2);
  });
  it('counts nobody when the kind or day is missing', () => {
    expect(countBulkIssueDupes(rows, ['C1'], '', day(0))).toBe(0);
    expect(countBulkIssueDupes(rows, ['C1'], 'helmet', '')).toBe(0);
  });
});

describe('premature failures view', () => {
  it('shows only the people holding an item issued as a premature-failure replacement', () => {
    const holders = groupByEmployee([
      rec({ id: '1', employee_id: 'C1', employee_name: 'Ann Alpha' }),
      rec({ id: '2', employee_id: 'C2', employee_name: 'Ben Beta', premature_failure: true, failure_reason: 'Sole split' }),
      rec({ id: '3', employee_id: 'C3', employee_name: 'Cy Gamma', premature_failure: false }),
    ], []);
    expect(filterEmployees(holders, { ...NO_EMPLOYEE_FILTERS, view: 'premature' }).map(h => h.employee_id)).toEqual(['C2']);
  });
});

describe('trailingBonusCount', () => {
  const bonus = (issue_date: string) => ({ issue_date, expiry_date: null, item_name: 'Helmet', size: '', issued_by: '', condition: 'good', notes: '', status: 'active', bonus_issue: true });
  const normal = (issue_date: string) => ({ issue_date, expiry_date: '2027-01-01', item_name: 'Helmet', size: '', issued_by: '', condition: 'good', notes: '', status: 'active' });
  it('counts only the bonus issues since the anchor issue', () => {
    expect(trailingBonusCount(rec({ issue_history: [] }))).toBe(0);
    expect(trailingBonusCount(rec({}))).toBe(0);
    expect(trailingBonusCount(rec({ issue_history: [normal('2025-01-01'), bonus('2026-02-01'), bonus('2026-03-01')] }))).toBe(2);
    expect(trailingBonusCount(rec({ issue_history: [bonus('2026-02-01'), normal('2026-03-01')] }))).toBe(0);
  });
  it('a bonus save has no expiry-order problem', () => {
    const base = { employee_id: 'C1', employee_db_id: undefined, item_name: 'Helmet', ppe_type: 'helmet', issue_date: '2026-05-01', expiry_date: '2026-01-01' };
    expect(formProblems({ ...base, bonus_issue: false }).expiry_date).toBe('The expiry cannot be before the issue date.');
    expect(formProblems({ ...base, bonus_issue: true }).expiry_date).toBeUndefined();
  });
});
