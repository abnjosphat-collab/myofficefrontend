import { describe, expect, it } from 'vitest';
import { addableInWindow, addableSoon, buildBasket, coveredRecordIds, dueNow, excludedRecordIds, exclusionId, freeLineId, issuedSlipIdFor, orderStages, slipIdFor, weekWindow, type BasketRegister } from './orderBasket';
import type { OrderListEntry } from './calcPPE';
import type { PPERecord } from './types';

const TODAY = '2026-10-22';
const register: BasketRegister = { known: new Set(['C100', 'C200', 'C500']), archived: new Set(['C500']) };

function rec(id: string, over: Partial<PPERecord> = {}): PPERecord {
  return {
    id, employee_id: 'C100', employee_name: 'Ann Alpha', position: 'Fitter', department: '',
    ppe_type: 'safety_shoes', item_name: 'Boots', size: '8', issue_date: '2026-01-10',
    expiry_date: '2026-10-01', condition: 'good', status: 'active', notes: '', issued_by: '',
    location: '', mine_section: '',
    ...over,
  };
}

function line(id: string, over: Partial<OrderListEntry> = {}): OrderListEntry {
  return { record_id: id, employee_id: 'C100', employee_name: 'Ann Alpha', ppe_type: 'safety_shoes', item_name: 'Boots', size: '8', expiry_date: '2026-10-01', ...over };
}

describe('dueNow', () => {
  it('takes active on-register records expired on or before today', () => {
    expect(dueNow([rec('1'), rec('2', { expiry_date: TODAY })], register, TODAY).map(r => r.id)).toEqual(['1', '2']);
  });
  it('leaves future, dateless, inactive, off-register and archived records out', () => {
    const rows = [
      rec('future', { expiry_date: '2026-12-01' }),
      rec('dateless', { expiry_date: null }),
      rec('returned', { status: 'returned' }),
      rec('off-register', { employee_id: 'C999' }),
      rec('archived', { employee_id: 'C500' }),
    ];
    expect(dueNow(rows, register, TODAY)).toEqual([]);
  });
  it('matches ids the way the register does (case and spacing do not matter)', () => {
    expect(dueNow([rec('1', { employee_id: ' c100 ' })], register, TODAY).map(r => r.id)).toEqual(['1']);
  });
});

describe('buildBasket', () => {
  const REG = register;
  it('builds automatic lines from due-now records', () => {
    const b = buildBasket([rec('1'), rec('2', { expiry_date: '2027-01-01' })], [], REG, TODAY);
    expect(b.lines).toHaveLength(1);
    expect(b.lines[0]).toMatchObject({ record_id: '1', origin: 'auto', kind: 'line', qty: 1, employee_name: 'Ann Alpha' });
    expect(b.counts).toEqual({ auto: 1, manual: 0, free: 0, excluded: 0 });
    expect(b.twins).toEqual([]);
    expect(b.notDueLegacy).toEqual([]);
  });
  it('an exclusion shuts its record out, and a renewal (new expiry) breaks the pair so the line returns', () => {
    const shut = [line(exclusionId('1', '2026-10-01'), { kind: 'excluded' })];
    expect(buildBasket([rec('1')], shut, REG, TODAY).lines).toEqual([]);
    expect(buildBasket([rec('1')], shut, REG, TODAY).counts.excluded).toBe(1);
    expect(buildBasket([rec('1', { expiry_date: '2027-01-01' })], shut, REG, TODAY).lines).toEqual([]);
    expect(buildBasket([rec('1', { expiry_date: TODAY })], shut, REG, TODAY).lines.map(l => l.record_id)).toEqual(['1']);
  });
  it('stored manual lines keep their shape and become manual lines', () => {
    const b = buildBasket([], [line('9', { kind: 'line', qty: 3, note: 'wide fit' })], REG, TODAY);
    expect(b.lines).toHaveLength(1);
    expect(b.lines[0]).toMatchObject({ record_id: '9', origin: 'manual', qty: 3, note: 'wide fit' });
    expect(b.counts.manual).toBe(1);
  });
  it('a kind-less (legacy) line reads as manual', () => {
    const b = buildBasket([], [line('9')], REG, TODAY);
    expect(b.lines[0]).toMatchObject({ origin: 'manual', kind: 'line', qty: 1 });
  });
  it('a manual line for an automatic record is a twin: banner-only, never a line, never counted', () => {
    const stored = [line('1', { kind: 'line' }), line('1b', {})];
    const b = buildBasket([rec('1')], [...stored, line('1', {})], REG, TODAY);
    expect(b.twins.map(t => t.record_id)).toEqual(['1', '1']);
    expect(b.lines.map(l => l.record_id)).toEqual(['1', '1b']);
    expect(b.lines[0].origin).toBe('auto');
    expect(b.counts).toEqual({ auto: 1, manual: 1, free: 0, excluded: 0 });
  });
  it('kind-less lines outside the automatic set land in the tidy banner (gone, back in date, or off the register alike)', () => {
    const stored = [line('gone'), line('2', { expiry_date: '2027-01-01' }), line('3')];
    const b = buildBasket([rec('1'), rec('2', { expiry_date: '2027-01-01' })], stored, REG, TODAY);
    expect(b.notDueLegacy.map(e => e.record_id).sort()).toEqual(['2', '3', 'gone']);
    // ...but they still show as manual lines until the banner is acted on
    expect(b.lines.filter(l => l.origin === 'manual').map(l => l.record_id).sort()).toEqual(['2', '3', 'gone']);
  });
  it('free lines pass through untouched', () => {
    const b = buildBasket([], [line('free:abc', { kind: 'free', employee_id: '', employee_name: '', qty: 5 })], REG, TODAY);
    expect(b.lines).toHaveLength(1);
    expect(b.lines[0]).toMatchObject({ origin: 'free', qty: 5 });
    expect(b.counts.free).toBe(1);
  });
  it('a manual line for an excluded record stands (an explicit flag beats the automatic shut-out)', () => {
    const stored = [line(exclusionId('1', '2026-10-01'), { kind: 'excluded' }), line('1', { kind: 'line' })];
    const b = buildBasket([rec('1')], stored, REG, TODAY);
    expect(b.lines.map(l => l.record_id)).toEqual(['1']);
    expect(b.lines[0].origin).toBe('manual');
    expect(b.twins).toEqual([]);
  });
});

