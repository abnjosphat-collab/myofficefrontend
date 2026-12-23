import { describe, it, expect, beforeAll } from 'vitest';
import { toLocalISODate } from '@/lib/dates';
import { isExpiringSoon, isExpired, computeComplianceRate, computeSizeBreakdown, thisWeekRange, groupOrderList, filterOrderList, sortOrderList, orderEntryFulfilled, followUpGroups, enrichPPERecord, employeeRegisterById, type OrderListEntry } from './calcPPE';
import type { PPERecord } from './types';

beforeAll(() => { process.env.TZ = 'Africa/Johannesburg'; });

function rec(over: Partial<PPERecord> = {}): PPERecord {
  return {
    id: '1', employee_id: 'C1000', employee_name: 'Jane Doe',
    position: 'Fitter', department: 'Engineering',
    ppe_type: 'helmet', item_name: 'Safety Helmet', size: 'L',
    issue_date: '2026-01-01', expiry_date: null,
    condition: 'good', status: 'active',
    notes: '', issued_by: '', location: '', mine_section: '',
    ...over,
  };
}

function daysFromNow(days: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return toLocalISODate(d);
}

describe('isExpiringSoon', () => {
  it('is false for no expiry date (e.g. gloves, 0-month matrix interval)', () => {
    expect(isExpiringSoon(null)).toBe(false);
    expect(isExpiringSoon(undefined)).toBe(false);
  });
  it('is true inside the default 30-day window', () => {
    expect(isExpiringSoon(daysFromNow(10))).toBe(true);
    expect(isExpiringSoon(daysFromNow(30))).toBe(true);
  });
  it('is false once already expired (that is isExpired\'s job, not this one\'s)', () => {
    expect(isExpiringSoon(daysFromNow(-1))).toBe(false);
    expect(isExpiringSoon(daysFromNow(0))).toBe(false);
  });
  it('is false beyond the window', () => {
    expect(isExpiringSoon(daysFromNow(31))).toBe(false);
  });
  it('respects a custom window', () => {
    expect(isExpiringSoon(daysFromNow(45), 60)).toBe(true);
    expect(isExpiringSoon(daysFromNow(45), 30)).toBe(false);
  });
});

describe('isExpired', () => {
  it('is false for no expiry date', () => {
    expect(isExpired(null)).toBe(false);
    expect(isExpired(undefined)).toBe(false);
  });
  it('is true for a past date or today, false for a future one', () => {
    expect(isExpired(daysFromNow(-1))).toBe(true);
    expect(isExpired(daysFromNow(0))).toBe(true);
    expect(isExpired(daysFromNow(1))).toBe(false);
  });
});

describe('computeComplianceRate', () => {
  it('returns null (not 0) when there are no active records — no data, not "fully compliant"', () => {
    expect(computeComplianceRate([])).toBeNull();
    expect(computeComplianceRate([rec({ status: 'returned' })])).toBeNull();
  });
  it('is 100 when every active record is unexpired', () => {
    expect(computeComplianceRate([rec({ expiry_date: daysFromNow(10) }), rec({ expiry_date: null })])).toBe(100);
  });
  it('excludes inactive records from the denominator', () => {
    const records = [
      rec({ status: 'active', expiry_date: daysFromNow(10) }),
      rec({ status: 'returned', expiry_date: daysFromNow(-100) }), // would drag the rate down if counted
    ];
    expect(computeComplianceRate(records)).toBe(100);
  });
  it('computes a partial rate, rounded', () => {
    const records = [
      rec({ expiry_date: daysFromNow(10) }),
      rec({ expiry_date: daysFromNow(10) }),
      rec({ expiry_date: daysFromNow(-5) }), // expired
    ];
    expect(computeComplianceRate(records)).toBe(67); // 2/3 -> 66.67 -> 67
  });
});

