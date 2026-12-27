// app/compressors/useCompressorsData.test.tsx — the rebuilt hook: previousOf picks the reading before the
// chosen day (or the starting meter), today's recorded set comes from the one date call, an invalid reading
// is refused before anything is posted, and a valid one posts the cumulative totals for the chosen day.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Compressor, ReadingRow } from './types';

const get = vi.fn(); const post = vi.fn(); const patch = vi.fn(); const put = vi.fn(); const del = vi.fn();
vi.mock('@/lib/apiClient', () => ({ api: {
  get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a),
  patch: (...a: unknown[]) => patch(...a), put: (...a: unknown[]) => put(...a), delete: (...a: unknown[]) => del(...a),
} }));

const hoisted = vi.hoisted(() => ({ items: [] as Compressor[] }));
vi.mock('@/lib/useApiList', () => ({ useApiList: () => ({
  items: hoisted.items, loaded: true, loading: false, error: null, errorStatus: null,
  refetch: vi.fn(async () => {}), updatedAt: null,
}) }));

import { previousOf, useCompressorsData } from './useCompressorsData';

const unit: Compressor = {
  id: 1, name: 'Compressor One', model: 'GA37', capacity: '37 kW', location: 'Main Plant', status: 'running',
  total_running_hours: 990, total_loaded_hours: 700, initial_total_running: 100, initial_total_loaded: 60,
};
const rows: ReadingRow[] = [
  { date: '2026-12-10', total_running_hours: 900, total_loaded_hours: 600 },
  { date: '2026-12-14', total_running_hours: 980, total_loaded_hours: 695 },
  { date: '2026-12-16', total_running_hours: 995, total_loaded_hours: 702 },
];

beforeEach(() => {
  get.mockReset(); post.mockReset(); patch.mockReset(); put.mockReset(); del.mockReset();
  hoisted.items = [unit];
  get.mockImplementation(async (path: string) => {
    if (path.startsWith('/api/compressors/service-due')) return [];
    if (path.startsWith('/api/compressors/readings/date/')) return { data: [{ compressor_id: 1, date: '2026-12-16', total_running_hours: 995, total_loaded_hours: 702 }] };
    if (path.startsWith('/api/compressors/readings/1/detailed')) return { data: [rows[1], rows[0]] }; // unsorted on purpose
    throw new Error(`unexpected GET ${path}`);
  });
  post.mockResolvedValue({});
});

const flush = async () => { await act(async () => {}); };

describe('previousOf', () => {
  it('picks the last reading before the chosen day', () => {
    expect(previousOf(rows, '2026-12-16', unit)).toEqual({ total_running_hours: 980, total_loaded_hours: 695, date: '2026-12-14' });
  });
  it('falls back to the starting meter when there is no earlier reading', () => {
    expect(previousOf(rows, '2026-12-09', unit)).toEqual({ total_running_hours: 100, total_loaded_hours: 60, date: 'Initial' });
    expect(previousOf([], '2026-12-16', unit).total_running_hours).toBe(100);
  });
});

describe('useCompressorsData', () => {
  it('derives today\u2019s recorded set from the date call', async () => {
    const { result } = renderHook(() => useCompressorsData('2026-12-16'));
    await flush();
    expect(result.current.todayIds.has(1)).toBe(true);
    expect(result.current.today.loaded).toBe(true);
  });

  it('loads one unit\u2019s history oldest first', async () => {
    const { result } = renderHook(() => useCompressorsData('2026-12-16'));
    await flush();
    let history: ReadingRow[] = [];
    await act(async () => { history = await result.current.loadHistory(1); });
    expect(history.map(r => r.date)).toEqual(['2026-12-10', '2026-12-14']);
  });

  it('refuses a reading below the previous total before posting', async () => {
    const { result } = renderHook(() => useCompressorsData('2026-12-16'));
    await flush();
    await expect(result.current.saveReading(1, { total_running_hours: 980, total_loaded_hours: 695, date: '2026-12-14' },
      { running: 970, loaded: 690, pressure: 0, temperature: 0, notes: '' })).rejects.toThrow('Cannot be below the previous total of 980.0 h.');
    expect(post).not.toHaveBeenCalled();
  });

  it('posts the cumulative totals for the chosen day', async () => {
    const { result } = renderHook(() => useCompressorsData('2026-12-16'));
    await flush();
    await act(async () => {
      await result.current.saveReading(1, { total_running_hours: 980, total_loaded_hours: 695, date: '2026-12-14' },
        { running: 995, loaded: 702, pressure: 7, temperature: 65, notes: 'ok' });
    });
    expect(post).toHaveBeenCalledWith('/api/compressors/daily-entries/cumulative', {
      compressor_id: 1, date: '2026-12-16', current_total_running: 995, current_total_loaded: 702,
      pressure: 7, temperature: 65, notes: 'ok',
    });
  });

  it('adds a tracked compressor from a register unit and removes on request', async () => {
    const { result } = renderHook(() => useCompressorsData('2026-12-16'));
    await flush();
    await act(async () => { await result.current.addCompressor({ equipment_id: 21, status: 'standby', initial_total_running: 120, initial_total_loaded: 80 }); });
    expect(post).toHaveBeenCalledWith('/api/compressors/compressors', { equipment_id: 21, status: 'standby', initial_total_running: 120, initial_total_loaded: 80 });
    await act(async () => { await result.current.removeCompressor(1); });
    expect(del).toHaveBeenCalledWith('/api/compressors/compressors/1');
  });
});
