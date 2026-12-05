// lib/useModuleData.ts — generic CRUD hook for engineering module pages. Like
// useApiList it refreshes on visibility and reconnect. Polling is opt-in;
// see lib/useAutoRefresh.ts.
// A background refresh never flips `loading` and only surfaces an error after
// two failures in a row.
import { useState, useContext, useEffect, useCallback, useRef } from 'react';
import { API_BASE } from '@/lib/config';
import { authFetch } from '@/lib/api';
import { ApiError } from '@/lib/apiClient';
import { retryTransient } from '@/lib/transientRetry';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import { apiListGeneration, freshList, listCacheKey, loadApiList, PAGE_CACHE_MAX_AGE_MS } from '@/lib/apiListCache';
import { ApiListScope } from '@/lib/apiListScope';

const BASE_URL = API_BASE;
const moduleListAdapter = {};

function moduleUrl(url: string, params?: Record<string, string>): string {
  const query = new URLSearchParams(Object.entries(params ?? {}).filter(([, value]) => value));
  query.sort();
  return query.size ? `${url}?${query}` : url;
}

export interface UseModuleDataOptions {
  /** Background refresh on visibility and reconnect. `every` opts into polling. */
  refresh?: false | { every?: number };
}

export function useModuleData<T extends { id: number | string }>(endpoint: string, options: UseModuleDataOptions = {}) {
  const refreshOpt = options.refresh;
  const every = typeof refreshOpt === 'object' ? refreshOpt.every : undefined;
  const authScope = useContext(ApiListScope);
  const [data,    setData]    = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const url = `${BASE_URL}/api/${endpoint}`;

  const context = JSON.stringify([url, authScope]);
  const [seen, setSeen] = useState(context);
  if (seen !== context) {
    setSeen(context);
    setData([]); setLoading(true); setError(''); setUpdatedAt(null);
  }

  const activeContext = useRef(context);
  useEffect(() => { activeContext.current = context; }, [context]);

  const latest = useRef(0);
  /** True while any read (foreground or quiet) is unsettled; ticks skip while it holds. */
  const busyRef = useRef(false);
  /** Consecutive quiet failures; the error surfaces from the second one. */
  const quietFails = useRef(0);
  /** The params of the latest foreground read, so a background tick re-reads the same slice. */
  const paramsRef = useRef<Record<string, string> | undefined>(undefined);
  // A read that fails because the service is slow, waking up or unreachable is retried (the page keeps loading); a refusal or a
  // bad request is reported at once. The message keeps the "<HTTP status>: <body>" form the pages parse.
  const doFetch = useCallback(async (params: Record<string, string> | undefined, quiet: boolean, reuse = false) => {
    const path = moduleUrl(url, params);
    const cacheKey = authScope ? listCacheKey(authScope, path, false, moduleListAdapter) : null;
    const cached = reuse && cacheKey ? freshList(cacheKey, PAGE_CACHE_MAX_AGE_MS) : undefined;
    if (quiet && cached) return;
    const request = ++latest.current;
    if (!quiet) {
      paramsRef.current = params; quietFails.current = 0; setError('');
      if (!cached) setLoading(true);
    }
    busyRef.current = true;
    try {
      await retryTransient(async () => {
        const read = async () => {
          const r = await authFetch(path);
          if (!r.ok) throw new ApiError(`${r.status}: ${await r.text()}`, r.status);
          const rows: unknown = await r.json();
          if (!Array.isArray(rows)) throw new Error('The server returned an unexpected response.');
          return rows;
        };
        let started: number;
        let snapshot;
        do {
          started = apiListGeneration();
          snapshot = cached ?? (cacheKey
            ? await loadApiList(cacheKey, read)
            : { rows: await read(), receivedAt: Date.now() });
          if (request !== latest.current) return;
        } while (cacheKey && started !== apiListGeneration());
        setData(snapshot.rows as T[]);
        setError('');
        quietFails.current = 0;
        setUpdatedAt(new Date(snapshot.receivedAt));
      }, { cancelled: () => request !== latest.current });
    } catch (e) {
      // A failed background refresh keeps the rows and stays silent the first
      // time; from the second failure in a row the error shows.
      if (request !== latest.current) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setData([]); setUpdatedAt(null); setError(e.message);
      } else if (!quiet || ++quietFails.current >= 2) setError((e as Error).message);
    } finally {
      if (request === latest.current) { busyRef.current = false; if (!quiet) setLoading(false); }
    }
  }, [url, authScope]);

  const refetch = useCallback(async (params?: Record<string, string>) => {
    await doFetch(params, false);
  }, [doFetch]);

  useEffect(() => {
    void doFetch(undefined, false, true);
    return () => {
      latest.current += 1;
      busyRef.current = false;
    };
  }, [doFetch]);

  const quietRefetch = useCallback(() => doFetch(paramsRef.current, true, every === undefined), [doFetch, every]);
  useAutoRefresh(quietRefetch, {
    enabled: refreshOpt !== false,
    every,
    poll: every !== undefined,
    focus: true,
    isLoading: () => busyRef.current,
  });

  const create = async (body: Partial<T>): Promise<T | null> => {
    const r = await authFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(await r.text());
    const created: T = await r.json();
    if (activeContext.current === context) setData(prev => [created, ...prev]);
    return created;
  };

  const update = async (id: number | string, body: Partial<T>): Promise<T | null> => {
    const r = await authFetch(`${url}/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(await r.text());
    const updated: T = await r.json();
    if (activeContext.current === context) setData(prev => prev.map(item => item.id === id ? updated : item));
    return updated;
  };

  const remove = async (id: number | string): Promise<void> => {
    const r = await authFetch(`${url}/${id}`, { method: 'DELETE' });
    if (!r.ok) throw new Error(await r.text());
    if (activeContext.current === context) setData(prev => prev.filter(item => item.id !== id));
  };

  return { data, loading, error, updatedAt, refetch, create, update, remove };
}