describe('computeSizeBreakdown', () => {
  it('groups active records by type then size, counting inUse and reorder', () => {
    const records = [
      rec({ ppe_type: 'helmet', size: 'L', expiry_date: daysFromNow(10) }),
      rec({ ppe_type: 'helmet', size: 'L', expiry_date: daysFromNow(-5) }), // reorder
      rec({ ppe_type: 'helmet', size: 'M', expiry_date: null }),
    ];
    const breakdown = computeSizeBreakdown(records);
    expect(breakdown).toHaveLength(1);
    const [type, sizes] = breakdown[0];
    expect(type).toBe('helmet');
    const lSize = sizes.find(([s]) => s === 'L')!;
    expect(lSize[1]).toEqual({ inUse: 2, reorder: 1 });
  });

  it('excludes non-active records entirely', () => {
    const breakdown = computeSizeBreakdown([rec({ status: 'returned' })]);
    expect(breakdown).toHaveLength(0);
  });

  it('falls back an empty/whitespace size to "Unspecified"', () => {
    const breakdown = computeSizeBreakdown([rec({ size: '  ' }), rec({ size: '' })]);
    const [, sizes] = breakdown[0];
    expect(sizes[0][0]).toBe('Unspecified');
    expect(sizes[0][1].inUse).toBe(2);
  });

  it('sorts type groups by total inUse, descending', () => {
    const records = [
      rec({ ppe_type: 'gloves', size: 'M' }),
      rec({ ppe_type: 'helmet', size: 'L' }),
      rec({ ppe_type: 'helmet', size: 'M' }),
    ];
    const breakdown = computeSizeBreakdown(records);
    expect(breakdown[0][0]).toBe('helmet'); // 2 in use, beats gloves' 1
  });
});

function orderEntry(over: Partial<OrderListEntry> = {}): OrderListEntry {
  return {
    record_id: '1', employee_id: 'C1000', employee_name: 'Jane Doe',
    ppe_type: 'safety_shoes', item_name: 'Safety Shoes', size: '8',
    ...over,
  };
}

describe('groupOrderList', () => {
  it('groups by type + size, counting entries and collecting who each is for', () => {
    const rows = groupOrderList([
      orderEntry({ record_id: '1', employee_name: 'John Moyo', size: '8' }),
      orderEntry({ record_id: '2', employee_name: 'Tendai Banda', size: '8' }),
      orderEntry({ record_id: '3', employee_name: 'Peter Ncube', size: '9' }),
    ]);
    expect(rows).toHaveLength(2);
    const size8 = rows.find(r => r.size === '8')!;
    expect(size8.count).toBe(2);
    expect(size8.people).toEqual(['John Moyo', 'Tendai Banda']);
    const size9 = rows.find(r => r.size === '9')!;
    expect(size9.count).toBe(1);
    expect(size9.people).toEqual(['Peter Ncube']);
  });

  it('keeps the same size separate across different PPE types', () => {
    const rows = groupOrderList([
      orderEntry({ record_id: '1', ppe_type: 'safety_shoes', item_name: 'Safety Shoes', size: 'M' }),
      orderEntry({ record_id: '2', ppe_type: 'overall', item_name: 'Protective Overall', size: 'M' }),
    ]);
    expect(rows).toHaveLength(2);
  });

  it('falls back an empty/whitespace size to "Unspecified"', () => {
    const rows = groupOrderList([orderEntry({ size: '  ' }), orderEntry({ record_id: '2', size: '' })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].size).toBe('Unspecified');
    expect(rows[0].count).toBe(2);
  });

  it('names each person once no matter how many lines they have', () => {
    const rows = groupOrderList([
      orderEntry({ record_id: '1', employee_name: 'John Moyo', size: '8' }),
      orderEntry({ record_id: '2', employee_name: 'John Moyo', size: '8' }),
    ]);
    expect(rows[0].count).toBe(2);
    expect(rows[0].people).toEqual(['John Moyo']);
  });

  it('adds quantities up instead of counting lines', () => {
    const rows = groupOrderList([
      orderEntry({ record_id: '1', qty: 4 }),
      orderEntry({ record_id: '2', employee_name: 'Tendai Banda' }),
    ]);
    expect(rows[0].count).toBe(5);
    expect(rows[0].people).toEqual(['Jane Doe', 'Tendai Banda']);
  });

  it('skips a blank person label (a free line with nobody named)', () => {
    const rows = groupOrderList([orderEntry({ record_id: 'free:1', employee_id: '', employee_name: '' })]);
    expect(rows[0].count).toBe(1);
    expect(rows[0].people).toEqual([]);
  });

  it('sorts by count descending, then item name for ties', () => {
    const rows = groupOrderList([
      orderEntry({ record_id: '1', ppe_type: 'helmet', item_name: 'Safety Helmet', size: 'M' }),
      orderEntry({ record_id: '2', ppe_type: 'safety_shoes', item_name: 'Safety Shoes', size: '8' }),
      orderEntry({ record_id: '3', ppe_type: 'safety_shoes', item_name: 'Safety Shoes', size: '8' }),
    ]);
    expect(rows[0].item_name).toBe('Safety Shoes'); // count 2, beats helmet's 1
    expect(rows[1].item_name).toBe('Safety Helmet');
  });

  it('returns an empty array for an empty order list', () => {
    expect(groupOrderList([])).toEqual([]);
  });
});

