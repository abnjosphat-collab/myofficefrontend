// app/requisitions/calcRequisitions.ts — the per-requisition cost total behind the
// requisitions page, split out of page.tsx per the "extract + test business logic"
// standard (app/timesheets/calcTotals.ts precedent). Previously inline in page.tsx
// with no test coverage at all, despite being the one building block every status/
// section rollup on the page (pending value, approved value, per-section cost, etc.)
// is computed from.
import type { Requisition, RequisitionItem } from './types';
import type { SageReference } from './SageReferences';

export function itemTotal(items: RequisitionItem[]): number {
  return items.reduce((s, i) => s + i.costPerUnit * i.quantity, 0);
}

/** One register for purchase requisitions and Sage references (30 Dec 2026): the page shows both kinds
 *  in a single list behind one search, each row badged by kind. The two record types keep their own
 *  tables, dialogs and workflows underneath — this only unifies how they are found and listed. */
export type RegisterKindFilter = 'all' | 'requisition' | 'sage';
export type UnifiedRow = { kind: 'requisition'; req: Requisition } | { kind: 'sage'; ref: SageReference };

export const unifiedRowId = (r: UnifiedRow): string => (r.kind === 'requisition' ? `req:${r.req.id}` : `sage:${r.ref.id}`);

export function sageMatchesSearch(ref: SageReference, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  return [ref.requesterName, ref.requesterEmployeeId, ref.sageNumber, ref.itemsText, ref.requesterSection].join(' ').toLowerCase().includes(q);
}

/**
 * The unified rows for the register. `reqsFiltered` already carries the page's search and
 * requisition filters. Sage rows join under the same search, but only while no
 * requisition-only filter (status/priority/section/date) is active: those filters describe
 * requisitions, so an active one means the reader is narrowing requisitions, not browsing
 * the whole register.
 */
export function unifiedRegisterRows(
  reqsFiltered: readonly Requisition[],
  sageRefs: readonly SageReference[],
  kind: RegisterKindFilter,
  search: string,
  reqFiltersActive: boolean,
): UnifiedRow[] {
  const reqRows: UnifiedRow[] = kind === 'sage' ? [] : reqsFiltered.map(req => ({ kind: 'requisition', req }));
  const sageRows: UnifiedRow[] = kind === 'requisition' || reqFiltersActive
    ? []
    : sageRefs.filter(ref => sageMatchesSearch(ref, search)).map(ref => ({ kind: 'sage', ref }));
  return [...reqRows, ...sageRows];
}
