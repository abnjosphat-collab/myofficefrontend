// app/documents/viewer/rendition.ts — the server's exact print rendering of a file that the page cannot draw
// faithfully itself (Word, Excel, PowerPoint, older Office formats).
//
// The backend renders synchronously: POST /api/documents/{id}/rendition converts the stored file to a PDF on the
// server (LibreOffice headless, cached by content checksum) and answers {state, rendition_url} — ready,
// unsupported, password_required or failed. An old backend has no such endpoint (404/405/501): that is not an
// error — the viewer keeps its manual print-copy behaviour. Conversion is asked for only when the person prints,
// never on mere viewing, so opening a Word file costs no server rendering.
'use client';

import { apiFetch } from '@/lib/apiClient';

export type RenditionState = 'ready' | 'unsupported' | 'password' | 'failed';

const STATES: RenditionState[] = ['ready', 'unsupported', 'password', 'failed'];

/** The backend's words for a state, in this module's vocabulary (`password_required` is its password state). */
const mapState = (raw: unknown): RenditionState | null => {
  if (raw === 'password_required') return 'password';
  return typeof raw === 'string' && (STATES as string[]).includes(raw) ? raw as RenditionState : null;
};

/** The endpoint address for one file's exact print rendering. */
export function renditionUrl(documentId: string): string {
  return `/api/documents/${encodeURIComponent(documentId)}/rendition`;
}

/** Statuses that mean "this backend has no rendition endpoint" (old backend), not a failure. */
export const isRenditionEndpointMissing = (status: number): boolean => status === 404 || status === 405 || status === 501;

export interface RenditionInfo {
  /** False on an old backend without the endpoint: keep the manual-copy behaviour. */
  present: boolean;
  state?: RenditionState;
  /** The exact PDF's address when state is ready (a stored public URL until delivery is signed). */
  url?: string;
  detail?: string;
}

/**
 * Ask the server to render this file's exact print PDF (cached there by content, so repeats are cheap).
 * Tolerant of absence (old backend → not present); anything else that answers 2xx without a known state reads
 * as failed with the server's own words attached. Other failures throw, so the caller can fall back honestly.
 */
export async function requestRendition(documentId: string, signal?: AbortSignal): Promise<RenditionInfo> {
  const res = await apiFetch(renditionUrl(documentId), { method: 'POST', signal });
  if (isRenditionEndpointMissing(res.status)) return { present: false };
  if (!res.ok) throw new Error(`the server said ${res.status}`);
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    return { present: true, state: 'failed', detail: 'The server answered in a shape this page does not read.' };
  }
  const record = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  const state = mapState(record.state);
  if (!state) return { present: true, state: 'failed', detail: 'The server answered in a shape this page does not read.' };
  const url = typeof record.rendition_url === 'string' && record.rendition_url ? record.rendition_url : undefined;
  const detail = typeof record.detail === 'string' ? record.detail : typeof record.message === 'string' ? record.message : undefined;
  return { present: true, state, url, detail };
}

/** The viewer-facing words for each state. */
export const RENDITION_LABEL: Record<RenditionState, string> = {
  ready: 'The exact print rendering is ready.',
  unsupported: 'The server cannot render this file for exact printing.',
  password: 'This file is password protected.',
  failed: 'The server could not render this file for exact printing.',
};
