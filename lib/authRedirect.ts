// lib/authRedirect.ts — the single post-auth destination guard shared by
// /login, /auth/callback, and /auth/set-password. Every sign-in surface
// takes its landing path from the ?next= query parameter, which anyone can
// craft (an emailed link, a shared URL), so the value is only ever trusted
// after this check: same-app absolute paths pass, everything else
// (full URLs, protocol-relative //host, backslash tricks, whitespace or
// control characters) falls back to the home page.

/**
 * Return `raw` when it is a safe same-app path to land on after sign-in,
 * otherwise '/'. Safe means: starts with a single '/', is not
 * protocol-relative ('//' or '/\\'), and contains no backslash, whitespace,
 * or control characters.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/')) return '/';
  if (raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  if (/[\u0000-\u0020\\]/.test(raw)) return '/';
  return raw;
}