describe('coveredRecordIds / excludedRecordIds', () => {
  it('covers automatic and manual lines, never free lines', () => {
    const b = buildBasket([rec('1')], [line('2', { kind: 'line' }), line('free:x', { kind: 'free', employee_id: '' })], register, TODAY);
    expect([...coveredRecordIds(b)].sort()).toEqual(['1', '2']);
  });
  it('parses record ids out of exclusions and skips anything else', () => {
    expect([...excludedRecordIds([line('x:7:2026-10-01', { kind: 'excluded' }), line('x:9:', { kind: 'excluded' }), line('nope', { kind: 'excluded' })])].sort()).toEqual(['7', '9']);
  });
});

describe('freeLineId', () => {
  it('makes free-line ids the server accepts, different every time', () => {
    const a = freeLineId();
    expect(a).toMatch(/^free:[0-9a-f-]{36}$/);
    expect(freeLineId()).not.toBe(a);
  });
});

describe('weekWindow', () => {
  it('finds the Monday–Sunday week for a weekday, a Monday and a Sunday', () => {
    expect(weekWindow('2026-10-21', 0)).toEqual({ from: '2026-10-19', to: '2026-10-25' }); // Wed
    expect(weekWindow('2026-10-19', 0)).toEqual({ from: '2026-10-19', to: '2026-10-25' }); // Mon
    expect(weekWindow('2026-10-25', 0)).toEqual({ from: '2026-10-19', to: '2026-10-25' }); // Sun
  });
  it('offsets whole weeks and crosses the year end', () => {
    expect(weekWindow('2026-10-21', 1)).toEqual({ from: '2026-10-26', to: '2026-11-01' });
    expect(weekWindow('2026-12-31', 0)).toEqual({ from: '2026-12-28', to: '2027-01-03' }); // Thu
    expect(weekWindow('2026-12-31', 1)).toEqual({ from: '2027-01-04', to: '2027-01-10' });
  });
});

describe('addableInWindow / addableSoon', () => {
  const rows = () => [
    rec('1', { expiry_date: '2026-10-20' }),
    rec('2', { expiry_date: '2026-10-24' }),
    rec('3', { expiry_date: '2026-11-20' }),
    rec('4', { expiry_date: '2026-10-22', status: 'returned' }),
    rec('5', { expiry_date: '2026-10-22', employee_id: 'C999' }),
    rec('6', { expiry_date: '2026-10-22', employee_id: 'C500' }),
  ];
  it('offers in-window on-register actives, oldest first', () => {
    expect(addableInWindow(rows(), register, new Set(), new Set(), '2026-10-19', '2026-10-25').map(r => r.id)).toEqual(['1', '2']);
  });
  it('skips covered and excluded records', () => {
    const out = addableInWindow(rows(), register, new Set(['1']), new Set(['2']), '2026-10-19', '2026-10-25');
    expect(out).toEqual([]);
  });
  it('addableSoon covers [today, today+30]', () => {
    expect(addableSoon(rows(), register, new Set(), new Set(), TODAY).map(r => r.id)).toEqual(['2', '3']);
  });
});

