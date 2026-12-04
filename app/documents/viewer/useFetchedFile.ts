// app/documents/viewer/useFetchedFile.ts — read a stored file into the page so it can be drawn (Word, spreadsheet, text) or printed.
// Reads through the backend's content endpoint with the signed-in user's token (falling back to the stored link on an old
// backend); a plain address still reads as before. The answer is kept per file, so moving to another file shows "loading"
// at once instead of the previous file's content.
'use client';

import { useEffect, useState } from 'react';
import { fetchContent } from './contentUrl';

/** Larger than this and drawing it in the page would freeze the tab: the person is told to download it instead. */
export const MAX_INLINE_BYTES = 40 * 1024 * 1024;

type Shape = 'text' | 'buffer' | 'blob';
type Data<S extends Shape> = S extends 'text' ? string : S extends 'buffer' ? ArrayBuffer : S extends 'blob' ? Blob : never;
type Answer<S extends Shape> = { key: string; data?: Data<S>; error?: string };

/** Where the bytes come from: a file (endpoint first, stored link as fallback) or a plain address as before. */
export type FetchSource = string | { id: string; url: string; version?: string | null };

export interface FetchedFile<S extends Shape> { status: 'loading' | 'ready' | 'error'; data: Data<S> | null; error: string | null }

export function useFetchedFile<S extends Shape>(source: FetchSource, shape: S, enabled = true): FetchedFile<S> {
  const id = typeof source === 'string' ? null : source.id;
  const url = typeof source === 'string' ? source : source.url;
  const version: string | null = typeof source === 'string' ? null : (source.version ?? null);
  const key = id ?? url;
  const [answer, setAnswer] = useState<Answer<S> | null>(null);

  useEffect(() => {
    if (!enabled || (!url && !id)) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = id ? await fetchContent({ id, url, version }, { signal: controller.signal }) : await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`The file could not be loaded (the server said ${res.status}).`);
        const length = Number(res.headers.get('content-length') ?? 0);
        if (length > MAX_INLINE_BYTES) throw new Error('This file is too large to open in the page. Download it instead.');
        const data = (shape === 'text' ? await res.text() : shape === 'buffer' ? await res.arrayBuffer() : await res.blob()) as Data<S>;
        setAnswer({ key, data });
      } catch (e) {
        if (controller.signal.aborted) return;
        setAnswer({ key, error: e instanceof TypeError ? 'The file could not be reached. Check the connection and try again.' : e instanceof Error ? e.message : 'The file could not be loaded.' });
      }
    })();
    return () => controller.abort();
  }, [key, id, url, version, shape, enabled]);

  const mine = answer && answer.key === key ? answer : null;
  if (!mine) return { status: 'loading', data: null, error: null };
  if (mine.error) return { status: 'error', data: null, error: mine.error };
  return { status: 'ready', data: mine.data ?? null, error: null };
}
