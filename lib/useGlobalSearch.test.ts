// lib/useGlobalSearch.test.ts — the shared entity fetch behind both search
// surfaces: debounced, skipped under two characters, and a failed lookup
// clears the previous query's hits instead of leaving them on screen.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('@/lib/apiClient', () => ({ api: { get: (...args: unknown[]) => get(...args) } }));

import { EMPTY_SEARCH_GROUPS, personHref, useGlobalSearch } from './useGlobalSearch';

beforeEach(() => {
  get.mockReset();
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); });

const advance = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); };

describe('useGlobalSearch', () => {
  it('fetches the entity groups for a query of two or more characters', async () => {
    get.mockResolvedValue({ people: [{ id: 7, label: 'Pam Moyo', sublabel: 'C1001' }], equipment: [], documents: [] });
    const { result } = renderHook(({ value }) => useGlobalSearch(value), { initialProps: { value: 'pam' } });
    await advance(300);
    expect(get).toHaveBeenCalledWith('/api/search?q=pam', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(result.current.groups.people).toEqual([{ id: 7, label: 'Pam Moyo', sublabel: 'C1001' }]);
    expect(result.current.loading).toBe(false);
  });

  it('never calls the endpoint under two characters', async () => {
    const { result } = renderHook(({ value }) => useGlobalSearch(value), { initialProps: { value: 'p' } });
    await advance(1000);
    expect(get).not.toHaveBeenCalled();
    expect(result.current.groups).toEqual(EMPTY_SEARCH_GROUPS);
  });

  it('clears stale hits when the next lookup fails', async () => {
    get.mockResolvedValueOnce({ people: [{ id: 7, label: 'Pam Moyo', sublabel: 'C1001' }], equipment: [], documents: [] });
    const { result, rerender } = renderHook(({ value }) => useGlobalSearch(value), { initialProps: { value: 'pam' } });
    await advance(300);
    expect(result.current.groups.people).toHaveLength(1);
    get.mockRejectedValueOnce(new Error('offline'));
    rerender({ value: 'pamx' });
    await advance(300);
    expect(result.current.groups).toEqual(EMPTY_SEARCH_GROUPS);
  });

  it('clears hits when the query shrinks below two characters', async () => {
    get.mockResolvedValue({ people: [{ id: 7, label: 'Pam Moyo', sublabel: 'C1001' }], equipment: [], documents: [] });
    const { result, rerender } = renderHook(({ value }) => useGlobalSearch(value), { initialProps: { value: 'pam' } });
    await advance(300);
    expect(result.current.groups.people).toHaveLength(1);
    rerender({ value: 'p' });
    expect(result.current.groups).toEqual(EMPTY_SEARCH_GROUPS);
  });
});

describe('personHref', () => {
  it('links into the hit’s own department register with the name as search', () => {
    expect(personHref({ id: 7, label: 'Pam Moyo', sublabel: '', department: 'Mining' }))
      .toBe('/employees?department=Mining&q=Pam%20Moyo');
    expect(personHref({ id: 7, label: 'Pam Moyo', sublabel: '' })).toBe('/employees?q=Pam%20Moyo');
  });
});
