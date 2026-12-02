// app/timesheets/useTimesheetEditing.ts — everything that writes timesheet rows: one day, many days (with an Undo that restores exactly what
// was there), clearing days, the quick add and remove on a cell, and filling across days.
'use client';

import { toast } from 'sonner';
import { mergeBulkEntryOntoSaved } from './bulkAssign';
import { buildDefaultEntry, canFillFromSource, checkedNormalFill, checkedOffFill, extractFillFromSource, isFillProtectedTarget } from './fillEntry';
import { fmtDate } from './timesheetMeta';
import { resolveFillTargetEntry, timesheetWritePayload } from './timesheetWritePayload';
import type { Employee, TimesheetEntry } from './types';
import { api } from './useTimesheetsData';

type Entry = Omit<TimesheetEntry, 'id'>;
const key = (e: { employee_id: number | string; date: string }) => `${e.employee_id}:${e.date}`;
/** A rejection because someone else changed the row since this page loaded (the server's 409), as opposed to any other failure. */
export const isConflictRejection = (reason: unknown): boolean =>
  typeof reason === 'object' && reason !== null && (reason as { status?: unknown }).status === 409;
/** A failure with no HTTP status — the request may or may not have committed server-side
 *  (transport dropped, tab closed mid-flight). The outcome is unknown, never a clean no. */
export const isUnknownOutcomeRejection = (reason: unknown): boolean =>
  typeof reason === 'object' && reason !== null && !('status' in reason && typeof (reason as { status?: unknown }).status === 'number');
/** The server's current row carried on a 409 (`{ detail, current: row }` contract). The
 *  shared ApiError only keeps the message string, so this is present only when the
 *  transport preserves the body (tests, future client) — otherwise reconcile keeps the
 *  local row and asks for a reload. */
export function extractConflictCurrent(reason: unknown): TimesheetEntry | undefined {
  if (typeof reason !== 'object' || reason === null) return undefined;
  const c = (reason as { current?: unknown }).current;
  if (typeof c === 'object' && c !== null && 'employee_id' in c && 'date' in c) return c as TimesheetEntry;
  return undefined;
}
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const withoutId = (e: TimesheetEntry): Entry => { const copy = { ...e }; delete copy.id; return copy; };

/** One row an undo can restore: the pre-write row plus the version the write produced.
 *  Undo sends that version back as the write expectation, so undoing a row someone else
 *  changed since refuses with 409 instead of blindly overwriting their work. */
export interface UndoPlanEntry { id: number; previous: TimesheetEntry | null; writtenUpdatedAt?: string; written?: TimesheetEntry }

/** What a single dialog save resolves to. Conflict and unknown-outcome never
 *  overwrite or fabricate: the dialog shows the server row (conflict) or asks
 *  for a checked retry (unknown) instead. */
export type SaveOutcome =
  | { status: 'saved'; row: TimesheetEntry }
  | { status: 'conflict'; current?: TimesheetEntry }
  | { status: 'unknown' };
export type UndoOutcome =
  | { id: number; ok: true; row: TimesheetEntry | null }
  | { id: number; ok: false; conflict: boolean; current?: TimesheetEntry };

/** Run one undo plan against an api-like: restores `previous` (or deletes a row the write
 *  created), each guarded by the just-written version. Never throws — every row settles. */
export async function performUndo(
  apiLike: { update: (id: number, data: Partial<TimesheetEntry>) => Promise<TimesheetEntry>; delete: (id: number) => Promise<unknown> },
  plan: UndoPlanEntry[],
): Promise<UndoOutcome[]> {
  const results = await Promise.allSettled(plan.map(({ id, previous, writtenUpdatedAt }) => {
    if (previous) return apiLike.update(id, { ...withoutId(previous), ...(writtenUpdatedAt ? { expected_updated_at: writtenUpdatedAt } : {}) });
    return apiLike.delete(id).then(() => null as TimesheetEntry | null);
  }));
  return results.map((r, i): UndoOutcome => {
    if (r.status === 'fulfilled') return { id: plan[i].id, ok: true, row: r.value ?? plan[i].previous };
    const conflict = isConflictRejection(r.reason);
    return { id: plan[i].id, ok: false, conflict, current: conflict ? extractConflictCurrent(r.reason) : undefined };
  });
}

