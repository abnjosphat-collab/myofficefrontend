import { describe, expect, it, vi } from 'vitest';
import { mergeBulkEntryOntoSaved } from './bulkAssign';
import {
  applyNormalHoursFill,
  applyOffFill,
  checkedNormalFill,
  checkedOffFill,
  isFillBlocked,
} from './fillEntry';
import { resolveFillTargetEntry, timesheetWritePayload } from './timesheetWritePayload';
import {
  applyUndoOutcomes,
  createWithReconcile,
  performUndo,
} from './useTimesheetEditing';
import type { TimesheetEntry } from './types';

const SUNDAY = '2026-11-22';

function entry(over: Partial<TimesheetEntry> = {}): TimesheetEntry {
  return { employee_id: 10001, date: SUNDAY, regular_hours: 0, status: 'work', ...over } as TimesheetEntry;
}

/** A 2h pending-OT projection with no saved base, as the effective merge builds it. */
const otProjection = (): TimesheetEntry =>
  entry({
    id: undefined,
    status: 'work',
    regular_hours: 0,
    overtime_hours: 2,
    notes: 'OT (regular): Fixture',
    _auto: 'overtime',
    _moduleApproval: { approved: 0, pending: 1 },
  });

describe('N02 — writes carry the saved base only, never the projection', () => {
  it('a normal fill onto a 22 Nov OT projection writes 10h base-only and retains the projection on read', () => {
    const target = resolveFillTargetEntry('10001', SUNDAY, [], [otProjection()]);
    expect(target?.id).toBeUndefined();
    const outcome = checkedNormalFill({ regular_hours: 10, start_time: '07:00', end_time: '17:00' }, target, 10001, SUNDAY);
    expect(isFillBlocked(outcome)).toBe(false);
    if (isFillBlocked(outcome)) return;
    expect(outcome.entry.status).toBe('work');
    expect(outcome.entry.regular_hours).toBe(10);
    expect(outcome.entry.overtime_hours).toBe(0);
    expect(outcome.entry.notes).toBe('');
    expect(outcome.entry.standby_allowance ?? false).toBe(false);
    expect(outcome.entry.callout_overtime_hours ?? 0).toBe(0);
    expect(outcome.entry.overtime_periods ?? []).toEqual([]);
    const payload = timesheetWritePayload(outcome.entry);
    expect(payload).not.toHaveProperty('_auto');
    expect(payload).not.toHaveProperty('_moduleApproval');
    expect(payload).not.toHaveProperty('id');
    expect(payload.overtime_hours).toBe(0);
  });

  it('timesheetWritePayload strips projection markers but keeps genuinely saved values', () => {
    const out = timesheetWritePayload({
      ...entry({ id: 7, status: 'work', regular_hours: 10, overtime_hours: 3, notes: 'kept', standby_allowance: true }),
      _auto: 'both',
      _moduleApproval: { approved: 1, pending: 1 },
    });
    expect(out.overtime_hours).toBe(3);
    expect(out.notes).toBe('kept');
    expect(out.standby_allowance).toBe(true);
    expect(out).not.toHaveProperty('_auto');
    expect(out).not.toHaveProperty('_moduleApproval');
    expect(out).not.toHaveProperty('id');
  });

  it('resolveFillTargetEntry prefers the persisted row for writes', () => {
    const saved = entry({ id: 9, status: 'work', regular_hours: 8, overtime_hours: 0, notes: '' });
    const merged = entry({ status: 'work', regular_hours: 8, overtime_hours: 2, notes: 'OT (regular): x', _auto: 'overtime' });
    const target = resolveFillTargetEntry('10001', SUNDAY, [saved], [merged]);
    expect(target).toBe(saved);
  });
});

describe('N03 — allowed and blocked fill transitions', () => {
  const normal = { regular_hours: 10, start_time: '07:00', end_time: '17:00' };

  it('blocks Off→Work without consent and allows it with consent', () => {
    const off = entry({ id: 4, status: 'off', regular_hours: 0 });
    expect(checkedNormalFill(normal, off, 10001, SUNDAY)).toEqual({
      blocked: expect.stringContaining('Off'),
    });
    const allowed = checkedNormalFill(normal, off, 10001, SUNDAY, { allowOffToWork: true });
    expect(isFillBlocked(allowed)).toBe(false);
    if (!isFillBlocked(allowed)) expect(allowed.entry.status).toBe('work');
  });

  it('blocks leave (saved and projected), absent and worked-holiday targets', () => {
    expect(checkedNormalFill(normal, entry({ id: 5, status: 'leave' }), 10001, SUNDAY)).toHaveProperty('blocked');
    expect(checkedNormalFill(normal, entry({ _auto: 'leave' }), 10001, SUNDAY)).toHaveProperty('blocked');
    expect(checkedNormalFill(normal, entry({ id: 6, status: 'absent' }), 10001, SUNDAY)).toHaveProperty('blocked');
    expect(checkedNormalFill(normal, entry({ id: 7, status: 'holiday', regular_hours: 8 }), 10001, SUNDAY)).toHaveProperty('blocked');
    expect(checkedNormalFill(normal, entry({ id: 8, status: 'weekend', regular_hours: 0 }), 10001, SUNDAY)).toHaveProperty('blocked');
  });

  it('blocks Off fill on an occupied saved base and on leave', () => {
    expect(checkedOffFill('off', entry({ id: 9, status: 'work', regular_hours: 10 }), 10001, SUNDAY)).toHaveProperty('blocked');
    expect(checkedOffFill('off', entry({ id: 10, status: 'leave' }), 10001, SUNDAY)).toHaveProperty('blocked');
    expect(checkedOffFill('off', entry({ _auto: 'leave' }), 10001, SUNDAY)).toHaveProperty('blocked');
  });

  it('Off fill on an empty or plain-Off day writes zero base and keeps no projection', () => {
    const out = checkedOffFill('off', undefined, 10001, SUNDAY);
    expect(isFillBlocked(out)).toBe(false);
    if (isFillBlocked(out)) return;
    expect(out.entry).toMatchObject({ status: 'off', regular_hours: 0, overtime_hours: 0, standby_allowance: false });
  });

  it('Off fill preserves stored OT, standby, notes and callout; drafts carry none', () => {
    const saved = entry({ id: 11, status: 'off', regular_hours: 0, overtime_hours: 2, standby_allowance: true, notes: 'cover', callout_overtime_hours: 1, callout_count: 1, overtime_periods: [{ x: 1 }] as never });
    const kept = applyOffFill('off', saved, 10001, SUNDAY);
    expect(kept.overtime_hours).toBe(2);
    expect(kept.standby_allowance).toBe(true);
    expect(kept.notes).toBe('cover');
    expect(kept.callout_overtime_hours).toBe(1);
    expect(kept.overtime_periods).toEqual([{ x: 1 }]);
    const fresh = applyOffFill('off', undefined, 10001, SUNDAY);
    expect(fresh).toMatchObject({ overtime_hours: 0, standby_allowance: false, notes: '', callout_overtime_hours: 0 });
  });
});

