// app/ppe/budget/budgetPriceImport.ts — read a supplier price list (.xlsx)
// into budget line unit prices. Pure parsing/matching here (unit-tested);
// BudgetView owns the file picking and the exceljs load.
import { normalizePpeType } from '../ppeTypes';
import type { BudgetLineSettings } from './budgetCalc';

export interface PriceList {
  /** Normalized item name -> unit price. */
  prices: Map<string, number>;
  nameCol: number;
  priceCol: number;
}

const cellText = (value: unknown): string =>
  value == null ? '' : String(value).trim();

const cellNumber = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const cleaned = value.replace(/[$,]/g, '').trim();
    if (!cleaned) return null;
    const number = Number(cleaned);
    return Number.isFinite(number) ? number : null;
  }
  return null;
};

/**
 * Find the item and price columns. A header row naming both wins; otherwise
 * the list is read as column 1 = item, column 2 = price (the common shape).
 */
export function parsePriceRows(rows: unknown[][]): PriceList {
  let nameCol = 0;
  let priceCol = 1;
  let firstDataRow = 0;

  for (let r = 0; r < Math.min(rows.length, 6); r += 1) {
    const row = rows[r] ?? [];
    let foundName = -1;
    let foundPrice = -1;
    row.forEach((cell, index) => {
      const text = cellText(cell).toLowerCase();
      if (foundName < 0 && /item|product|description|name/.test(text)) foundName = index;
      if (foundPrice < 0 && index !== foundName && /price|cost|usd|amount/.test(text)) foundPrice = index;
    });
    if (foundName >= 0 && foundPrice >= 0) {
      nameCol = foundName;
      priceCol = foundPrice;
      firstDataRow = r + 1;
      break;
    }
  }

  const prices = new Map<string, number>();
  for (let r = firstDataRow; r < rows.length; r += 1) {
    const row = rows[r] ?? [];
    const name = cellText(row[nameCol]);
    const price = cellNumber(row[priceCol]);
    if (!name || price == null || price <= 0) continue;
    const key = normalizePpeType(name);
    if (key && !prices.has(key)) prices.set(key, price);
  }
  return { prices, nameCol, priceCol };
}

/**
 * Apply parsed prices to budget lines. Exact normalized-name match first;
 * otherwise the longest price-list name contained in (or containing) the
 * line item wins, so "Gloves" prices a "Working Gloves" line. Returns the
 * updated lines plus how many changed.
 */
export function applyPrices(
  lines: BudgetLineSettings[],
  prices: Map<string, number>,
): { lines: BudgetLineSettings[]; updated: number } {
  const names = [...prices.keys()];
  let updated = 0;
  const next = lines.map(line => {
    const itemKey = normalizePpeType(line.item);
    let price = prices.get(itemKey);
    if (price == null) {
      let best: string | null = null;
      for (const candidate of names) {
        if (candidate && (itemKey.includes(candidate) || candidate.includes(itemKey))) {
          if (!best || candidate.length > best.length) best = candidate;
        }
      }
      if (best) price = prices.get(best);
    }
    if (price == null) return line;
    updated += 1;
    return { ...line, unit_price: price };
  });
  return { lines: next, updated };
}