/** Fold undo outcomes into grid state. Restored rows apply; a 409 carrying the server's
 *  current row reconciles to it; any other failure keeps the local (written) row so a
 *  lost undo never silently reverts to stale data. Pure — tested with a fake api. */
export function applyUndoOutcomes(
  prev: TimesheetEntry[],
  outcomes: UndoOutcome[],
): TimesheetEntry[] {
  const map = new Map(prev.map(ts => [ts.id, ts]));
  outcomes.forEach(o => {
    if (o.ok) {
      if (o.row) map.set(o.id, o.row);
      else map.delete(o.id);
      return;
    }
    if (o.conflict && o.current) map.set(o.id, o.current);
    // Any other failure keeps the local row: the write stands until proven otherwise,
    // so a lost undo never silently reverts to stale data. The caller reports it.
  });
  return [...map.values()];
}

/** Create with lost-response recovery: if the create rejects with an unknown outcome
 *  (transport dropped after commit), reconcile by reading the row back before any retry.
 *  A row that now exists means the first create committed — report it as a duplicate
 *  instead of writing twice. At most one bounded retry, only when the read finds nothing. */
export async function createWithReconcile(
  apiLike: { create: (data: Omit<TimesheetEntry, 'id'>) => Promise<TimesheetEntry> },
  reader: () => Promise<TimesheetEntry | null | undefined>,
  payload: Omit<TimesheetEntry, 'id'>,
): Promise<{ row: TimesheetEntry; action: 'created' | 'duplicate' }> {
  try {
    return { row: await apiLike.create(payload), action: 'created' };
  } catch (e) {
    if (!isUnknownOutcomeRejection(e)) throw e;
    const found = await reader();
    if (found?.id) return { row: found, action: 'duplicate' };
    return { row: await apiLike.create(payload), action: 'created' };
  }
}

