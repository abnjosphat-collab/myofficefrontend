import { describe, it, expect } from 'vitest';
import { itemTotal, sageMatchesSearch, unifiedRegisterRows, unifiedRowId } from './calcRequisitions';
import type { Requisition, RequisitionItem } from './types';
import type { SageReference } from './SageReferences';

function item(over: Partial<RequisitionItem> = {}): RequisitionItem {
  return { description: 'Item', costPerUnit: 10, quantity: 1, reason: '', ...over };
}

describe('itemTotal', () => {
  it('sums cost-per-unit times quantity across every item', () => {
    const total = itemTotal([item({ costPerUnit: 10, quantity: 2 }), item({ costPerUnit: 5, quantity: 3 })]);
    expect(total).toBe(35); // (10*2) + (5*3)
  });

  it('is 0 for an empty item list', () => {
    expect(itemTotal([])).toBe(0);
  });

  it('handles a single item', () => {
    expect(itemTotal([item({ costPerUnit: 12.5, quantity: 4 })])).toBe(50);
  });
});

const req = (over: Partial<Requisition> = {}): Requisition => ({
  id: 'r1', date: '2026-12-01', requester: 'Ann Alpha', section: 'Electrical', required_for: 'Winder',
  priority: 'High', status: 'Pending', requisitionNumber: 'REQ-001', items: [item()], lineNumber: 1,
  createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z', ...over,
});
const sage = (over: Partial<SageReference> = {}): SageReference => ({
  id: 's1', requesterDbId: 42, requesterEmployeeId: 'E42', requesterName: 'Bernard Hamadziripi',
  requesterSection: 'Electrical', itemsText: 'Skip maintenance', sageNumber: 'BRKSR2604917', signed: false,
  createdAt: '2026-12-29T08:00:00Z', updatedAt: '2026-12-29T08:00:00Z', ...over,
});

describe('unifiedRegisterRows', () => {
  it('shows both kinds under All with no filters', () => {
    const rows = unifiedRegisterRows([req()], [sage()], 'all', '', false);
    expect(rows.map(r => r.kind)).toEqual(['requisition', 'sage']);
  });

  it('kind filters keep only that kind', () => {
    expect(unifiedRegisterRows([req()], [sage()], 'sage', '', false).map(r => r.kind)).toEqual(['sage']);
    expect(unifiedRegisterRows([req()], [sage()], 'requisition', '', false).map(r => r.kind)).toEqual(['requisition']);
  });

  it('an active requisition-only filter hides Sage rows', () => {
    expect(unifiedRegisterRows([req()], [sage()], 'all', '', true).map(r => r.kind)).toEqual(['requisition']);
    expect(unifiedRegisterRows([req()], [sage()], 'sage', '', true)).toEqual([]);
  });

  it('the shared search matches Sage rows by number, requester, or items', () => {
    expect(unifiedRegisterRows([], [sage()], 'all', 'brksr2604917', false)).toHaveLength(1);
    expect(unifiedRegisterRows([], [sage()], 'all', 'hamadziripi', false)).toHaveLength(1);
    expect(unifiedRegisterRows([], [sage()], 'all', 'skip maintenance', false)).toHaveLength(1);
    expect(unifiedRegisterRows([], [sage()], 'all', 'no-such-thing', false)).toEqual([]);
  });

  it('row ids are unique across kinds even when numeric ids collide', () => {
    const rows = unifiedRegisterRows([req({ id: '1' })], [sage({ id: '1' })], 'all', '', false);
    expect(rows.map(unifiedRowId)).toEqual(['req:1', 'sage:1']);
  });
});

describe('sageMatchesSearch', () => {
  it('matches case-insensitively across the requester fields', () => {
    expect(sageMatchesSearch(sage(), 'BERNARD')).toBe(true);
    expect(sageMatchesSearch(sage(), 'e42')).toBe(true);
    expect(sageMatchesSearch(sage(), 'electrical')).toBe(true);
    expect(sageMatchesSearch(sage(), '')).toBe(true);
    expect(sageMatchesSearch(sage(), 'zzz')).toBe(false);
  });
});
