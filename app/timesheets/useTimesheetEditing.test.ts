import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { useTimesheetEditing } from './useTimesheetEditing';
import type { TimesheetEntry } from './types';
import { api } from './useTimesheetsData';

vi.mock('./useTimesheetsData', () => ({ api: { create: vi.fn(), update: vi.fn(), delete: vi.fn(), timesheets: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const ts = (employee_id: number, date: string, over: Partial<TimesheetEntry> = {}): TimesheetEntry => ({ id: 9, employee_id, date, status: 'work', regular_hours: 10, ...over });

describe('saveEntry concurrency', () => {
  const entry = { employee_id: 1, date: '2026-10-20', regular_hours: 8, status: 'work' } as Omit<TimesheetEntry, 'id'>;
  const setup = (timesheets: TimesheetEntry[]) => renderHook(() => useTimesheetEditing({
    timesheets, setTimesheets: vi.fn(), effectiveTimesheets: timesheets,
  }));

  beforeEach(() => { vi.mocked(api.update).mockReset(); vi.mocked(api.create).mockReset(); });

  it('update includes expected_updated_at from the loaded row', async () => {
    vi.mocked(api.update).mockResolvedValue(ts(1, '2026-10-20'));
    const { result } = setup([ts(1, '2026-10-20', { updated_at: 't0' })]);
    await result.current.saveEntry('1', new Date(2026, 9, 20), entry);
    expect(api.update).toHaveBeenCalledWith(9, expect.objectContaining({ expected_updated_at: 't0' }));
  });

  it('create sends no expectation', async () => {
    vi.mocked(api.create).mockResolvedValue(ts(1, '2026-10-20'));
    const { result } = setup([]);
    await result.current.saveEntry('1', new Date(2026, 9, 20), entry);
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.create).mock.calls[0][0]).not.toHaveProperty('expected_updated_at');
  });

  it('omits the key when the row lacks updated_at', async () => {
    vi.mocked(api.update).mockResolvedValue(ts(1, '2026-10-20'));
    const { result } = setup([ts(1, '2026-10-20')]);
    await result.current.saveEntry('1', new Date(2026, 9, 20), entry);
    expect(vi.mocked(api.update).mock.calls[0][1]).not.toHaveProperty('expected_updated_at');
  });
});

describe('bulkSave concurrency', () => {
  const conflict = () => Object.assign(new Error('Someone else changed this record since you opened it.'), { status: 409 });
  const setup = (timesheets: TimesheetEntry[]) => {
    const setTimesheets = vi.fn();
    const { result } = renderHook(() => useTimesheetEditing({
      timesheets, setTimesheets, effectiveTimesheets: timesheets,
    }));
    return { result, setTimesheets };
  };
  const settledState = (base: TimesheetEntry[], setTimesheets: ReturnType<typeof vi.fn>) => {
    let state = base;
    for (const [fn] of setTimesheets.mock.calls as [(prev: TimesheetEntry[]) => TimesheetEntry[]][]) state = fn(state);
    return state;
  };

  beforeEach(() => { vi.mocked(api.update).mockReset(); vi.mocked(api.create).mockReset(); vi.mocked(toast.warning).mockClear(); });

  it('sends each row its own expectation', async () => {
    vi.mocked(api.update).mockImplementation(async (id: number) => ts(1, id === 9 ? '2026-10-20' : '2026-10-21'));
    const { result } = setup([ts(1, '2026-10-20', { id: 9, updated_at: 't1' }), ts(1, '2026-10-21', { id: 10, updated_at: 't2' })]);
    await result.current.bulkSave([
      { ...ts(1, '2026-10-20', { regular_hours: 8 }), id: undefined } as Omit<TimesheetEntry, 'id'>,
      { ...ts(1, '2026-10-21', { regular_hours: 8 }), id: undefined } as Omit<TimesheetEntry, 'id'>,
    ]);
    expect(vi.mocked(api.update).mock.calls[0][1]).toMatchObject({ expected_updated_at: 't1' });
    expect(vi.mocked(api.update).mock.calls[1][1]).toMatchObject({ expected_updated_at: 't2' });
  });

  it('a 409 row is skipped and reported while the rest save, and keeps its old value', async () => {
    vi.mocked(api.update)
      .mockRejectedValueOnce(conflict())
      .mockResolvedValueOnce(ts(1, '2026-10-21', { id: 10, regular_hours: 8, updated_at: 't3' }));
    const before = [ts(1, '2026-10-20', { id: 9, regular_hours: 10, updated_at: 't1' }), ts(1, '2026-10-21', { id: 10, regular_hours: 10, updated_at: 't2' })];
    const { result, setTimesheets } = setup(before);
    await result.current.bulkSave([
      { ...ts(1, '2026-10-20', { regular_hours: 8 }), id: undefined } as Omit<TimesheetEntry, 'id'>,
      { ...ts(1, '2026-10-21', { regular_hours: 8 }), id: undefined } as Omit<TimesheetEntry, 'id'>,
    ]);
    expect(vi.mocked(toast.warning)).toHaveBeenCalledWith(expect.stringMatching(/1 entry skipped \u2014 changed by someone else/));
    const state = settledState(before, setTimesheets);
    expect(state.find(e => e.date === '2026-10-20')).toMatchObject({ regular_hours: 10, updated_at: 't1' });
    expect(state.find(e => e.date === '2026-10-21')).toMatchObject({ regular_hours: 8, updated_at: 't3' });
  });

  it('non-409 failures keep the old message and never the skipped wording', async () => {
    vi.mocked(api.update).mockRejectedValue(new Error('boom'));
    const { result } = setup([ts(1, '2026-10-20', { id: 9, updated_at: 't1' })]);
    await result.current.bulkSave([{ ...ts(1, '2026-10-20', { regular_hours: 8 }), id: undefined } as Omit<TimesheetEntry, 'id'>]);
    expect(vi.mocked(toast.warning)).toHaveBeenCalledWith(expect.stringContaining('failed to save: boom'));
    expect(vi.mocked(toast.warning)).not.toHaveBeenCalledWith(expect.stringContaining('skipped'));
  });

  it('omits the key when the rows lack updated_at', async () => {
    vi.mocked(api.update).mockResolvedValueOnce(ts(1, '2026-10-20'));
    const { result } = setup([ts(1, '2026-10-20', { id: 9 })]);
    await result.current.bulkSave([{ ...ts(1, '2026-10-20', { regular_hours: 8 }), id: undefined } as Omit<TimesheetEntry, 'id'>]);
    expect(vi.mocked(api.update).mock.calls[0][1]).not.toHaveProperty('expected_updated_at');
  });
});

describe('saveEntry outcomes', () => {
  const entry = { employee_id: 1, date: '2026-10-20', regular_hours: 8, status: 'work' } as Omit<TimesheetEntry, 'id'>;
  const setup = (timesheets: TimesheetEntry[]) => renderHook(() => useTimesheetEditing({
    timesheets, setTimesheets: vi.fn(), effectiveTimesheets: timesheets,
  }));

  beforeEach(() => {
    vi.mocked(api.update).mockReset();
    vi.mocked(api.create).mockReset();
    vi.mocked(api.timesheets).mockReset();
  });

  it('returns saved with the row on success', async () => {
    vi.mocked(api.update).mockResolvedValue(ts(1, '2026-10-20', { updated_at: 't1' }));
    const { result } = setup([ts(1, '2026-10-20', { id: 9, updated_at: 't0' })]);
    const out = await result.current.saveEntry('1', new Date(2026, 9, 20), entry);
    expect(out).toMatchObject({ status: 'saved' });
  });

  it('returns conflict with the reconciled row after a 409', async () => {
    const serverRow = ts(1, '2026-10-20', { id: 9, regular_hours: 7, updated_at: 't9' });
    vi.mocked(api.update).mockRejectedValue(Object.assign(new Error('changed'), { status: 409 }));
    vi.mocked(api.timesheets).mockResolvedValue([serverRow]);
    const { result } = setup([ts(1, '2026-10-20', { id: 9, updated_at: 't0' })]);
    const out = await result.current.saveEntry('1', new Date(2026, 9, 20), entry);
    expect(out).toEqual({ status: 'conflict', current: serverRow });
  });

  it('returns a bare conflict when the reconcile read fails', async () => {
    vi.mocked(api.update).mockRejectedValue(Object.assign(new Error('changed'), { status: 409 }));
    vi.mocked(api.timesheets).mockRejectedValue(new Error('down'));
    const { result } = setup([ts(1, '2026-10-20', { id: 9, updated_at: 't0' })]);
    expect(await result.current.saveEntry('1', new Date(2026, 9, 20), entry)).toEqual({ status: 'conflict', current: undefined });
  });

  it('returns unknown when a single update outcome cannot be confirmed', async () => {
    vi.mocked(api.update).mockRejectedValue(new TypeError('socket hung up'));
    const { result } = setup([ts(1, '2026-10-20', { id: 9, updated_at: 't0' })]);
    expect(await result.current.saveEntry('1', new Date(2026, 9, 20), entry)).toEqual({ status: 'unknown' });
    expect(vi.mocked(api.update)).toHaveBeenCalledTimes(1);
  });

  it('undoes a create only while the written row is unchanged', async () => {
    const written = ts(1, '2026-10-20', { id: 7, updated_at: 'tw' });
    vi.mocked(api.create).mockResolvedValue(written);
    vi.mocked(api.delete).mockResolvedValue(undefined as never);
    vi.mocked(toast.success).mockClear();
    const setTimesheets = vi.fn();
    const { result } = renderHook(() => useTimesheetEditing({ timesheets: [], setTimesheets, effectiveTimesheets: [] }));
    await result.current.bulkSave([{ ...ts(1, '2026-10-20', { regular_hours: 8 }) } as Omit<TimesheetEntry, 'id'>]);
    const undo = (vi.mocked(toast.success).mock.calls.find(c => Boolean((c[1] as { action?: unknown } | undefined)?.action)) as unknown as [{}, { action: { onClick: () => void } }])[1].action;
    // Someone else changes the created row before Undo.
    vi.mocked(api.timesheets).mockResolvedValue([{ ...written, regular_hours: 4, updated_at: 't-other' }]);
    undo.onClick();
    await waitFor(() => expect(vi.mocked(toast.warning)).toHaveBeenCalledWith(expect.stringMatching(/already updated by someone else/)));
    expect(api.delete).not.toHaveBeenCalled();
    const states = setTimesheets.mock.calls.map(c => (c[0] as (p: TimesheetEntry[]) => TimesheetEntry[])([]));
    const last = states[states.length - 1];
    expect(last.find(e => e.id === 7)).toMatchObject({ regular_hours: 4 });
  });

  it('undoes a create by deleting it when nothing changed it', async () => {
    const written = ts(1, '2026-10-20', { id: 7, updated_at: 'tw' });
    vi.mocked(api.create).mockResolvedValue(written);
    vi.mocked(api.delete).mockResolvedValue(undefined as never);
    vi.mocked(api.timesheets).mockResolvedValue([written]);
    vi.mocked(toast.success).mockClear();
    const setTimesheets = vi.fn();
    const { result } = renderHook(() => useTimesheetEditing({ timesheets: [], setTimesheets, effectiveTimesheets: [] }));
    await result.current.bulkSave([{ ...ts(1, '2026-10-20', { regular_hours: 8 }) } as Omit<TimesheetEntry, 'id'>]);
    const undo = (vi.mocked(toast.success).mock.calls.find(c => Boolean((c[1] as { action?: unknown } | undefined)?.action)) as unknown as [{}, { action: { onClick: () => void } }])[1].action;
    undo.onClick();
    await waitFor(() => expect(api.delete).toHaveBeenCalledWith(7));
  });

  it('returns unknown when a create outcome cannot be confirmed', async () => {
    vi.mocked(api.create).mockRejectedValue(new TypeError('socket hung up'));
    const { result } = setup([]);
    const out = await result.current.saveEntry('1', new Date(2026, 9, 20), entry, {
      reconcileCreate: async () => { throw new Error('down'); },
    });
    expect(out).toEqual({ status: 'unknown' });
  });

  it('acceptServerRow replaces the grid row', async () => {
    vi.mocked(api.update).mockResolvedValue(ts(1, '2026-10-20'));
    const setTimesheets = vi.fn();
    const { result } = renderHook(() => useTimesheetEditing({
      timesheets: [ts(1, '2026-10-20', { id: 9, regular_hours: 10 })], setTimesheets, effectiveTimesheets: [],
    }));
    const serverRow = ts(1, '2026-10-20', { id: 9, regular_hours: 7 });
    result.current.acceptServerRow(serverRow);
    const state = setTimesheets.mock.calls[0][0]([ts(1, '2026-10-20', { id: 9, regular_hours: 10 })]);
    expect(state.find((e: TimesheetEntry) => e.id === 9)).toMatchObject({ regular_hours: 7 });
  });
});