export function useTimesheetEditing({ timesheets, setTimesheets, effectiveTimesheets }: {
  timesheets: TimesheetEntry[]; setTimesheets: React.Dispatch<React.SetStateAction<TimesheetEntry[]>>; effectiveTimesheets: TimesheetEntry[];
}) {
  /** Accept the server's version of a row after a conflict: the grid follows it,
   *  and the dialog can reload its form from the same row. */
  const acceptServerRow = (row: TimesheetEntry) => {
    setTimesheets(prev => prev.map(ts => (ts.id === row.id ? row : ts)));
  };
  /** Dialog save: the dialog owns normal-shift fields, callout, standby and notes, but
   *  never edits module overtime or legacy periods — those stored values survive the save
   *  (same-status edits only; a status change rewrites the day's buckets wholesale). */
  const saveEntry = async (empId: string, date: Date, data: Entry, opts?: {
    reconcileCreate?: (entry: Omit<TimesheetEntry, 'id'>) => Promise<TimesheetEntry | null>;
  }): Promise<SaveOutcome> => {
    const ds = fmtDate(date);
    const payload = timesheetWritePayload(data);
    const existing = timesheets.find(ts => String(ts.employee_id) === String(empId) && ts.date === ds);
    if (existing?.id) {
      let write: Entry = payload;
      if (payload.status === existing.status) {
        write = {
          ...payload,
          overtime_hours: existing.overtime_hours ?? payload.overtime_hours,
          holiday_overtime_hours: existing.holiday_overtime_hours ?? payload.holiday_overtime_hours,
          overtime_periods: existing.overtime_periods ?? payload.overtime_periods,
        };
        write.total_hours = (write.regular_hours || 0) + (write.overtime_hours || 0)
          + (write.holiday_overtime_hours || 0) + (write.nightshift_hours || 0)
          + (write.callout_overtime_hours || 0);
      }
      // On an edit, send back the updated_at this row was loaded with: the server refuses the save if someone changed it since.
      try {
        const updated = await api.update(existing.id, { ...write, ...(existing.updated_at ? { expected_updated_at: existing.updated_at } : {}) });
        setTimesheets(prev => prev.map(ts => (ts.id === existing.id ? { ...ts, ...updated } : ts)));
        return { status: 'saved', row: updated };
      } catch (e) {
        if (isUnknownOutcomeRejection(e)) return { status: 'unknown' };
        if (!isConflictRejection(e)) throw e;
        const fromErr = extractConflictCurrent(e);
        if (fromErr?.id != null) return { status: 'conflict', current: fromErr };
        try {
          const rows = await api.timesheets(ds, ds);
          const current = rows.find(ts => String(ts.employee_id) === String(empId) && ts.date === ds);
          return { status: 'conflict', current: current ?? undefined };
        } catch {
          // Someone changed the row but their version is unreadable: still a
          // conflict (never silently overwrite), shown without the comparison.
          return { status: 'conflict', current: undefined };
        }
      }
    }
    const createOnce = () => opts?.reconcileCreate
      // Lost-response guard: reconcile before a bounded retry so a dropped response
      // never writes the base twice (the server also dedupes to action:'duplicate').
      ? createWithReconcile(api, () => opts.reconcileCreate!(payload), payload).then(({ row }) => row)
      : api.create(payload);
    try {
      const row = await createOnce();
      setTimesheets(prev => [...prev, row]);
      return { status: 'saved', row };
    } catch (e) {
      if (isUnknownOutcomeRejection(e)) return { status: 'unknown' };
      throw e;
    }
  };

  const deleteEntry = async (entryId: number) => {
    await api.delete(entryId);
    setTimesheets(prev => prev.filter(ts => ts.id !== entryId));
  };

  /** Reverts one bulk write: restores each touched row to what it was (or deletes it, if it did not exist). Built when the write happened,
   *  not read from live state, so it stays right however many renders pass before Undo is clicked.
   *  Each restore carries the just-written version: a row someone else changed since refuses
   *  with 409 and reconciles to the server's current row instead of overwriting it. */
  const undoBulk = async (plan: UndoPlanEntry[]) => {
    try {
      // Undoing a create means deleting: only delete what we created unchanged.
      // Anything else (changed, deleted, or unreadable since) conflicts or fails
      // instead of destroying newer work — a delete has no version guard server-side.
      const outcomes: UndoOutcome[] = new Array(plan.length);
      const toUndo: { plan: UndoPlanEntry; index: number }[] = [];
      for (let i = 0; i < plan.length; i++) {
        const p = plan[i];
        if (p.previous !== null || !p.written) { toUndo.push({ plan: p, index: i }); continue; }
        let current: TimesheetEntry | undefined;
        try {
          const rows = await api.timesheets(p.written.date, p.written.date);
          current = rows.find(r => r.id === p.id);
        } catch {
          outcomes[i] = { id: p.id, ok: false, conflict: false };
          continue;
        }
        if (!current || current.updated_at !== p.written.updated_at) {
          outcomes[i] = { id: p.id, ok: false, conflict: true, current };
        } else {
          toUndo.push({ plan: p, index: i });
        }
      }
      const rest = await performUndo(api, toUndo.map(t => t.plan));
      rest.forEach((o, k) => { outcomes[toUndo[k].index] = o; });
      const outcomesList = outcomes.filter((o): o is UndoOutcome => o !== undefined);
      setTimesheets(prev => applyUndoOutcomes(prev, outcomesList));
      const conflicts = outcomesList.filter(o => !o.ok && o.conflict);
      const others = outcomesList.filter(o => !o.ok && !o.conflict);
      if (conflicts.length > 0) {
        toast.warning(`${conflicts.length} ${plural(conflicts.length, 'change', 'changes')} already updated by someone else — kept their version. Reload to see it.`);
      }
      if (others.length > 0) toast.warning(`${others.length} ${plural(others.length, 'change', 'changes')} could not be undone.`);
      if (conflicts.length === 0 && others.length === 0) toast.success('Undone.');
    } catch (e) { toast.error(`Undo failed: ${(e as Error).message}`); }
  };

  const bulkSave = async (entries: Entry[], opts?: { quiet?: boolean }) => {
    const previousByKey = new Map<string, TimesheetEntry | null>();
    entries.forEach(entry => { previousByKey.set(key(entry), timesheets.find(ts => String(ts.employee_id) === String(entry.employee_id) && ts.date === entry.date) ?? null); });
    // Bulk intents merge onto saved rows: stored module OT, standby, notes, callout and
    // periods outside the bulk intent survive the write (fill intents are already merged
    // and re-merge idempotently).
    const mergedEntries = entries.map(entry => mergeBulkEntryOntoSaved(previousByKey.get(key(entry)) ?? undefined, entry));

    // Optimistic: the grid shows the new rows at once, and each failure is put back below.
    setTimesheets(prev => {
      const map = new Map(prev.map(ts => [key(ts), ts]));
      mergedEntries.forEach(entry => { map.set(key(entry), { ...entry, id: map.get(key(entry))?.id } as TimesheetEntry); });
      return [...map.values()];
    });

    const results = await Promise.allSettled(mergedEntries.map(async entry => {
      const existing = previousByKey.get(key(entry));
      const payload = timesheetWritePayload(entry);
      // Same guard as the dialog save, per row: a row changed by someone else since this page loaded is refused on its own, not for the whole batch.
      const writeOnce = () => existing?.id
        ? api.update(existing.id, { ...payload, ...(existing.updated_at ? { expected_updated_at: existing.updated_at } : {}) })
        : api.create(payload);
      try {
        return await writeOnce();
      } catch (e) {
        // Unknown outcome (transport dropped mid-flight): one bounded retry.
        // A committed-then-retried create replays as action:'duplicate' server-side,
        // and a committed-then-retried update fails its version guard as a 409 —
        // neither path can silently duplicate or overwrite.
        if (!isUnknownOutcomeRejection(e)) throw e;
        return await writeOnce();
      }
    }));
    const saved = results.filter((r): r is PromiseFulfilledResult<TimesheetEntry> => r.status === 'fulfilled').map(r => r.value)
      .filter((s): s is TimesheetEntry => s != null);
    const failedIdx = results.map((r, i) => (r.status === 'rejected' ? i : -1)).filter(i => i >= 0);

    setTimesheets(prev => {
      const map = new Map(prev.map(ts => [key(ts), ts]));
      saved.forEach(s => map.set(key(s), s));
      failedIdx.forEach(i => { const k = key(mergedEntries[i]); const previous = previousByKey.get(k); if (previous) map.set(k, previous); else map.delete(k); });
      return [...map.values()];
    });

    const conflicts = failedIdx.filter(i => isConflictRejection((results[i] as PromiseRejectedResult).reason));
    const others = failedIdx.filter(i => !isConflictRejection((results[i] as PromiseRejectedResult).reason));
    if (conflicts.length > 0) {
      toast.warning(`${conflicts.length} ${plural(conflicts.length, 'entry', 'entries')} skipped \u2014 changed by someone else since this page loaded. Reload to see their version, then try again.`);
    }
    if (others.length > 0) {
      const first = results[others[0]] as PromiseRejectedResult;
      toast.warning(`${others.length} ${plural(others.length, 'entry', 'entries')} failed to save: ${(first.reason as Error)?.message ?? 'no reason given'}`);
    }
    if (saved.length > 0) {
      // Undo restores the pre-write row guarded by the JUST-WRITTEN version, so a row
      // someone else changed after this save refuses instead of overwriting them.
      // `written` lets undo-of-create verify the row is still exactly what we wrote before deleting it.
      const plan: UndoPlanEntry[] = saved.filter(s => s.id != null).map(s => ({ id: s.id!, previous: previousByKey.get(key(s)) ?? null, writtenUpdatedAt: s.updated_at, written: s }));
      const label = opts?.quiet ? `Filled ${saved.length} ${plural(saved.length, 'day', 'days')}` : `Saved ${saved.length} ${plural(saved.length, 'entry', 'entries')}`;
      toast.success(label, { action: { label: 'Undo', onClick: () => { void undoBulk(plan); } } });
    }
  };

  const undoBulkClear = async (entries: TimesheetEntry[]) => {
    try {
      const results = await Promise.allSettled(entries.map(async e => {
        try {
          return await api.create(withoutId(e));
        } catch (err) {
          if (!isUnknownOutcomeRejection(err)) throw err;
          return await api.create(withoutId(e));
        }
      }));
      const restored = results.filter((r): r is PromiseFulfilledResult<TimesheetEntry> => r.status === 'fulfilled').map(r => r.value);
      setTimesheets(prev => { const map = new Map(prev.map(ts => [key(ts), ts])); restored.forEach(r => map.set(key(r), r)); return [...map.values()]; });
      const failed = results.length - restored.length;
      if (failed > 0) toast.warning(`${failed} ${plural(failed, 'entry', 'entries')} could not be restored.`); else toast.success('Restored.');
    } catch (e) { toast.error(`Undo failed: ${(e as Error).message}`); }
  };

  /** Deletes real entries across a (person x date) selection. Targets with no entry are skipped (nothing to clear); a derived, unsaved
   *  entry has no row to delete. Undo re-creates whatever was actually deleted. */
  const bulkClear = async (targets: { employee_id: number; date: string }[]) => {
    const toDelete = targets.map(({ employee_id, date }) => timesheets.find(ts => String(ts.employee_id) === String(employee_id) && ts.date === date)).filter((ts): ts is TimesheetEntry => !!ts?.id);
    if (toDelete.length === 0) { toast.info('Nothing to clear in the selected days.'); return; }
    const results = await Promise.allSettled(toDelete.map(ts => api.delete(ts.id!)));
    const cleared = toDelete.filter((_, i) => results[i].status === 'fulfilled');
    const ids = new Set(cleared.map(ts => ts.id));
    setTimesheets(prev => prev.filter(ts => !ids.has(ts.id)));
    const failed = results.length - cleared.length;
    if (failed > 0) {
      const first = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      toast.warning(`${failed} ${plural(failed, 'entry', 'entries')} failed to clear: ${(first?.reason as Error)?.message ?? 'no reason given'}`);
    }
    if (cleared.length > 0) toast.success(`Cleared ${cleared.length} ${plural(cleared.length, 'day', 'days')}`, { action: { label: 'Undo', onClick: () => { void undoBulkClear(cleared); } } });
  };

  /** The cell's quick "+": one day with the role's normal hours (a paid holiday where it is one, a worked 2.0× day on a weekend). */
  const quickAdd = async (emp: Employee, day: Date) => { await bulkSave([buildDefaultEntry(emp, day)]); };
  const quickRemove = async (emp: Employee, entry: TimesheetEntry) => { await bulkClear([{ employee_id: parseInt(emp.id), date: entry.date }]); };

  /** Excel-style fill across days: copies normal hours and shift times (or Off) only; the
   *  saved base is the target (never the projected overlay), stored OT/standby/notes/
   *  callout survive, leave-covered days are protected, Off→Work needs explicit consent
   *  (drag fill does not grant it — the day editor does), and blocked days are reported. */
  const fillDays = async (emp: Employee, sourceDay: Date, targetDays: Date[], sourceEntry?: TimesheetEntry) => {
    if (targetDays.length === 0) return;
    if (sourceEntry && !canFillFromSource(sourceEntry)) { toast.info('Fill uses normal work hours only: pick a work day (not leave or 2.0×).'); return; }
    const empId = parseInt(emp.id);
    const fillFrom = sourceEntry ? extractFillFromSource(sourceEntry) : extractFillFromSource(buildDefaultEntry(emp, sourceDay) as TimesheetEntry);
    const entries: Entry[] = [];
    let skipped = 0;
    const blocked: string[] = [];
    for (const day of targetDays) {
      const dateStr = fmtDate(day);
      // Saved base for the write, effective projection for protection: a leave overlay on
      // a saved work row still protects the day even though the write targets the base.
      const existing = resolveFillTargetEntry(emp.id, dateStr, timesheets, effectiveTimesheets);
      const effective = effectiveTimesheets.find(ts => String(ts.employee_id) === String(emp.id) && ts.date === dateStr);
      if (isFillProtectedTarget(effective ?? existing)) { skipped += 1; continue; }
      const outcome = fillFrom.kind === 'off'
        ? checkedOffFill(fillFrom.status, existing, empId, dateStr)
        : checkedNormalFill(fillFrom.normal, existing, empId, dateStr, fillFrom.kind === 'normal' ? { nightAllowanceFromSource: fillFrom.nightAllowance } : undefined);
      if ('blocked' in outcome) { blocked.push(`${dateStr}: ${outcome.blocked}`); continue; }
      entries.push(timesheetWritePayload(outcome.entry));
    }
    if (entries.length === 0) {
      const why = blocked[0] ?? (skipped > 0 ? `No cells filled: ${skipped} protected leave ${plural(skipped, 'day', 'days')} skipped.` : 'Nothing to fill.');
      toast.info(why);
      return;
    }
    await bulkSave(entries, { quiet: true });
    if (skipped > 0) toast.info(`Skipped ${skipped} leave ${plural(skipped, 'day', 'days')} (owned by the Leaves module).`);
    if (blocked.length > 0) toast.info(`Skipped ${blocked.length} ${plural(blocked.length, 'day', 'days')}: ${blocked[0]}`);
  };

  return { saveEntry, deleteEntry, bulkSave, bulkClear, quickAdd, quickRemove, fillDays, acceptServerRow };
}