describe('enrichPPERecord', () => {
  it('overlays live register name/position and normalizes employee_id lookup', () => {
    const register = employeeRegisterById([
      { employee_id: 'pm453n', employee_name: 'Tanaka Chiwara', position: 'Mechanical Graduate Trainee', section: 'Mechanical' },
    ]);
    const raw = rec({
      employee_id: 'PM453n',
      employee_name: 'Tanaka Chiwara the Graduate traine Tanaka Chiwara`',
      position: 'Wrong title',
    });
    const enriched = enrichPPERecord(raw, register);
    expect(enriched.employee_name).toBe('Tanaka Chiwara');
    expect(enriched.position).toBe('Mechanical Graduate Trainee');
  });

  it('strips trailing backticks when register row is missing', () => {
    const enriched = enrichPPERecord(
      rec({ employee_name: 'Jane Doe`' }),
      employeeRegisterById([]),
    );
    expect(enriched.employee_name).toBe('Jane Doe');
  });
});

describe('filterOrderList', () => {
  const entries: OrderListEntry[] = [
    orderEntry({ record_id: '1', ppe_type: 'helmet', employee_name: 'Alice', expiry_date: daysFromNow(-2) }),
    orderEntry({ record_id: '2', ppe_type: 'gloves', employee_name: 'Bob', expiry_date: daysFromNow(10) }),
    orderEntry({ record_id: '3', ppe_type: 'helmet', employee_name: 'Carol', expiry_date: daysFromNow(60) }),
  ];

  it('filters by type, size, search, and urgency', () => {
    expect(filterOrderList(entries, { type: { types: ['helmet'], mode: 'include' } })).toHaveLength(2);
    expect(filterOrderList(entries, { type: { types: ['helmet'], mode: 'exclude' } })).toHaveLength(1);
    expect(filterOrderList(entries, { urgency: 'overdue' })).toHaveLength(1);
    expect(filterOrderList(entries, { urgency: 'soon' })).toHaveLength(1);
    expect(filterOrderList(entries, { search: 'bob' })).toHaveLength(1);
  });
});

describe('sortOrderList', () => {
  it('sorts by expiry ascending (soonest first)', () => {
    const entries = [
      orderEntry({ record_id: '1', expiry_date: daysFromNow(30) }),
      orderEntry({ record_id: '2', expiry_date: daysFromNow(5) }),
    ];
    const sorted = sortOrderList(entries, 'expiry', 'asc');
    expect(sorted.map(e => e.record_id)).toEqual(['2', '1']);
  });

  it('sorts by employee name', () => {
    const entries = [
      orderEntry({ record_id: '1', employee_name: 'Zara' }),
      orderEntry({ record_id: '2', employee_name: 'Alice' }),
    ];
    expect(sortOrderList(entries, 'employee', 'asc').map(e => e.record_id)).toEqual(['2', '1']);
  });
});

describe('orderEntryFulfilled', () => {
  it('matches employee + type + normalized size', () => {
    const entry = orderEntry({ employee_id: 'C1000', ppe_type: 'helmet', size: ' L ' });
    expect(orderEntryFulfilled(entry, 'C1000', 'helmet', 'L')).toBe(true);
    expect(orderEntryFulfilled(entry, 'C1000', 'gloves', 'L')).toBe(false);
  });
  it('matches the type without regard to case', () => {
    expect(orderEntryFulfilled(orderEntry({ employee_id: 'C1000', ppe_type: 'Helmet' }), 'C1000', 'helmet', '8')).toBe(true);
    expect(orderEntryFulfilled(orderEntry({ employee_id: 'C1000', ppe_type: 'helmet' }), 'C1000', 'HELMET', '8')).toBe(true);
  });
  it('never matches a free line, which names nobody', () => {
    expect(orderEntryFulfilled(orderEntry({ employee_id: '' }), 'C1000', 'safety_shoes', '8')).toBe(false);
  });
});

