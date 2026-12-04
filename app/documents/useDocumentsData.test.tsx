import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/apiClient';
import { NO_FILTERS } from './documentLogic';
import { useDocumentSearch } from './useDocumentsData';
import type { DocFilters } from './types';

vi.mock('@/lib/apiClient', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  ApiError: class extends Error { status = 0; },
}));

const filters = (patch: Partial<DocFilters> = {}): DocFilters => ({ ...NO_FILTERS, ...patch });

describe('useDocumentSearch paging', () => {
  beforeEach(() => vi.resetAllMocks());

  it('asks for the plain search address when no page is given', async () => {
    vi.mocked(api.get).mockResolvedValue({ items: [], total: 0, truncated: false, terms: [] });
    const { result } = renderHook(() => useDocumentSearch({ kind: 'home' }, filters()));
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(vi.mocked(api.get)).toHaveBeenCalledWith('/api/documents/search?sort=date&dir=desc');
    expect(result.current.result).toEqual({ items: [], total: 0, truncated: false, terms: [] });
  });

  it('passes the page through and maps the paged answer', async () => {
    vi.mocked(api.get).mockResolvedValue({
      items: [], total: 3, truncated: true, terms: ['pump'],
      offset: 50, next_cursor: 'abc', has_more: true,
    });
    const { result } = renderHook(() => useDocumentSearch({ kind: 'home' }, filters({ q: 'pump' }), { limit: 25, offset: 50 }));
    await waitFor(() => expect(result.current.result).not.toBeNull());
    const [path] = vi.mocked(api.get).mock.calls[0];
    expect(path).toContain('limit=25');
    expect(path).toContain('offset=50');
    expect(result.current.result).toMatchObject({ total: 3, truncated: true, offset: 50, nextCursor: 'abc', hasMore: true });
  });

  it('reads camelCase page fields and keeps an explicit null cursor', async () => {
    vi.mocked(api.get).mockResolvedValue({
      items: [], total: 0, truncated: false, terms: [], offset: 0, nextCursor: null, hasMore: false,
    });
    const { result } = renderHook(() => useDocumentSearch({ kind: 'home' }, filters()));
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(result.current.result).toMatchObject({ offset: 0, nextCursor: null, hasMore: false });
  });
});
