// lib/useApiList.ts — load a list endpoint with honest state. Unlike the hooks it replaces, a failed
// request is reported (message + HTTP status) and never becomes an empty list; rows that were already
// loaded stay available through a failed refresh. A failure that waiting can fix (the service waking up, a timeout, no connection) is
// retried with a growing delay while the list keeps loading; any other failure is reported at once. Pair with <DataRegion status={…}> from the UI system.
//
// Reuse fresh authorized rows on navigation. Visibility and reconnect can refresh
// stale lists. Only screens that pass an interval poll while they remain open.
'use client';

import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/apiClient';
import { getAllPages, type PagedOptions } from '@/lib/paged';
import { isTransientError, retryDelay } from '@/lib/transientRetry';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import { apiListGeneration, freshList, invalidateApiLists, listCacheKey, loadApiList, PAGE_CACHE_MAX_AGE_MS } from '@/lib/apiListCache';
import { ApiListScope } from '@/lib/apiListScope';

export interface ApiListState<T> {
  items: T[];
  /** A foreground request is in flight (first load or manual refetch). Background ticks never set this. */
  loading: boolean;
  /** At least one response has been received. */
  loaded: boolean;
  error: string | null;
  errorStatus: number | null;
  refetch: () => Promise<void>;
  /** Replace the items locally (optimistic edits); the next refetch is authoritative. */
  setItems: React.Dispatch<React.SetStateAction<T[]>>;
  /** When the rows last arrived (foreground or background). Null until the first success. */
  updatedAt: Date | null;
}

export interface ApiListOptions<Raw> {
  paged?: boolean;
  pick?: PagedOptions<Raw>['pick'];
  enabled?: boolean;
  fetcher?: (path: string) => Promise<Raw[]>;
  /** Visible-again and online by default. `every` opts into polling. `false` wires nothing. */
  refresh?: false | { every?: number };
  /** Age for reuse in milliseconds. Zero bypasses shared snapshots for an authoritative view. */
  maxAgeMs?: number;
}

/** Additional mutation-safe local updates returned by the live list hook. */
export interface ConfirmedApiListState<T> extends ApiListState<T> {
  /** Apply a confirmed write without allowing an older in-flight read to undo it. */
  commitItems: React.Dispatch<React.SetStateAction<T[]>>;
}

/**
 * `paged`: the endpoint caps rows per request (see lib/paged.ts); fetch every page instead of just the first.
 * Use it for any list route that takes `limit`/`offset`, otherwise a long register is silently cut off.
 * `fetcher` replaces the request (for example to add a timeout and one retry); pass a stable reference.
 * `pick` unwraps a response such as `{ data: [...] }` (pass a stable reference, e.g. `unwrapRows`).
 */