describe('thisWeekRange', () => {
  it('finds the Monday-Sunday week for any weekday (Mon..Sun)', () => {
    // 2026-08-10 is a Monday, 2026-08-16 the following Sunday.
    expect(thisWeekRange(new Date('2026-08-10T12:00:00'))).toEqual({ from: '2026-08-10', to: '2026-08-16' });
    expect(thisWeekRange(new Date('2026-08-12T09:00:00'))).toEqual({ from: '2026-08-10', to: '2026-08-16' }); // Wed
    expect(thisWeekRange(new Date('2026-08-16T23:00:00'))).toEqual({ from: '2026-08-10', to: '2026-08-16' }); // Sun
  });
  it('crosses a month boundary correctly', () => {
    // 2026-09-01 (Tue) falls in the week of 2026-08-31 (Mon) - 2026-09-06 (Sun).
    expect(thisWeekRange(new Date('2026-09-01T12:00:00'))).toEqual({ from: '2026-08-31', to: '2026-09-06' });
  });
});

describe('order list by section', () => {
  const lines = [
    orderEntry({ record_id: '1', employee_name: 'Ann', section: 'Electrical', size: '8' }),
    orderEntry({ record_id: '2', employee_name: 'Ben', section: 'Mechanical', size: '8' }),
    orderEntry({ record_id: '3', employee_name: 'Cy', section: 'Electrical', size: '8', qty: 2 }),
    orderEntry({ record_id: 'free:1', employee_id: '', employee_name: '', size: '8' }),
  ];

  it('filters to one section, with Unassigned for lines that have none', () => {
    expect(filterOrderList(lines, { section: 'Electrical' }).map(l => l.record_id)).toEqual(['1', '3']);
    expect(filterOrderList(lines, { section: 'Unassigned' }).map(l => l.record_id)).toEqual(['free:1']);
    expect(filterOrderList(lines, { section: 'all' })).toHaveLength(4);
  });

  it('keeps each section apart in the purchase order lines, sections in register order', () => {
    const rows = groupOrderList(lines, { bySection: true });
    expect(rows.map(r => [r.section, r.count])).toEqual([['Mechanical', 1], ['Electrical', 3], ['Unassigned', 1]]);
    expect(rows[1].people).toEqual(['Ann', 'Cy']);
  });

  it('merges sections into one line per item and size when not split', () => {
    const rows = groupOrderList(lines);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ section: '', count: 5 });
  });

  it('sorts by section in register order', () => {
    expect(sortOrderList(lines, 'section').map(l => l.record_id)).toEqual(['2', '1', '3', 'free:1']);
  });
});

describe('followUpGroups', () => {
  const e = (record_id: string, over: Partial<OrderListEntry> = {}): OrderListEntry => ({
    record_id, employee_id: 'C1', employee_name: 'Ann Alpha', ppe_type: 'helmet', item_name: 'Helmet', size: 'L', qty: 1, ...over,
  });
  it('groups flagged, unissued lines by person, longest waiting first', () => {
    const groups = followUpGroups([
      e('a1', { follow_up: true, ordered_at: '2026-12-11' }),
      e('a2', { follow_up: true, added_at: '2026-12-20T08:00:00Z', ppe_type: 'safety_shoes', item_name: 'Boots' }),
      e('b1', { follow_up: true, employee_id: 'C2', employee_name: 'Ben Beta', ordered_at: '2026-12-01' }),
    ], '2026-12-21');
    expect(groups.map(g => g.employee_name)).toEqual(['Ben Beta', 'Ann Alpha']);
    expect(groups[0].longestWaiting).toBe(20);
    expect(groups[1].lines.map(l => [l.entry.record_id, l.waitingDays])).toEqual([['a1', 10], ['a2', 1]]);
  });
  it('leaves out unflagged, issued, free and excluded lines', () => {
    const groups = followUpGroups([
      e('a', { follow_up: true, issued_at: '2026-12-20' }),
      e('b', { follow_up: false }),
      e('c', { follow_up: true, kind: 'free', employee_id: '', employee_name: '' }),
      e('d', { follow_up: true, kind: 'excluded' }),
      e('e', { follow_up: true, added_at: '2026-12-21T08:00:00Z' }),
    ], '2026-12-21');
    expect(groups).toHaveLength(1);
    expect(groups[0].lines.map(l => l.entry.record_id)).toEqual(['e']);
    expect(groups[0].lines[0].waitingDays).toBe(0);
  });
  it('prefers the ordered date over the added date when both are present', () => {
    const groups = followUpGroups([e('a', { follow_up: true, ordered_at: '2026-12-19', added_at: '2026-12-01T08:00:00Z' })], '2026-12-21');
    expect(groups[0].lines[0].waitingDays).toBe(2);
  });
});
