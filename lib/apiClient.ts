// lib/apiClient.ts — one typed API client on top of authFetch (which attaches the
// Supabase auth token). Replaces the ~9 near-identical per-page `safetyFetch` /
// `apiFetch` / `fetchAPI` wrappers, each of which parsed errors slightly differently.
//
// - Paths starting with "/" are resolved against API_BASE; full URLs pass through.
// - Non-2xx responses throw an ApiError with a human-readable message extracted from
//   the backend's JSON `detail` (string, or FastAPI's validation-array form).
// - 204 / empty bodies resolve to undefined.
import { authFetch, isMutationInFlight } from '@/lib/api';

export { isMutationInFlight };
import { API_BASE } from '@/lib/config';
import { notifyMfaRequired } from '@/lib/mfa';
import { toast } from 'sonner';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// On any 401, offer the way in: a toast with a "Sign in" action that goes to
// /login?next=<current page>. Before this, a signed-out user hitting a gated
// function just saw the failure with no path to the login (which only existed
// as a header dialog, hidden entirely on small screens). Throttled so a page
// firing several requests at once doesn't stack identical toasts.
let lastAuthToast = 0;
function offerSignIn() {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastAuthToast < 5000) return;
  lastAuthToast = now;
  toast.error('You need to sign in to do this', {
    action: {
      label: 'Sign in',
      onClick: () => {
        const here = window.location.pathname + window.location.search;
        // A full load on purpose: this runs from a toast outside the React tree (no router), and signing in should start from a clean page.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = `/login?next=${encodeURIComponent(here)}`;
      },
    },
  });
}

function resolve(path: string): string {
  return path.startsWith('http') ? path : `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

/** Who a call goes out as. Omitted (the default): the Supabase session, attached
 *  by authFetch. A string or provider: that Bearer [REDACTED] attached directly, for
 *  callers with their own session (the Tools workspace token). Null: explicitly
 *  anonymous — no Authorization header at all (Tools sign-in / sign-up). */
export type AuthHeaderProvider = string | (() => string | undefined) | null;

/** The one transport every API call goes through: URL resolution plus the
 *  Authorization header. Main-app callers omit `auth` (Supabase session);
 *  Tools passes its own session token (or null for its anonymous endpoints).
 *  Response handling (errors, blobs, 401 UX) stays with the caller. */
export async function apiFetch(path: string, init: RequestInit = {}, auth?: AuthHeaderProvider): Promise<Response> {
  if (auth === undefined) return authFetch(resolve(path), init);
  const token = typeof auth === 'function' ? auth() : auth;
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(resolve(path), { ...init, headers });
}

/**
 * The field a FastAPI error location points at (['body', 'contact_number']
 * becomes 'Contact number'). Skips the envelope segments and any numeric
 * index; null when the location names nothing, leaving the message bare.
 */
function fieldLabel(loc: unknown[] | undefined): string | null {
  if (!Array.isArray(loc)) return null;
  const seg = [...loc].reverse().find((s): s is string => typeof s === 'string' && s !== 'body' && s !== 'root');
  if (!seg) return null;
  const words = seg.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

async function extractError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    const d = body?.detail ?? body?.message;
    if (Array.isArray(d)) {
      // FastAPI validation error: [{ loc, msg }, ...] — name the field so the
      // banner says which entry failed ("Last name: Field required").
      return d.map((x: { msg?: string; loc?: unknown[] }) => {
        const label = fieldLabel(x.loc);
        const msg = x.msg || JSON.stringify(x);
        return label ? `${label}: ${msg}` : msg;
      }).join('; ');
    }
    if (typeof d === 'string') return d;
    if (d) return JSON.stringify(d);
  } catch {
    /* fall through to text */
  }
  try {
    const text = await res.clone().text();
    if (text) return text;
  } catch { /* ignore */ }
  return `Request failed (HTTP ${res.status})`;
}

function buildInit(method: string, body?: unknown): RequestInit {
  const init: RequestInit = { method };
  if (body !== undefined) {
    if (body instanceof FormData) {
      // Let the browser set the multipart boundary — never force Content-Type here.
      init.body = body;
    } else {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(body);
    }
  }
  return init;
}

/** True when the backend gated this call on 2FA (enrolled user, aal1 token).
 *  The header is the contract; the detail text is a fallback for proxies that
 *  strip custom headers. Either way the caller is signed in but challenged —
 *  NOT signed out — so this must never trigger the sign-in toast. */
function isMfaRequired(res: Response, detail?: string): boolean {
  if (res.headers.get('X-Auth-Reason') === 'mfa_required') return true;
  return detail === 'Two-factor verification required.';
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await apiFetch(path, { ...buildInit(method, body), signal });
  if (!res.ok) {
    const detail = await extractError(res);
    if (res.status === 401 && isMfaRequired(res, detail)) {
      // Re-run the session gate (AuthProvider re-checks needsChallenge and
      // raises the 6-digit prompt) instead of surfacing a raw 401.
      notifyMfaRequired();
      throw new ApiError('Two-factor verification required.', res.status);
    }
    if (res.status === 401) offerSignIn();
    throw new ApiError(detail, res.status);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Like request() but resolves to a Blob (file downloads: CSV/PDF export, etc.). */
async function requestBlob(method: string, path: string, body?: unknown): Promise<Blob> {
  const res = await apiFetch(path, buildInit(method, body));
  if (!res.ok) {
    const detail = await extractError(res);
    if (res.status === 401 && isMfaRequired(res, detail)) {
      notifyMfaRequired();
      throw new ApiError('Two-factor verification required.', res.status);
    }
    if (res.status === 401) offerSignIn();
    throw new ApiError(detail, res.status);
  }
  return res.blob();
}

/** The shared API client. Use `api.get('/api/employees')`, `api.post('/api/x', body)`, etc.
 *  Pass a FormData body to post/put for file uploads; use api.blob() for downloads. */
export const api = {
  get:   <T = unknown>(path: string, options?: { signal?: AbortSignal }) => request<T>('GET', path, undefined, options?.signal),
  post:  <T = unknown>(path: string, body?: unknown, options?: { signal?: AbortSignal }) => request<T>('POST', path, body ?? {}, options?.signal),
  put:   <T = unknown>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T = unknown>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  delete:<T = unknown>(path: string) => request<T>('DELETE', path),
  /** GET (or POST with body) returning a Blob — for CSV/PDF/file downloads. */
  blob:  (path: string, method: 'GET' | 'POST' = 'GET', body?: unknown) => requestBlob(method, path, body),
};
