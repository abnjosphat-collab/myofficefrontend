// app/ppe/useOrderList.ts — the PPE order list: overdue items join on their own (see orderBasket.ts); what someone flags by hand is shared by everyone who signs in.
// It lives on the server (`/api/ppe-order-list`, table `ppe_order_list`), so a colleague on another computer sees the same list and a
// cleared browser does not lose it. Reads keep loading through a slow service; a failed read is an error, never an empty list. Changes
// show at once and are undone (with the reason) if the server refuses them. A list kept in this browser before the move is added to the
// shared list once, then removed from the browser. Pass a department to read and change that register's slice (Mining) instead of
// Engineering; lines for a Mining person's records follow the person, so record lines need no other change.
'use client';

import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/apiClient';
import { withDepartment } from '@/lib/api';
import { todayLocal } from '@/lib/dates';
import { useApiList } from '@/lib/useApiList';
import { orderEntryFulfilled, type OrderListEntry } from './calcPPE';
import { exclusionId, freeLineId } from './orderBasket';

const PATH = '/api/ppe-order-list';
const LOCAL_KEY = 'oz_ppe_order_list';

function readLocal(): OrderListEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((e): e is OrderListEntry => !!e && typeof e === 'object' && typeof (e as OrderListEntry).record_id === 'string') : [];
  } catch { return []; }
}
const clearLocal = () => { try { localStorage.removeItem(LOCAL_KEY); } catch { /* storage unavailable */ } };

export interface OrderLinePatch {
  qty?: number; size?: string; note?: string;
  /** Only to graduate a legacy line (stored without kind); anything else is refused. */
  kind?: 'line'; source?: 'manual'; follow_up?: boolean;
}

export interface OrderStampPatch {
  ordered_at?: string; issued_at?: string; slip_id?: string; slipped_at?: string; issued_slip_id?: string; issued_slipped_at?: string; archived_at?: string; issued_archived_at?: string;
}

export interface FreeLineDraft {
  ppe_type: string; item_name: string; size?: string; qty?: number; note?: string;
  /** Who it is for, when someone is known (shown as-is; never matched to the register). */
  employee_name?: string;
  /** Which section's order it goes on (a free line has no person to take a section from). */
  section?: string;
}