export function useApiList<Raw = unknown, T = Raw>(path: string, map?: (raw: Raw) => T, options: ApiListOptions<Raw> = {}): ConfirmedApiListState<T> {
  const paged = options.paged ?? false;
  const enabled = options.enabled ?? true;
  const pick = options.pick;
  const fetcher = options.fetcher;
  const refreshOpt = options.refresh;
  const maxAgeMs = options.maxAgeMs ?? PAGE_CACHE_MAX_AGE_MS;
  const authScope = useContext(ApiListScope);
  const cacheKey = authScope && maxAgeMs > 0 ? listCacheKey(authScope, path, paged, fetcher ?? pick) : null;
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const mapRef = useRef(map);
  const latest = useRef(0);
  useEffect(() => { mapRef.current = map; });

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedRef = useRef(false);
  useEffect(() => { loadedRef.current = loaded; });
  /** True while any attempt chain (foreground or quiet) is unsettled; ticks skip while it holds. */
  const busyRef = useRef(false);
  /** Consecutive quiet failures; the error surfaces from the second one. */
  const quietFails = useRef(0);
  const pendingCommits = useRef<React.SetStateAction<T[]>[]>([]);
  const commitItems = useCallback<React.Dispatch<React.SetStateAction<T[]>>>(update => {
    if (cacheKey) invalidateApiLists();
    if (busyRef.current) pendingCommits.current.push(update);
    setItems(update);
  }, [cacheKey]);

  const doFetch = useCallback(async (quiet: boolean, reuse = false) => {
    if (timer.current) clearTimeout(timer.current);
    const request = ++latest.current;
    // A new read starts after all prior confirmed writes. Only mutations that
    // finish while THIS read is in flight need to be overlaid on its result.
    pendingCommits.current = [];
    if (!enabled) { if (!quiet) setLoading(false); return; } // nothing is requested until the caller says so (for example, a folder is open)
    if (!quiet) quietFails.current = 0;
    busyRef.current = true;
    const attempt = async (n: number): Promise<void> => {
      try {
        const started = apiListGeneration();
        const cached = reuse && cacheKey ? freshList(cacheKey, maxAgeMs) : undefined;
        const read = () => fetcher ? fetcher(path) : paged ? getAllPages<Raw>(path, { pick }) : api.get<Raw[]>(path);
        if (!quiet && !cached) setLoading(true);
        const snapshot = cached ?? (cacheKey
          ? await loadApiList(cacheKey, read)
          : { rows: await read(), receivedAt: Date.now() });
        if (request !== latest.current) return; // a newer request superseded this one
        const data = snapshot.rows as Raw[];
        if (!Array.isArray(data)) throw new Error('The server returned an unexpected response.');
        if (cacheKey && started !== apiListGeneration() && pendingCommits.current.length === 0) {
          // A write invalidated this shared response while it was in flight.
          timer.current = setTimeout(() => { void attempt(n + 1); }, 0);
          return;
        }
        let next = mapRef.current ? data.map(mapRef.current) : (data as unknown as T[]);
        for (const update of pendingCommits.current) next = typeof update === 'function' ? update(next) : update;
        pendingCommits.current = [];
        setItems(next);
        setLoaded(true); setError(null); setErrorStatus(null);
        quietFails.current = 0;
        setUpdatedAt(new Date(snapshot.receivedAt));
      } catch (e) {
        if (request !== latest.current) return;
        const message = e instanceof Error ? e.message : 'The data could not be loaded.';
        const status = e instanceof ApiError ? e.status : null;
        if (status === 401 || status === 403) {
          setItems([]); setLoaded(false); setUpdatedAt(null);
          setError(message); setErrorStatus(status);
        } else if (isTransientError(e)) {
          // The service is slow, waking up or unreachable: keep loading and try again. Rows already on screen stay quiet; a first load
          // records what the service last said so the page can show it under "still loading".
          if (cacheKey || !loadedRef.current) { setError(message); setErrorStatus(status); }
          timer.current = setTimeout(() => { void attempt(n + 1); }, retryDelay(n));
          return;
        }
        // A failed background refresh keeps the rows and stays silent the first
        // time; from the second failure in a row the "may be out of date" line shows.
        else if (!quiet || ++quietFails.current >= 2) { setError(message); setErrorStatus(status); }
      }
      if (request === latest.current) { busyRef.current = false; if (!quiet) setLoading(false); }
    };
    await attempt(0);
  }, [path, paged, pick, enabled, fetcher, cacheKey, maxAgeMs]);

  const refetch = useCallback(() => doFetch(false), [doFetch]);

  useEffect(() => () => {
    // An in-flight failure after navigation must not start a new retry chain
    // for a screen that no longer exists.
    latest.current += 1;
    busyRef.current = false;
    pendingCommits.current = [];
    if (timer.current) clearTimeout(timer.current);
  }, [doFetch]);

  // A new path (another folder, another query) starts from nothing, so rows of the previous one are never shown under the new one.
  const scope = JSON.stringify([path, enabled, authScope]);
  const [seen, setSeen] = useState(scope);
  if (seen !== scope) { setSeen(scope); setItems([]); setLoaded(false); setError(null); setErrorStatus(null); setUpdatedAt(null); quietFails.current = 0; setLoading(enabled); }
  useEffect(() => { void doFetch(false, true); }, [doFetch]);

  const every = typeof refreshOpt === 'object' ? refreshOpt.every : undefined;
  const quietRefetch = useCallback(() => {
    if (every === undefined && cacheKey && freshList(cacheKey, maxAgeMs)) return;
    return doFetch(true);
  }, [doFetch, every, cacheKey, maxAgeMs]);
  useAutoRefresh(quietRefetch, {
    enabled: enabled && refreshOpt !== false,
    every,
    poll: every !== undefined,
    focus: true,
    isLoading: () => busyRef.current,
  });

  return { items, loading, loaded, error, errorStatus, refetch, setItems, commitItems, updatedAt };
}