describe('buildBasket sections', () => {
  const REG: BasketRegister = { ...register, sections: new Map([['C100', 'electrical '], ['C200', 'Mechanical']]) };

  it("gives a person's line their current register section (normalised), automatic or flagged", () => {
    const b = buildBasket([rec('1')], [line('9', { employee_id: 'C200', employee_name: 'Ben Beta', kind: 'line' })], REG, TODAY);
    expect(b.lines.map(l => [l.record_id, l.section])).toEqual([['1', 'Electrical'], ['9', 'Mechanical']]);
  });

  it('follows the register, not what was saved on the PPE record, when the person has moved section', () => {
    const b = buildBasket([rec('1', { mine_section: 'Mechanical' })], [], REG, TODAY);
    expect(b.lines[0].section).toBe('Electrical');
  });

  it('falls back to the PPE record section for someone the register has no section for', () => {
    const noSection: BasketRegister = { ...register, sections: new Map() };
    const b = buildBasket([rec('1', { mine_section: 'Underground' })], [], noSection, TODAY);
    expect(b.lines[0].section).toBe('Underground');
  });

  it('keeps the section a free line was added with, and calls an unknown one Unassigned', () => {
    const b = buildBasket([], [line('free:1', { kind: 'free', employee_id: '', employee_name: '', section: 'Electrical' }), line('free:2', { kind: 'free', employee_id: '', employee_name: '' })], REG, TODAY);
    expect(b.lines.map(l => l.section)).toEqual(['Electrical', 'Unassigned']);
  });
});

describe('buildBasket renewed lines', () => {
  // TODAY is 2026-10-22; "not due soon" means an expiry after 2026-11-21.
  it('takes a flagged line out of the order once its item has been renewed since', () => {
    const b = buildBasket([rec('5', { expiry_date: '2027-03-16' })], [line('5', { kind: 'line', expiry_date: '2026-09-03' })], register, TODAY);
    expect(b.lines).toEqual([]);
    expect(b.renewed.map(e => e.record_id)).toEqual(['5']);
  });

  it('treats a line that stored no expiry, against a far-off record expiry, as renewed (moved off one browser before it was shared)', () => {
    const b = buildBasket([rec('298', { expiry_date: '2027-03-08' })], [line('298', { kind: 'line', expiry_date: null })], register, TODAY);
    expect(b.lines).toEqual([]);
    expect(b.renewed).toHaveLength(1);
  });

  it('keeps a line deliberately flagged early: its stored expiry is still the record expiry', () => {
    const b = buildBasket([rec('7', { expiry_date: '2027-01-15' })], [line('7', { kind: 'line', expiry_date: '2027-01-15' })], register, TODAY);
    expect(b.lines.map(l => l.record_id)).toEqual(['7']);
    expect(b.renewed).toEqual([]);
  });

  it("keeps a line due soon that stored no expiry, and shows the record's real expiry instead of none", () => {
    const b = buildBasket([rec('8', { expiry_date: '2026-11-10' })], [line('8', { kind: 'line', expiry_date: null })], register, TODAY);
    expect(b.lines.map(l => [l.record_id, l.expiry_date])).toEqual([['8', '2026-11-10']]);
    expect(b.renewed).toEqual([]);
  });

  it('offers a renewed legacy line once, as renewed, not also as "not due yet"', () => {
    const b = buildBasket([rec('9', { expiry_date: '2027-03-08' })], [line('9', { expiry_date: null })], register, TODAY);
    expect(b.renewed.map(e => e.record_id)).toEqual(['9']);
    expect(b.notDueLegacy).toEqual([]);
  });

  it('leaves free lines and lines for records that are gone alone', () => {
    const b = buildBasket([], [line('free:1', { kind: 'free', employee_id: '', employee_name: '' }), line('404', { kind: 'line' })], register, TODAY);
    expect(b.renewed).toEqual([]);
    expect(b.lines.map(l => l.record_id).sort()).toEqual(['404', 'free:1']);
  });

  it('keeps ordered lines off To order, and their records out of the automatic lines', () => {
    const b = buildBasket([rec('1'), rec('2')], [line('1', { ordered_at: '2026-10-21' })], register, TODAY);
    expect(b.lines.map(l => l.record_id)).toEqual(['2']);
    expect(b.counts.auto).toBe(1);
  });

  it('keeps an ordered free line off To order', () => {
    const b = buildBasket([], [line('free:1', { kind: 'free', employee_id: '', employee_name: '', ordered_at: '2026-10-21' })], register, TODAY);
    expect(b.lines).toEqual([]);
  });
});

