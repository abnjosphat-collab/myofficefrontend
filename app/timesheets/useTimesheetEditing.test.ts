import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { toast } from 'sonner';
import { useTimesheetEditing } from './useTimesheetEditing';
import type { TimesheetEntry } from './types';
import { api } from './useTimesheetsData';

vi.mock('./useTimesheetsData', () => ({ api: { create: vi.fn(), update: vi.fn(), delete: vi.fn() } }));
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

  it('legacy caller without an opened entry sends no expectation', async () => {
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

  it('editor save sends the OPEN-time expectation, not the refreshed state (F-4)', async () => {
    vi.mocked(api.update).mockResolvedValue(ts(1, '2026-10-20', { updated_at: 't2' }));
    // State was refreshed after the editor opened (row now at t2); the snapshot is t1.
    const { result } = setup([ts(1, '2026-10-20', { updated_at: 't2' })]);
    await result.current.saveEntry('1', new Date(2026, 9, 20), entry, ts(1, '2026-10-20', { updated_at: 't1' }));
    expect(api.update).toHaveBeenCalledWith(9, expect.objectContaining({ expected_updated_at: 't1' }));
  });

  it('editor save on a day opened empty expects no saved row yet (F-4)', async () => {
    vi.mocked(api.create).mockResolvedValue(ts(1, '2026-10-20'));
    // Even if a refresh meanwhile loaded a row for the day, the open-time expectation stands.
    const { result } = setup([ts(1, '2026-10-20', { updated_at: 't9' })]);
    await result.current.saveEntry('1', new Date(2026, 9, 20), entry, null);
    expect(api.update).not.toHaveBeenCalled();
    expect(vi.mocked(api.create).mock.calls[0][0]).toMatchObject({ expected_updated_at: null });
  });

  it('editor save on a derived day also expects no saved row yet (F-4)', async () => {
    vi.mocked(api.create).mockResolvedValue(ts(1, '2026-10-20'));
    const { result } = setup([]);
    await result.current.saveEntry('1', new Date(2026, 9, 20), entry, ts(1, '2026-10-20', { id: undefined, _auto: 'leave' }));
    expect(vi.mocked(api.create).mock.calls[0][0]).toMatchObject({ expected_updated_at: null });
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
    vi.mocked(api.update).mockRejectedValueOnce(new Error('boom'));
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
