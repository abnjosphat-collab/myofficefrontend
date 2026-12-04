// app/documents/viewer/rendition.ts — the server's exact print rendering of a file that
// the page cannot draw faithfully itself (Word, Excel, older Office formats).
//
// A backend that offers it answers GET /api/documents/{id}/rendition with a state:
// queued, preparing, ready, unsupported, password or failed. An old backend has no
// such endpoint (404/405/501): that is not an error — the viewer keeps its current
// manual-copy behavior and shows nothing extra.
'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/apiClient';

export type RenditionState = 'queued' | 'preparing' | 'ready' | 'unsupported' | 'password' | 'failed';

const STATES: RenditionState[] = ['queued', 'preparing', 'ready', 'unsupported', 'password', 'failed'];

const isState = (v: unknown): v is RenditionState => typeof v === 'string' && (STATES as string[]).includes(v);

/** The endpoint address for one file's print rendering. */
export function renditionUrl(documentId: string): string {
  return `/api/documents/${encodeURIComponent(documentId)}/rendition`;
}

/** Statuses that mean "this backend has no rendition endpoint" (old backend), not a failure. */
export const isRenditionEndpointMissing = (status: number): boolean => status === 404 || status === 405 || status === 501;

export interface RenditionInfo {
  /** False on an old backend without the endpoint: keep the manual-copy behavior. */
  present: boolean;
  state?: RenditionState;
  detail?: string;
}

/**
 * Read one file's rendition state. Tolerant of absence (old backend → not present)
 * and of the shape (`status` or `state` at the top); anything else that answers 2xx
 * without a known state reads as failed with the server's own words attached. Other
 * failures throw, so the caller can decide what they mean.
 */
export async function fetchRendition(documentId: string, signal?: AbortSignal): Promise<RenditionInfo> {
  const res = await apiFetch(renditionUrl(documentId), { signal });
  if (isRenditionEndpointMissing(res.status)) return { present: false };
  if (!res.ok) throw new Error(`the server said ${res.status}`);
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    return { present: true, state: 'failed', detail: 'The server answered in a shape this page does not read.' };
  }
  const record = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const raw = record.status ?? record.state;
  if (isState(raw)) {
    const detail = typeof record.detail === 'string' ? record.detail : typeof record.message === 'string' ? record.message : undefined;
    return { present: true, state: raw, detail };
  }
  return { present: true, state: 'failed', detail: typeof raw === 'string' ? `The server answered “${raw}”.` : 'The server answered in a shape this page does not read.' };
}

/** Terminal states: polling stops here. */
export const isTerminalRendition = (state: RenditionState): boolean => state !== 'queued' && state !== 'preparing';

/** The viewer-facing words for each state. */
export const RENDITION_LABEL: Record<RenditionState, string> = {
  queued: 'Waiting for the exact print rendering…',
  preparing: 'Preparing the exact print rendering…',
  ready: 'The exact print rendering is ready.',
  unsupported: 'The server cannot render this file for exact printing.',
  password: 'This file is password protected.',
  failed: 'The server could not render this file for exact printing.',
};

const POLL_MS = 2500;
const MAX_POLLS = 20;

export interface RenditionReading {
  /** Null while loading, and on an old backend or an unreadable answer: show nothing extra. */
  info: RenditionInfo | null;
  loading: boolean;
}

/**
 * One file's rendition state, polled while it is queued or preparing. Null means
 * "nothing to show": the old backend, or an answer that could not be read — the
 * viewer's print path then behaves exactly as it always did.
 */
export function useRendition(documentId: string | null, enabled = true, pollMs = POLL_MS): RenditionReading {
  const [info, setInfo] = useState<RenditionInfo | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!enabled || !documentId) { setInfo(null); setLoading(false); return; }
    const controller = new AbortController();
    let polls = 0;
    setLoading(true);
    setInfo(null);
    (async () => {
      for (;;) {
        let reading: RenditionInfo;
        try {
          reading = await fetchRendition(documentId, controller.signal);
        } catch {
          if (!controller.signal.aborted) { setInfo(null); setLoading(false); }
          return;
        }
        if (controller.signal.aborted) return;
        if (!reading.present || !reading.state || isTerminalRendition(reading.state)) {
          setInfo(reading.present ? reading : null);
          setLoading(false);
          return;
        }
        setInfo(reading);
        setLoading(false);
        polls += 1;
        if (polls >= MAX_POLLS) return;
        await new Promise(resolve => setTimeout(resolve, pollMs));
        if (controller.signal.aborted) return;
      }
    })();
    return () => { controller.abort(); };
  }, [enabled, documentId, pollMs]);

  return { info, loading };
}
