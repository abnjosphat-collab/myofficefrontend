// app/documents/viewer/contentUrl.ts — the backend's per-file content endpoint (GET /api/documents/{id}/content).
// The single address every viewer read goes through: it needs the signed-in user's auth token (attached by apiFetch),
// resolves the file server-side from the version row (never trust a client-supplied path) and answers with a redirect to a
// short-lived signed address. `version` asks for one saved version (default: the current file); `disposition` asks for a
// download instead of an inline view. An old backend has no such endpoint and answers 404/405/501: callers then fall back
// to the stored link, which keeps working through the transition period.
'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/apiClient';

export type ContentDisposition = 'inline' | 'attachment';

export interface ContentTarget {
  id: string;
  /** The stored link, read only when the backend has no content endpoint yet. */
  url: string;
  /** One saved version; omitted means the current file. */
  version?: string | null;
  disposition?: ContentDisposition;
}

/** The endpoint address for a file, on the same API the library reads go through. */
export function contentUrl(documentId: string, options: { version?: string | null; disposition?: ContentDisposition } = {}): string {
  const params = new URLSearchParams();
  if (options.version) params.set('version', options.version);
  if (options.disposition) params.set('disposition', options.disposition);
  const query = params.toString();
  return `/api/documents/${encodeURIComponent(documentId)}/content${query ? `?${query}` : ''}`;
}

/** Statuses that mean "this backend has no content endpoint" (old backend), rather than a real failure. */
export const isContentEndpointMissing = (status: number): boolean => status === 404 || status === 405 || status === 501;

/**
 * Read a file with the signed-in user's token, falling back to its stored link on an old backend. A 404 for an
 * explicitly asked version is a real error (unknown version), not a missing endpoint, so it never falls back.
 */
export async function fetchContent(target: ContentTarget, init: RequestInit = {}): Promise<Response> {
  if (!target.id) return fetch(target.url, init);
  const address = contentUrl(target.id, target);
  let res: Response;
  try {
    res = await apiFetch(address, init);
  } catch (e) {
    if (target.url) return fetch(target.url, init);
    throw e;
  }
  if (!target.version && target.url && (isContentEndpointMissing(res.status) || isJsonPlaceholder(res, address))) {
    return fetch(target.url, init);
  }
  return res;
}

/**
 * A 200 JSON answer that never left the endpoint address is not the file: an old backend, a mock,
 * or a proxy answering for the path. Real files arrive through a redirect (the response address
 * moves to the signed address) or carry the file's own content type.
 */
function isJsonPlaceholder(res: Response, address: string): boolean {
  if (!res.ok) return false;
  const kind = res.headers.get('content-type') ?? '';
  return kind.includes('application/json') && res.url.endsWith(address);
}

/**
 * An address for <img>, <iframe>, <audio> and <video> srcs, which cannot carry an auth header themselves: the bytes are
 * read with the user's token (falling back to the stored link) and shown from memory. Null while loading; the stored
 * link when the read failed, so the element's own error handling still applies.
 */
export function useContentSrc(target: ContentTarget | null, enabled = true): string | null {
  const id = target?.id ?? '';
  const url = target?.url ?? '';
  const version: string | null = target?.version ?? null;
  const disposition: ContentDisposition | undefined = target?.disposition;
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !id) { setSrc(null); return; }
    const controller = new AbortController();
    let objectUrl: string | null = null;
    (async () => {
      try {
        const res = await fetchContent({ id, url, version, disposition }, { signal: controller.signal });
        if (!res.ok) throw new Error(`the server said ${res.status}`);
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      } catch {
        if (!controller.signal.aborted) setSrc(url || null);
      }
    })();
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); objectUrl = null; };
  }, [enabled, id, url, version, disposition]);

  return src;
}