describe('bulk merge preserves stored values outside the intent', () => {
  it('merges bulk intent onto saved rows and keeps OT, standby, notes and callout', () => {
    const saved = entry({ id: 21, status: 'work', regular_hours: 8, overtime_hours: 2, standby_allowance: true, notes: 'keep', callout_overtime_hours: 1, overtime_periods: [{ x: 1 }] as never });
    const intent = { ...applyNormalHoursFill({ regular_hours: 10 }, undefined, 10001, SUNDAY) };
    const merged = mergeBulkEntryOntoSaved(saved, intent);
    expect(merged.regular_hours).toBe(10);
    expect(merged.overtime_hours).toBe(2);
    expect(merged.standby_allowance).toBe(true);
    expect(merged.notes).toBe('keep');
    expect(merged.callout_overtime_hours).toBe(1);
    expect(merged.total_hours).toBe(10 + 2 + 1);
  });
});

describe('N04 — versioned undo and lost-response recovery', () => {
  it('undo carries the just-written version and a 409 reconciles to the server row', async () => {
    const serverRow = entry({ id: 31, status: 'work', regular_hours: 8, updated_at: 't-new' });
    const apiLike = {
      update: vi.fn(async () => { throw Object.assign(new Error('changed'), { status: 409 }); }),
      delete: vi.fn(async () => undefined),
    };
    const outcomes = await performUndo(apiLike, [{ id: 31, previous: entry({ id: 31, status: 'work', regular_hours: 10 }), writtenUpdatedAt: 't-old' }]);
    expect(apiLike.update).toHaveBeenCalledWith(31, expect.objectContaining({ expected_updated_at: 't-old' }));
    expect(outcomes[0]).toMatchObject({ ok: false, conflict: true });
    const prev = [entry({ id: 31, status: 'work', regular_hours: 10 })];
    expect(applyUndoOutcomes(prev, [{ ...outcomes[0], ok: false, conflict: true, current: serverRow }])).toEqual([serverRow]);
  });

  it('undo keeps the local row when the outcome is unknown', () => {
    const local = [entry({ id: 32, status: 'work', regular_hours: 10 })];
    expect(applyUndoOutcomes(local, [{ id: 32, ok: false, conflict: false }])).toEqual(local);
  });

  it('create reconciles before a bounded retry and never writes twice', async () => {
    const row = entry({ id: 41, status: 'work', regular_hours: 10 });
    const created: unknown[] = [];
    const apiLike = {
      create: vi.fn(async (data: Omit<TimesheetEntry, 'id'>) => {
        created.push(data);
        if (created.length === 1) throw new TypeError('socket hung up');
        return row;
      }),
    };
    const reader = vi.fn(async () => row);
    const { id: _omit1, ...payload } = row;
    const out = await createWithReconcile(apiLike, reader, payload);
    expect(out).toEqual({ row, action: 'duplicate' });
    expect(reader).toHaveBeenCalledTimes(1);
    expect(created).toHaveLength(1);
  });

  it('create retries once when the reconcile read finds nothing', async () => {
    const row = entry({ id: 42, status: 'work', regular_hours: 10 });
    const create = vi.fn<() => Promise<TimesheetEntry>>()
      .mockRejectedValueOnce(new TypeError('socket hung up'))
      .mockResolvedValue(row);
    const apiLike = { create };
    const reader = vi.fn(async () => null);
    const { id: _omit2, ...payload } = row;
    const out = await createWithReconcile(apiLike, reader, payload);
    expect(out.row).toEqual(row);
    expect(out.action).toBe('created');
    expect(apiLike.create).toHaveBeenCalledTimes(2);
  });

  it('create rethrows deterministic failures without retrying', async () => {
    const apiLike = { create: vi.fn(async () => { throw Object.assign(new Error('bad'), { status: 422 }); }) };
    const reader = vi.fn(async () => null);
    await expect(createWithReconcile(apiLike, reader, entry())).rejects.toMatchObject({ status: 422 });
    expect(apiLike.create).toHaveBeenCalledTimes(1);
    expect(reader).not.toHaveBeenCalled();
  });
});
