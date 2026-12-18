import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/apiClient';
import { useApiList } from './useApiList';
import { invalidateApiLists } from './apiListCache';
import { ApiListScope } from './apiListScope';
import type { PropsWithChildren } from 'react';

vi.mock('@/lib/apiClient', () => {
  class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }
  return { ApiError, api: { get: vi.fn() } };
});
const { ApiError } = await import('@/lib/apiClient');

describe('useApiList', () => {
  beforeEach(() => { vi.resetAllMocks(); invalidateApiLists(); });

  it('shares concurrent reads, reuses recent rows after reopening, and fetches after a write', async () => {
    vi.mocked(api.get).mockResolvedValue([{ id: 12 }]);
    const wrapper = ({ children }: PropsWithChildren) => <ApiListScope.Provider value="employee-a">{children}</ApiListScope.Provider>;
    const mount = () => renderHook(() => useApiList('/api/test-register'), { wrapper });
    const first = mount();
    const second = mount();
    await waitFor(() => expect(second.result.current.loaded).toBe(true));
    expect(api.get).toHaveBeenCalledOnce();
    first.unmount(); second.unmount();
    const reopened = mount();
    await waitFor(() => expect(reopened.result.current.items).toEqual([{ id: 12 }]));
    expect(api.get).toHaveBeenCalledOnce();
    reopened.unmount();
    invalidateApiLists();
    const afterWrite = mount();
    await waitFor(() => expect(afterWrite.result.current.loaded).toBe(true));
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('drops displayed rows when the account or its scope changes', async () => {
    let scope = 'employee-a';
    const wrapper = ({ children }: PropsWithChildren) => <ApiListScope.Provider value={scope}>{children}</ApiListScope.Provider>;
    vi.mocked(api.get).mockResolvedValueOnce([{ id: 12 }]).mockReturnValueOnce(new Promise(() => {}));
    const list = renderHook(() => useApiList('/api/test-register'), { wrapper });
    await waitFor(() => expect(list.result.current.items).toEqual([{ id: 12 }]));
    scope = 'employee-b';
    list.rerender();
    expect(list.result.current.items).toEqual([]);
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('drops old rows immediately when authorization is refused', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([{ id: 12 }]).mockRejectedValueOnce(new ApiError('Access removed', 403));
    const list = renderHook(() => useApiList('/api/test-register'));
    await waitFor(() => expect(list.result.current.items).toEqual([{ id: 12 }]));
    await act(async () => { await list.result.current.refetch(); });
    expect(list.result.current.items).toEqual([]);
    expect(list.result.current.errorStatus).toBe(403);
  });

  it('does not schedule retries when an in-flight read fails after navigation away', async () => {
    vi.useFakeTimers();
    try {
      let fail!: (error: unknown) => void;
      vi.mocked(api.get).mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
      const hook = renderHook(() => useApiList('/api/x', undefined, { refresh: false }));
      hook.unmount();
      await act(async () => { fail(new TypeError('Failed to fetch')); });
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
      expect(api.get).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });

  it('does not resurrect a confirmed deletion when an older refresh finishes', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([{ id: 1 }, { id: 2 }]);
    const { result } = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    let finish!: (rows: { id: number }[]) => void;
    vi.mocked(api.get).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    let refresh!: Promise<void>;
    act(() => { refresh = result.current.refetch(); });
    act(() => result.current.commitItems(rows => rows.filter(row => row.id !== 1)));
    await act(async () => { finish([{ id: 1 }, { id: 2 }]); await refresh; });
    expect(result.current.items).toEqual([{ id: 2 }]);
  });

  it('keeps a confirmed create even when it finishes during the initial read', async () => {
    let finish!: (rows: { id: number }[]) => void;
    vi.mocked(api.get).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { result } = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }));
    act(() => result.current.commitItems(rows => [{ id: 2 }, ...rows]));
    await act(async () => { finish([{ id: 1 }]); });
    expect(result.current.items).toEqual([{ id: 2 }, { id: 1 }]);
  });

  it('loads rows and maps them', async () => {
    vi.mocked(api.get).mockResolvedValue([{ id: 1 }, { id: 2 }]);
    const { result } = renderHook(() => useApiList<{ id: number }, string>('/api/x', r => `#${r.id}`));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.items).toEqual(['#1', '#2']);
  });

  it('reports a failure that waiting cannot fix at once, with its status, and never turns it into an empty list', async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError('Not allowed', 403));
    const { result } = renderHook(() => useApiList('/api/x'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.loaded).toBe(false);
    expect(result.current.error).toBe('Not allowed');
    expect(result.current.errorStatus).toBe(403);
  });

  it('keeps the rows it has when a refresh fails', async () => {
    vi.mocked(api.get).mockResolvedValueOnce([{ id: 1 }]);
    const { result } = renderHook(() => useApiList<{ id: number }>('/api/x'));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Blip'));
    await act(async () => { await result.current.refetch(); });
    expect(result.current.items).toEqual([{ id: 1 }]);
    expect(result.current.error).toBe('Blip');
  });

  it('requests nothing while disabled, and loads once enabled', async () => {
    vi.mocked(api.get).mockResolvedValue([{ id: 1 }]);
    const { result, rerender } = renderHook(({ on }) => useApiList<{ id: number }>('/api/x', undefined, { enabled: on }), { initialProps: { on: false } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(api.get).not.toHaveBeenCalled();
    expect(result.current.loaded).toBe(false);
    rerender({ on: true });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('starts from nothing when the path changes, so one folder\'s rows are never shown under another', async () => {
    vi.mocked(api.get).mockImplementation((async (p: string) => (p === '/api/a' ? [{ id: 'a' }] : new Promise(() => {}))) as never);
    const { result, rerender } = renderHook(({ path }) => useApiList<{ id: string }>(path), { initialProps: { path: '/api/a' } });
    await waitFor(() => expect(result.current.items).toEqual([{ id: 'a' }]));
    rerender({ path: '/api/b' });
    await waitFor(() => expect(result.current.items).toEqual([]));
    expect(result.current.loaded).toBe(false);
  });

  it('uses a custom fetcher in place of the plain request', async () => {
    const fetcher = vi.fn(async (path: string) => [{ id: path }]);
    const { result } = renderHook(() => useApiList<{ id: string }>('/api/x', undefined, { fetcher }));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.items).toEqual([{ id: '/api/x' }]);
    expect(api.get).not.toHaveBeenCalled();
  });

  describe('a service that is slow or waking up', () => {
    it('keeps loading and retries until it answers, without ever showing a final error', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get).mockRejectedValueOnce(new ApiError('Waking up', 503)).mockRejectedValueOnce(new ApiError('Still waking', 502)).mockResolvedValue([{ id: 1 }]);
        const { result } = renderHook(() => useApiList<{ id: number }>('/api/x'));
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(result.current.loading).toBe(true);
        expect(result.current.loaded).toBe(false);
        expect(result.current.error).toBe('Waking up'); // what it last said, for "still loading"
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(result.current.loading).toBe(true);
        await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
        expect(result.current.loading).toBe(false);
        expect(result.current.loaded).toBe(true);
        expect(result.current.error).toBeNull();
        expect(result.current.items).toEqual([{ id: 1 }]);
        expect(api.get).toHaveBeenCalledTimes(3);
      } finally { vi.useRealTimers(); }
    });

    it('retries a lost connection and a plain 500, but not a malformed answer', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(new ApiError('Boom', 500)).mockResolvedValue([]);
        const { result } = renderHook(() => useApiList('/api/x'));
        await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
        expect(result.current.loaded).toBe(true);
        expect(api.get).toHaveBeenCalledTimes(3);
        vi.mocked(api.get).mockReset().mockResolvedValue({ not: 'a list' });
        const bad = renderHook(() => useApiList('/api/y'));
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(bad.result.current.loading).toBe(false);
        expect(bad.result.current.error).toMatch(/unexpected response/);
        expect(api.get).toHaveBeenCalledTimes(1);
      } finally { vi.useRealTimers(); }
    });

    it('keeps the rows it has while a refresh is retried, and stops retrying when the page goes away', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get).mockResolvedValueOnce([{ id: 1 }]);
        const { result, unmount } = renderHook(() => useApiList<{ id: number }>('/api/x'));
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(result.current.items).toHaveLength(1);
        vi.mocked(api.get).mockRejectedValue(new ApiError('Down', 503));
        await act(async () => { void result.current.refetch(); await vi.advanceTimersByTimeAsync(10); });
        expect(result.current.items).toHaveLength(1);
        expect(result.current.error).toBeNull(); // rows are on screen, so nothing alarming
        const calls = vi.mocked(api.get).mock.calls.length;
        unmount();
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
        expect(vi.mocked(api.get).mock.calls.length).toBe(calls);
      } finally { vi.useRealTimers(); }
    });

    it('a cached list stays silent through the first timed-out refresh, and says so from the second (owner, 18 Dec 2026)', async () => {
      vi.useFakeTimers();
      try {
        const wrapper = ({ children }: PropsWithChildren) => <ApiListScope.Provider value="employee-a">{children}</ApiListScope.Provider>;
        vi.mocked(api.get).mockResolvedValueOnce([{ id: 1 }]);
        const { result } = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }), { wrapper });
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(result.current.items).toHaveLength(1);
        expect(result.current.loaded).toBe(true);
        vi.mocked(api.get).mockRejectedValue(new ApiError('Overtime records are taking a while to load. We will keep trying.', 408));
        await act(async () => { void result.current.refetch(); await vi.advanceTimersByTimeAsync(10); });
        expect(result.current.items).toHaveLength(1);
        expect(result.current.error).toBeNull(); // one slow timed-out refresh: still just loading, no alarming line
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(result.current.error).toContain('taking a while'); // second failure in a row surfaces, retry continues
        expect(result.current.items).toHaveLength(1);
      } finally { vi.useRealTimers(); }
    });
  });

  describe('waking-service timing and manual retry', () => {
    it('retries a timed-out attempt (408) after 1 s, not after the growing delay', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get)
          .mockRejectedValueOnce(new ApiError('Taking too long', 408))
          .mockRejectedValueOnce(new ApiError('Taking too long', 408))
          .mockRejectedValueOnce(new ApiError('Taking too long', 408))
          .mockResolvedValue([{ id: 1 }]);
        const { result } = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }));
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(api.get).toHaveBeenCalledTimes(1);
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(api.get).toHaveBeenCalledTimes(2);
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(api.get).toHaveBeenCalledTimes(3); // the old growing delay would still be waiting (2 s)
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(result.current.loaded).toBe(true);
        expect(api.get).toHaveBeenCalledTimes(4);
      } finally { vi.useRealTimers(); }
    });

    it('caps the growing retry delay when maxRetryDelayMs is passed', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get).mockRejectedValue(new ApiError('Waking up', 503));
        renderHook(() => useApiList('/api/x', undefined, { refresh: false, maxRetryDelayMs: 5_000 }));
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(api.get).toHaveBeenCalledTimes(1);
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(api.get).toHaveBeenCalledTimes(2);
        await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
        expect(api.get).toHaveBeenCalledTimes(3);
        await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
        expect(api.get).toHaveBeenCalledTimes(4);
        await act(async () => { await vi.advanceTimersByTimeAsync(4980); });
        expect(api.get).toHaveBeenCalledTimes(4); // capped at 5 s, not the uncapped 8 s
        await act(async () => { await vi.advanceTimersByTimeAsync(20); });
        expect(api.get).toHaveBeenCalledTimes(5);
      } finally { vi.useRealTimers(); }
    });

    it('a manual refetch supersedes a pending shared read, and rapid repeats coalesce onto the fresh one', async () => {
      const wrapper = ({ children }: PropsWithChildren) => <ApiListScope.Provider value="employee-a">{children}</ApiListScope.Provider>;
      let finishSecond!: (rows: { id: number }[]) => void;
      vi.mocked(api.get)
        .mockImplementationOnce(() => new Promise(() => {})) // first read never settles (stalled)
        .mockImplementationOnce(() => new Promise(resolve => { finishSecond = resolve; }));
      const { result } = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }), { wrapper });
      await act(async () => { await Promise.resolve(); });
      expect(api.get).toHaveBeenCalledOnce();
      act(() => { void result.current.refetch(); });
      expect(api.get).toHaveBeenCalledTimes(2); // fresh attempt started now, not after the stalled read ends
      act(() => { void result.current.refetch(); void result.current.refetch(); });
      expect(api.get).toHaveBeenCalledTimes(2); // rapid repeats share the fresh attempt
      await act(async () => { finishSecond([{ id: 7 }]); await Promise.resolve(); });
      await waitFor(() => expect(result.current.items).toEqual([{ id: 7 }]));
    });

    it('shows the previous snapshot at once on a stale revisit, refreshing behind it, scoped to the account', async () => {
      vi.useFakeTimers();
      try {
        let scope = 'employee-a';
        const wrapper = ({ children }: PropsWithChildren) => <ApiListScope.Provider value={scope}>{children}</ApiListScope.Provider>;
        vi.mocked(api.get).mockResolvedValueOnce([{ id: 1 }]);
        const first = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }), { wrapper });
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(first.result.current.items).toEqual([{ id: 1 }]);
        first.unmount();
        await act(async () => { await vi.advanceTimersByTimeAsync(61_000); }); // snapshot now older than the 60 s reuse age

        vi.mocked(api.get).mockImplementationOnce(() => new Promise(() => {}));
        const reopened = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }), { wrapper });
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(reopened.result.current.items).toEqual([{ id: 1 }]); // previous rows already usable
        expect(reopened.result.current.loaded).toBe(true);
        expect(reopened.result.current.loading).toBe(true); // ...while the refresh runs behind them
        reopened.unmount();

        scope = 'employee-b';
        vi.mocked(api.get).mockImplementationOnce(() => new Promise(() => {}));
        const otherAccount = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }), { wrapper });
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(otherAccount.result.current.items).toEqual([]); // another account never sees the snapshot
        expect(otherAccount.result.current.loaded).toBe(false);
      } finally { vi.useRealTimers(); }
    });

    it('drops seeded stale rows when the refresh is refused, and does not retry a 403', async () => {
      vi.useFakeTimers();
      try {
        const wrapper = ({ children }: PropsWithChildren) => <ApiListScope.Provider value="employee-a">{children}</ApiListScope.Provider>;
        vi.mocked(api.get).mockResolvedValueOnce([{ id: 1 }]);
        const first = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }), { wrapper });
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        first.unmount();
        await act(async () => { await vi.advanceTimersByTimeAsync(61_000); });
        vi.mocked(api.get).mockRejectedValue(new ApiError('Access removed', 403));
        const reopened = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }), { wrapper });
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(reopened.result.current.items).toEqual([]);
        expect(reopened.result.current.errorStatus).toBe(403);
        const calls = vi.mocked(api.get).mock.calls.length;
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
        expect(vi.mocked(api.get).mock.calls.length).toBe(calls); // terminal: no retry loop
      } finally { vi.useRealTimers(); }
    });
  });

  describe('background refresh', () => {
    it('leaves a normal register idle while it remains open', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get).mockResolvedValue([{ id: 1 }]);
        const { result } = renderHook(() => useApiList('/api/normal'));
        await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
        expect(result.current.loaded).toBe(true);
        expect(api.get).toHaveBeenCalledOnce();
      } finally { vi.useRealTimers(); }
    });

    it('re-reads on the 60 s tick without ever flipping loading, and stamps updatedAt', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get).mockResolvedValueOnce([{ id: 1 }]).mockResolvedValue([{ id: 1 }, { id: 2 }]);
        const seen: boolean[] = [];
        const { result } = renderHook(() => {
          const state = useApiList<{ id: number }>('/api/x', undefined, { refresh: { every: 60_000 } });
          seen.push(state.loading);
          return state;
        });
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(result.current.loaded).toBe(true);
        expect(result.current.updatedAt).toBeInstanceOf(Date);
        const first = result.current.updatedAt!.getTime();
        seen.length = 0;
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
        expect(api.get).toHaveBeenCalledTimes(2);
        expect(result.current.items).toEqual([{ id: 1 }, { id: 2 }]);
        expect(seen).not.toContain(true); // no "refreshing" state for DataRegion to show
        expect(result.current.updatedAt!.getTime()).toBeGreaterThanOrEqual(first);
        expect(result.current.error).toBeNull();
      } finally { vi.useRealTimers(); }
    });

    it('stays silent on the first quiet failure and surfaces the second, keeping the rows throughout', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get).mockResolvedValueOnce([{ id: 1 }]);
        const { result } = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: { every: 60_000 } }));
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        vi.mocked(api.get).mockRejectedValue(new ApiError('No', 400));
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
        expect(result.current.items).toEqual([{ id: 1 }]);
        expect(result.current.error).toBeNull();
        expect(result.current.loading).toBe(false);
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
        expect(result.current.items).toEqual([{ id: 1 }]);
        expect(result.current.error).toBe('No'); // the "may be out of date" line may now show
        expect(result.current.errorStatus).toBe(400);
      } finally { vi.useRealTimers(); }
    });

    it('a manual refetch resets the quiet failure count, and a quiet success clears a manual error', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get).mockResolvedValueOnce([{ id: 1 }]);
        const { result } = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: { every: 60_000 } }));
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        vi.mocked(api.get).mockRejectedValue(new ApiError('No', 400));
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); }); // quiet failure 1: silent
        expect(result.current.error).toBeNull();
        await act(async () => { await result.current.refetch(); }); // manual: surfaces + resets the count
        expect(result.current.error).toBe('No');
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); }); // quiet failure 1 again: adds nothing
        expect(result.current.error).toBe('No');
        vi.mocked(api.get).mockResolvedValue([{ id: 9 }]);
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
        expect(result.current.items).toEqual([{ id: 9 }]);
        expect(result.current.error).toBeNull();
      } finally { vi.useRealTimers(); }
    });

    it('never ticks while a request is already in flight', async () => {
      vi.useFakeTimers();
      try {
        let release!: (rows: unknown[]) => void;
        vi.mocked(api.get).mockReturnValueOnce(new Promise(r => { release = r as (rows: unknown[]) => void; }));
        const { result } = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: { every: 60_000 } }));
        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); }); // tick during the first load
        expect(api.get).toHaveBeenCalledTimes(1);
        await act(async () => { release([{ id: 1 }]); await vi.advanceTimersByTimeAsync(10); });
        expect(result.current.loaded).toBe(true);
      } finally { vi.useRealTimers(); }
    });

    it('wires nothing when refresh is false, and honours refresh.every', async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(api.get).mockResolvedValue([{ id: 1 }]);
        const off = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: false }));
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        expect(off.result.current.loaded).toBe(true);
        await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
        expect(api.get).toHaveBeenCalledTimes(1);
        const custom = renderHook(() => useApiList<{ id: number }>('/api/x', undefined, { refresh: { every: 15_000 } }));
        await act(async () => { await vi.advanceTimersByTimeAsync(10); });
        const calls = vi.mocked(api.get).mock.calls.length;
        await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
        expect(vi.mocked(api.get).mock.calls.length).toBe(calls + 1);
        expect(custom.result.current.items).toEqual([{ id: 1 }]);
      } finally { vi.useRealTimers(); }
    });
  });
});