export function useOrderList(department?: string | null) {
  const path = withDepartment(PATH, department);
  const list = useApiList<OrderListEntry>(path);
  const entries = list.items;
  const latest = useRef(entries);
  useEffect(() => { latest.current = entries; });
  const { setItems, refetch } = list;

  // Move what this browser held before the list was shared (adding is idempotent, so a second run adds nothing).
  // Legacy lines predate the Mining register: they move unscoped, never into a department slice.
  const movedRef = useRef(false);
  useEffect(() => {
    if (!list.loaded || movedRef.current) return;
    movedRef.current = true;
    const local = readLocal();
    if (local.length === 0) { clearLocal(); return; }
    api.post<{ added: number }>(PATH, { entries: local })
      .then(result => { clearLocal(); void refetch(); if (result.added > 0) toast.success(`${result.added} ${result.added === 1 ? 'item' : 'items'} from this browser added to the shared order list.`); })
      .catch(() => { movedRef.current = false; /* kept in the browser; tried again on the next visit */ });
  }, [list.loaded, refetch]);

  /** Apply a change on screen at once, send it, and put the list back as the server has it if the server refuses. */
  const change = useCallback((apply: (prev: OrderListEntry[]) => OrderListEntry[], send: () => Promise<unknown>) => {
    setItems(apply);
    send().catch(error => { toast.error(`The order list was not changed: ${error instanceof Error ? error.message : 'the server did not accept it.'}`); void refetch(); });
  }, [setItems, refetch]);

  // record_id uniqueness: clicking "Add to order list" twice on the same item must not double it up in the exported quantities.
  const addMany = useCallback((toAdd: OrderListEntry[]) => {
    const existing = new Set(latest.current.map(e => e.record_id));
    const now = new Date().toISOString();
    // Stamp the server's defaults onto bare entries (Due/week/choose adds): without kind the optimistic lines would read as
    // legacy rows and wrongly raise the tidy banner until the next refetch. Explicit kinds (excluded, free) always win.
    const fresh = toAdd.filter((e, i) => !existing.has(e.record_id) && toAdd.findIndex(x => x.record_id === e.record_id) === i).map(e => ({ ...e, kind: e.kind ?? 'line', source: e.source ?? 'manual', qty: e.qty ?? 1, added_at: e.added_at ?? now }));
    if (fresh.length === 0) return;
    change(prev => [...prev, ...fresh], () => api.post(PATH, { entries: fresh }));
  }, [change]);

  const removeMany = useCallback((recordIds: string[]) => {
    const ids = new Set(recordIds);
    if (!latest.current.some(e => ids.has(e.record_id))) return;
    change(prev => prev.filter(e => !ids.has(e.record_id)), () => api.post(`${path}/remove`, { record_ids: [...ids] }));
  }, [change, path]);

  const remove = useCallback((recordId: string) => removeMany([recordId]), [removeMany]);

  /** Lift an exclusion (removing what is not there is already a no-op). */
  const restore = useCallback((recordId: string) => removeMany([recordId]), [removeMany]);

  /** Edit a stored line in place (quantity, size, note); kind/source only graduate a legacy line. A refused edit comes back with the reason. */
  const update = useCallback((recordId: string, patch: OrderLinePatch) => {
    if (!latest.current.some(e => e.record_id === recordId)) return;
    change(prev => prev.map(e => (e.record_id === recordId ? { ...e, ...patch } : e)), () => api.patch(`${path}/${recordId}`, patch));
  }, [change, path]);

  /** Flags (or unflags) a line for follow-up: chase whether this person actually got the item. */
  const toggleFollowUp = useCallback((id: string, followUp: boolean) => { update(id, { follow_up: followUp }); }, [update]);

  /** Lifecycle stamps (ordered / issued / slip) applied to named lines in one write; an empty string clears a stamp. */
  const stamp = useCallback((recordIds: string[], patch: OrderStampPatch) => {
    if (!recordIds.length) return;
    const ids = new Set(recordIds);
    change(prev => prev.map(e => (ids.has(e.record_id) ? { ...e, ...patch, ...(patch.issued_at ? { follow_up: false } : {}) } : e)), () => api.post(`${path}/stamp`, { record_ids: recordIds, ...patch }));
  }, [change, path]);

  /** Shut an automatic line out: stored under "x:<id>:<expiry>" so a renewal (new expiry) brings it back. */
  const exclude = useCallback((entry: OrderListEntry) => {
    addMany([{ ...entry, record_id: exclusionId(entry.record_id, entry.expiry_date), kind: 'excluded', source: 'manual' }]);
  }, [addMany]);

  /** A line for something with no PPE record (spares, extras): stored under "free:<uuid>", no person required. */
  const addFree = useCallback((draft: FreeLineDraft) => {
    addMany([{ record_id: freeLineId(), employee_id: '', employee_name: draft.employee_name ?? '', ppe_type: draft.ppe_type, item_name: draft.item_name, size: draft.size ?? '', qty: draft.qty ?? 1, note: draft.note ?? '', ...(draft.section ? { section: draft.section } : {}), kind: 'free', source: 'manual' }]);
  }, [addMany]);

  /** Close out order lines fulfilled by a newly issued item (same employee + type + size): unordered lines
   *  drop off To order; ordered lines are stamped issued instead, so they land in the next collection slip. */
  const removeFulfilled = useCallback((employeeId: string, ppeType: string, size: string) => {
    const matches = latest.current.filter(e => orderEntryFulfilled(e, employeeId, ppeType, size));
    const stampIds = matches.filter(e => e.ordered_at && !e.issued_slip_id).map(e => e.record_id);
    const dropIds = matches.filter(e => !(e.ordered_at && !e.issued_slip_id)).map(e => e.record_id);
    if (stampIds.length) stamp(stampIds, { issued_at: todayLocal() });
    if (dropIds.length) removeMany(dropIds);
  }, [removeMany, stamp]);

  /** Empty what was added by hand (manual + free lines); exclusions stay — they are decisions, not clutter. */
  const clearManual = useCallback(() => {
    const ids = latest.current.filter(e => e.kind !== 'excluded').map(e => e.record_id);
    if (ids.length === 0) return;
    change(prev => prev.filter(e => e.kind === 'excluded'), () => api.post(`${path}/remove`, { record_ids: ids }));
  }, [change, path]);

  const has = useCallback((recordId: string) => entries.some(e => e.record_id === recordId), [entries]);

  return { entries, addMany, remove, removeMany, removeFulfilled, exclude, restore, update, toggleFollowUp, stamp, addFree, clearManual, has, loading: list.loading, loaded: list.loaded, error: list.error, errorStatus: list.errorStatus, refetch };
}
