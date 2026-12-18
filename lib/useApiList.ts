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
import { useAutoRefresh, type AutoRefreshReason } from '@/lib/useAutoRefresh';
import { apiListGeneration, forgetInFlight, freshList, invalidateApiLists, listCacheKey, loadApiList, PAGE_CACHE_MAX_AGE_MS, staleList } from '@/lib/apiListCache';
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
  /** Cap for the growing retry delay in milliseconds (default 15 s). A list whose service is known
   *  to wake slowly (free hosting) passes a smaller cap so readiness is noticed sooner; failed
   *  attempts before readiness return no register rows, so the extra attempts cost no register reads. */
  maxRetryDelayMs?: number;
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
  const maxRetryDelayMs = options.maxRetryDelayMs ?? 15_000;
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
        // Stale-while-revalidate: a reopening screen whose snapshot is older than the reuse age
        // shows those account-scoped rows at once (the key carries the account; a permission
        // refusal still clears them below) and refreshes behind them. The status becomes
        // "refreshing" and UpdatedCaption keeps the age honest.
        if (n === 0 && reuse && cacheKey && !cached) {
          const stale = staleList(cacheKey);
          if (stale && Array.isArray(stale.rows)) {
            setItems(mapRef.current ? stale.rows.map(r => mapRef.current!(r as Raw)) : (stale.rows as unknown as T[]));
            setLoaded(true);
            loadedRef.current = true;
            setUpdatedAt(new Date(stale.receivedAt));
          }
        }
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
          // The service is slow, waking up or unreachable: keep loading and try again. A first load
          // records what the service last said so the region can show its retrying state. A loaded
          // list surfaces a transient failure only from the second failure in a row (the same rule as
          // every other background failure below): until then the rows stay put with no alarming line
          // while the retry continues underneath. The cache holding a snapshot must not turn the
          // first slow refresh into "may be out of date" (owner, 18 Dec 2026).
          if (!loadedRef.current || ++quietFails.current >= 2) { setError(message); setErrorStatus(status); }
          // A 408 already waited out the per-attempt timeout, so the growing delay buys nothing:
          // retry promptly (the attempt itself was the wait). Other transient failures keep the
          // growing delay, capped by the caller's option.
          const delay = status === 408 ? 1_000 : Math.min(retryDelay(n), maxRetryDelayMs);
          timer.current = setTimeout(() => { void attempt(n + 1); }, delay);
          return;
        }
        // A failed background refresh keeps the rows and stays silent the first
        // time; from the second failure in a row the "may be out of date" line shows.
        else if (!quiet || ++quietFails.current >= 2) { setError(message); setErrorStatus(status); }
      }
      if (request === latest.current) { busyRef.current = false; if (!quiet) setLoading(false); }
    };
    await attempt(0);
  }, [path, paged, pick, enabled, fetcher, cacheKey, maxAgeMs, maxRetryDelayMs]);

  // A manual refetch (Try again, pull-to-refresh, after a save) is a deliberate fresh attempt:
  // it supersedes any pending retry and detaches the shared in-flight read, so it never inherits
  // a request started before the backend was ready. Rapid repeated calls coalesce onto that one
  // fresh attempt instead of multiplying requests.
  const manualRefetch = useRef<{ at: number; promise: Promise<void> } | null>(null);
  const refetch = useCallback(() => {
    const now = Date.now();
    const previous = manualRefetch.current;
    if (previous && busyRef.current && now - previous.at < 300) return previous.promise;
    if (cacheKey) forgetInFlight(cacheKey);
    const promise = doFetch(false);
    manualRefetch.current = { at: now, promise };
    return promise;
  }, [doFetch, cacheKey]);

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
  const quietRefetch = useCallback((reason?: AutoRefreshReason) => {
    // A reconnect revalidates even inside the reuse age: the network state changed, so a fresh
    // snapshot must not turn the reconnect tick (and the failure it would surface) into a no-op.
    if (reason !== 'online' && every === undefined && cacheKey && freshList(cacheKey, maxAgeMs)) return;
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
