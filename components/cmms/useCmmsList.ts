// components/cmms/useCmmsList.ts -- one paged list load for the CMMS registers.
// Server-side paging means the page/filter/search state lives in the request,
// not in a fetched-all array: this hook owns honest loading/error state (a
// failure is never an empty list), keeps the rows on screen through refreshes
// and failed refreshes, retries failures that waiting can fix, and debounces
// search typing so each keystroke is not a request.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/apiClient';
import type { Paged } from '@/lib/cmms';
import { retryTransient } from '@/lib/transientRetry';

export interface CmmsListState<T> {
  items: T[];
  total: number;
  loading: boolean;
  loaded: boolean;
  error: string | null;
  errorStatus: number | null;
  updatedAt: Date | null;
  refetch: () => Promise<void>;
}

const SEARCH_DEBOUNCE_MS = 250;

export function useCmmsList<T>(
  fetcher: (signal: AbortSignal) => Promise<Paged<T>>,
  depsKey: string,
): CmmsListState<T> {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [nonce, setNonce] = useState(0);

  const fetcherRef = useRef(fetcher);
  useEffect(() => { fetcherRef.current = fetcher; });

  const refetch = useCallback(() => {
    setNonce(n => n + 1);
    return Promise.resolve();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const page = await retryTransient(() => fetcherRef.current(controller.signal), {
            cancelled: () => cancelled || controller.signal.aborted,
          });
          if (cancelled) return;
          setItems(page.items);
          setTotal(page.total);
          setLoaded(true);
          setError(null);
          setErrorStatus(null);
          setUpdatedAt(new Date());
        } catch (e) {
          if (cancelled || controller.signal.aborted) return;
          setError(e instanceof Error ? e.message : 'The CMMS register could not be loaded.');
          setErrorStatus(e instanceof ApiError ? e.status : null);
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [depsKey, nonce]);

  return { items, total, loading, loaded, error, errorStatus, updatedAt, refetch };
}
