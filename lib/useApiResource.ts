// lib/useApiResource.ts — load one object endpoint (a summary, a stats block) with honest state, the single-record
// counterpart of useApiList: a failed request is reported with its message and status and never becomes a default
// value, and the data already loaded stays available through a failed refresh. Like useApiList it also keeps
// itself fresh when returning to the tab or reconnecting. It polls only when explicitly configured; see
// lib/useAutoRefresh.ts. A background refresh never flips `loading` and only surfaces an error after two
// failures in a row.
'use client';

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/apiClient';
import { isTransientError, retryDelay } from '@/lib/transientRetry';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import { apiListGeneration, freshApiSnapshot, loadApiSnapshot, resourceCacheKey } from '@/lib/apiListCache';
import { ApiListScope } from '@/lib/apiListScope';

export interface ApiResourceState<T> {
  data: T | null;
  /** A foreground request is in flight. Background ticks never set this. */
  loading: boolean;
  loaded: boolean;
  error: string | null;
  errorStatus: number | null;
  refetch: () => Promise<void>;
  /** When the data last arrived (foreground or background). Null until the first success. */
  updatedAt: Date | null;
}

export interface ApiResourceOptions {
  /** Background refresh on visibility and reconnect. `every` opts into polling. */
  refresh?: false | { every?: number };
}

export function useApiResource<T>(path: string, options: ApiResourceOptions = {}): ApiResourceState<T> {
  const refreshOpt = options.refresh;
  const authScope = useContext(ApiListScope);
  const cacheKey = authScope ? resourceCacheKey(authScope, path) : null;
  const every = typeof refreshOpt === 'object' ? refreshOpt.every : undefined;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const latest = useRef(0);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedRef = useRef(false);
  useEffect(() => { loadedRef.current = loaded; });
  /** True while any attempt chain (foreground or quiet) is unsettled; ticks skip while it holds. */
  const busyRef = useRef(false);
  /** Consecutive quiet failures; the error surfaces from the second one. */
  const quietFails = useRef(0);

  const [seenScope, setSeenScope] = useState(authScope);
  if (seenScope !== authScope) {
    setSeenScope(authScope);
    setData(null); setLoaded(false); setLoading(true);
    setError(null); setErrorStatus(null); setUpdatedAt(null);
  }

  const doFetch = useCallback(async (quiet: boolean, reuse = false) => {
    if (timer.current) clearTimeout(timer.current);
    const request = ++latest.current;
    if (!quiet) quietFails.current = 0;
    busyRef.current = true;
    const attempt = async (n: number): Promise<void> => {
      try {
        const started = apiListGeneration();
        const cached = reuse && cacheKey ? freshApiSnapshot<T>(cacheKey) : undefined;
        const read = async () => {
          const result = await api.get<T>(path);
          if (result === null || typeof result !== 'object' || Array.isArray(result)) throw new Error('The server returned an unexpected response.');
          return result;
        };
        if (!quiet && !cached) setLoading(true);
        const snapshot = cached ?? (cacheKey
          ? await loadApiSnapshot(cacheKey, read)
          : { data: await read(), receivedAt: Date.now() });
        if (request !== latest.current) return;
        if (cacheKey && started !== apiListGeneration()) {
          timer.current = setTimeout(() => { void attempt(n + 1); }, 0);
          return;
        }
        setData(snapshot.data); setLoaded(true); setError(null); setErrorStatus(null);
        quietFails.current = 0;
        setUpdatedAt(new Date(snapshot.receivedAt));
      } catch (e) {
        if (request !== latest.current) return;
        const message = e instanceof Error ? e.message : 'The data could not be loaded.';
        const status = e instanceof ApiError ? e.status : null;
        if (status === 401 || status === 403) {
          setData(null); setLoaded(false); setUpdatedAt(null);
          setError(message); setErrorStatus(status);
        } else if (isTransientError(e)) {
          // A slow, waking or unreachable service is waited out: keep loading and try again (see
          // lib/transientRetry.ts). A first load surfaces it for the retrying state; a loaded record
          // only from the second failure in a row, matching useApiList (owner, 18 Dec 2026).
          if (!loadedRef.current || ++quietFails.current >= 2) { setError(message); setErrorStatus(status); }
          timer.current = setTimeout(() => { void attempt(n + 1); }, retryDelay(n));
          return;
        }
        // A failed background refresh keeps the data and stays silent the first
        // time; from the second failure in a row the "may be out of date" line shows.
        else if (!quiet || ++quietFails.current >= 2) { setError(message); setErrorStatus(status); }
      }
      if (request === latest.current) { busyRef.current = false; if (!quiet) setLoading(false); }
    };
    await attempt(0);
  }, [path, cacheKey]);

  const refetch = useCallback(() => doFetch(false), [doFetch]);

  useEffect(() => {
    void doFetch(false, true);
    return () => {
      latest.current += 1;
      busyRef.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [doFetch, authScope]);

  const quietRefetch = useCallback(() => {
    if (every === undefined && cacheKey && freshApiSnapshot(cacheKey)) return;
    return doFetch(true);
  }, [doFetch, every, cacheKey]);
  useAutoRefresh(quietRefetch, {
    enabled: refreshOpt !== false,
    every,
    poll: every !== undefined,
    focus: true,
    isLoading: () => busyRef.current,
  });

  return { data, loading, loaded, error, errorStatus, refetch, updatedAt };
}
