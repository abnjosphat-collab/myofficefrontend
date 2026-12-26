import { describe, expect, it } from 'vitest';
import { applyPrices, parsePriceRows } from './budgetPriceImport';
import type { BudgetLineSettings } from './budgetCalc';

const line = (item: string): BudgetLineSettings => ({
  key: item.toLowerCase().replace(/\s+/g, '_'),
  item,
  rule: 'per_month',
  qty_per_person: 1,
  who: { kind: 'everyone', sections: [], text: '' },
  unit_price: null,
  buffer_pct: 0,
});

describe('parsePriceRows', () => {
  it('reads item and price columns from a headed list', () => {
    const parsed = parsePriceRows([
      ['Item', 'Pack', 'Unit Price (USD)'],
      ['Working Gloves', 'Pair', 2.5],
      ['Dust Mask', 'Box', '$3.00'],
      ['Ignored row', 'x', 'n/a'],
      ['', 'x', 9],
    ]);
    expect(parsed.prices.get('working gloves')).toBe(2.5);
    expect(parsed.prices.get('dust mask')).toBe(3);
    expect(parsed.prices.size).toBe(2);
  });

  it('falls back to the first two columns without a header', () => {
    const parsed = parsePriceRows([
      ['Coverall', 14],
      ['Safety Boots', 42.75],
    ]);
    expect(parsed.prices.get('coverall')).toBe(14);
    expect(parsed.prices.get('safety boots')).toBe(42.75);
  });

  it('keeps the first price when a name repeats', () => {
    const parsed = parsePriceRows([['Item', 'Price'], ['Gloves', 2], ['Gloves', 9]]);
    expect(parsed.prices.get('gloves')).toBe(2);
  });
});

describe('applyPrices', () => {
  it('matches exactly, then by containment, and counts updates', () => {
    const lines = [line('Working Gloves'), line('Dust Mask'), line('Coverall')];
    const prices = new Map([['gloves', 2.5], ['dust mask', 3]]);
    const { lines: next, updated } = applyPrices(lines, prices);
    expect(updated).toBe(2);
    expect(next[0].unit_price).toBe(2.5);
    expect(next[1].unit_price).toBe(3);
    expect(next[2].unit_price).toBeNull();
  });
});