describe('orderStages', () => {
  it('partitions awaiting, pool, collection slips and issued slips (exclusions and unordered lines never appear)', () => {
    const entries = [
      line('a', { ordered_at: '2026-10-20' }),
      line('b', { ordered_at: '2026-10-20', slip_id: 'SLIP-20261020-1', slipped_at: '2026-10-20T08:00:00Z' }),
      line('c', { ordered_at: '2026-10-19', slip_id: 'SLIP-20261020-1', slipped_at: '2026-10-20T08:00:00Z', issued_at: '2026-10-21' }),
      line('d', { ordered_at: '2026-10-18', slip_id: 'SLIP-20261019-1', slipped_at: '2026-10-19T08:00:00Z', issued_at: '2026-10-19', issued_slip_id: 'ISS-20261019-1', issued_slipped_at: '2026-10-19T09:00:00Z' }),
      line('x', { kind: 'excluded' }),
      line('u', {}),
    ];
    const s = orderStages(entries);
    expect(s.awaiting.map(e => e.record_id)).toEqual(['a']);
    expect(s.pool.map(e => e.record_id)).toEqual(['c']);
    expect(s.collectionSlips).toHaveLength(2);
    expect(s.collectionSlips[0]).toMatchObject({ slipId: 'SLIP-20261020-1', issuedCount: 1, complete: false });
    expect(s.collectionSlips[1]).toMatchObject({ slipId: 'SLIP-20261019-1', complete: true });
    expect(s.issuedSlips).toHaveLength(1);
    expect(s.issuedSlips[0].slipId).toBe('ISS-20261019-1');
    expect(s.issuedSlips[0].entries.map(e => e.record_id)).toEqual(['d']);
    expect(s.archivedCollectionSlips).toEqual([]);
    expect(s.archivedIssuedSlips).toEqual([]);
  });

  it('moves a fully archive-stamped slip out of the active lists, per slip kind', () => {
    const entries = [
      line('a', { ordered_at: '2026-10-18', slip_id: 'SLIP-1', slipped_at: '2026-10-19T08:00:00Z', issued_at: '2026-10-19', issued_slip_id: 'ISS-1', issued_slipped_at: '2026-10-19T09:00:00Z', archived_at: '2026-10-25T10:00:00Z', issued_archived_at: '2026-10-25T10:00:00Z' }),
      line('b', { ordered_at: '2026-10-18', slip_id: 'SLIP-2', slipped_at: '2026-10-19T08:00:00Z', issued_at: '2026-10-19' }),
      // A partly stamped collection slip stays active: archiving is whole-slip only.
      line('c', { ordered_at: '2026-10-18', slip_id: 'SLIP-2', slipped_at: '2026-10-19T08:00:00Z', issued_at: '2026-10-19', archived_at: '2026-10-25T10:00:00Z' }),
    ];
    const s = orderStages(entries);
    expect(s.collectionSlips.map(x => x.slipId)).toEqual(['SLIP-2']);
    expect(s.issuedSlips).toEqual([]);
    expect(s.archivedCollectionSlips.map(x => x.slipId)).toEqual(['SLIP-1']);
    expect(s.archivedIssuedSlips.map(x => x.slipId)).toEqual(['ISS-1']);
    expect(s.archivedCollectionSlips[0].entries.map(e => e.record_id)).toEqual(['a']);
  });

  it('numbers the next slips simply, continuing after every slip already issued', () => {
    const entries = [line('a', { slip_id: 'SLIP-20261022-1' }), line('b', { slip_id: 'SLIP-20261022-3', issued_slip_id: 'ISS-20261022-1' }), line('c', { slip_id: 'SLIP-20261021-9' })];
    // Three legacy collection slips exist, so the next simple number is 4; one legacy issued slip, so 2.
    expect(slipIdFor(entries)).toBe('4');
    expect(issuedSlipIdFor(entries)).toBe('2');
    expect(slipIdFor([])).toBe('1');
    expect(issuedSlipIdFor([])).toBe('1');
    // A plain-number history never reissues a number it has already used.
    expect(slipIdFor([line('a', { slip_id: '1' }), line('b', { slip_id: '3' })])).toBe('4');
  });
});
