// lib/api.ts — authenticated fetch helper.
//
// The backend now requires a signed-in user's Bearer [REDACTED] on every write
// endpoint (POST/PUT/PATCH/DELETE) — previously only app/leaves/page.tsx
// attached one, and only for the approve/reject action. Every other write
// call across the app sent no token at all, which now fails with a 401.
//
// authFetch() is a drop-in replacement for fetch() that automatically
// attaches the current Supabase session's access token (the same call
// leaves.tsx already used — `supabase.auth.getSession()` — just generalized
// and reusable instead of copy-pasted per page). GET/read calls don't need
// this; only use it for writes.
import { supabase } from './supabase';
import { invalidateApiLists, invalidateApiPath } from './apiListCache';

// Writes in flight through this helper (the one transport for main-app reads
// and writes). `useAutoRefresh` skips a background tick while one is pending,
// so a refresh can never land between an optimistic change and its write.
let mutationsInFlight = 0;

/** True while any POST/PUT/PATCH/DELETE through `authFetch` has not settled. */
export function isMutationInFlight(): boolean {
  return mutationsInFlight > 0;
}

/** Append ?department= to an API path when a department register (Mining) is
 * showing, so the server scopes the call to that register. */
export function withDepartment(path: string, department?: string | null): string {
  if (!department) return path;
  return `${path}${path.includes('?') ? '&' : '?'}department=${encodeURIComponent(department)}`;
}

const API_CHANGE_CHANNEL = 'myoffice-api-change';

/** Clear browser snapshots after a confirmed business-data write. */
export function publishApiChange(): void {
  invalidateApiLists();
  if (typeof window === 'undefined' || typeof window.BroadcastChannel !== 'function') return;
  // Tab messaging is optional. A browser restriction must never turn a
  // confirmed server write into an apparent failure.
  try {
    const channel = new window.BroadcastChannel(API_CHANGE_CHANNEL);
    try { channel.postMessage('changed'); } finally { channel.close(); }
  } catch { /* this tab has already invalidated its cache */ }
}

/** Share invalidation across browser tabs without sharing cached records. */
export function listenForApiChanges(): () => void {
  if (typeof window.BroadcastChannel !== 'function') return () => {};
  try {
    const channel = new window.BroadcastChannel(API_CHANGE_CHANNEL);
    channel.onmessage = event => {
      if (event.data === 'changed') invalidateApiLists();
    };
    return () => channel.close();
  } catch {
    return () => {};
  }
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();

  const headers = new Headers(init.headers);
  if (session?.access_token) {
    headers.set('Authorization', `Bearer ${session.access_token}`);
  }

  const method = init.method === undefined ? 'GET' : init.method.toUpperCase();
  // Page-view telemetry and read-only analysis use POST but cannot change a register.
  // In particular, the event recorded on navigation must not evict the lists being reused.
  const path = new URL(input, 'http://localhost').pathname;
  const mutating = method !== 'GET' && method !== 'HEAD'
    && !(method === 'POST' && (path === '/api/usage/events' || path === '/api/overtime/analyze'));
  if (mutating) mutationsInFlight += 1;
  try {
    const response = await fetch(input, { ...init, headers });
    if (mutating && response.ok) publishApiChange();
    else if (response.status === 401) invalidateApiLists();
    else if (response.status === 403) invalidateApiPath(path);
    return response;
  } finally {
    if (mutating) mutationsInFlight -= 1;
  }
}
