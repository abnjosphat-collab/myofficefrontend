// lib/supabase.ts — browser Supabase client (auth only; all DB ops go through FastAPI,
// which has its own connection via the backend's supabase_client.py — this file is
// unrelated to that and only powers browser-side auth calls like sign-in/sign-up).
import { createClient } from '@supabase/supabase-js';
import type { ShellPreferences } from './shellPreferences';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// createClient() throws synchronously on an empty/invalid URL, and this module is
// imported (transitively, via AuthContext) from pages across the app — so a missing
// env var here doesn't just break auth, it crashes prerendering for every page and
// fails the whole Vercel build. Fall back to a syntactically valid placeholder so the
// build always succeeds; real auth still requires NEXT_PUBLIC_SUPABASE_URL and
// NEXT_PUBLIC_SUPABASE_ANON_KEY to be set in the Vercel project's env vars.
if (!url || !key) {
  console.warn(
    '[supabase] NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are not set — ' +
    'browser-side auth (sign-in/sign-up) will not work until they are configured.'
  );
}

export const supabase = createClient(url || 'https://placeholder.supabase.co', key || 'placeholder-anon-key', {
  auth: {
    autoRefreshToken:   true,
    persistSession:     true,
    // OFF on purpose. Supabase's invite/recovery emails use the implicit flow
    // (tokens + `type` in the URL hash, not `?code=`), and this option makes the SDK
    // auto-process that hash in the background the instant the page mounts — which
    // fires onAuthStateChange and silently signs the user in before app/auth/callback
    // ever gets to look at `type` and decide whether to route to set-password first.
    // Confirmed live: an invite landed on the homepage, already signed in, having
    // skipped set-password entirely. Same race class as the MFA-gate bug (see the
    // comment on applySession() in auth-context.tsx) — the fix there was "handle it
    // explicitly instead of trusting a background listener to win the race," and it's
    // the same fix here. app/auth/callback/page.tsx now does the hash parsing itself.
    detectSessionInUrl: false,
  },
});

// ─── Role types ───────────────────────────────────────────────────────────────

export type UserRole = 'super_admin' | 'admin' | 'manager' | 'user' | 'viewer';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin:       'Admin',
  manager:     'Manager',
  user:        'User',
  viewer:      'Viewer',
};

// Ordered lowest → highest
export const ROLE_ORDER: UserRole[] = ['viewer', 'user', 'manager', 'admin', 'super_admin'];

export function roleAtLeast(userRole: UserRole, minRole: UserRole): boolean {
  return ROLE_ORDER.indexOf(userRole) >= ROLE_ORDER.indexOf(minRole);
}

export interface UserProfile {
  id:          string;
  email:       string;
  full_name:   string | null;
  avatar_url:  string | null;
  role:        UserRole;
  is_active:   boolean;
  created_at:  string;
  // Optional: older rows predate it. permissions.scope (lib/scope.ts) is the
  // account's section limit — null/absent means not limited.
  permissions?: Record<string, unknown> | null;
  // Optional: account-stored shell customizations (lib/shellPreferences.ts) —
  // favorites, quick actions, sidebar state — so they follow the person
  // across browsers. Absent on rows predating the 2026-12-17 column.
  shell_preferences?: Record<string, unknown> | null;
  // Personnel link (admin users list only, from GET /api/admin/users):
  // the register designation this account resolves to, the signature
  // levels it may sign, and the register row its email is linked to.
  designation?: string | null;
  signable_levels?: number[];
  linked_employee_id?: string | null;
}

// ─── Profile helpers ──────────────────────────────────────────────────────────

/**
 * Fetch or create the user_profiles row for the signed-in user.
 * Called once immediately after OAuth sign-in completes.
 */
export async function upsertProfile(
  user: { id: string; email?: string; user_metadata?: Record<string, unknown> }
): Promise<UserProfile | null> {
  const email      = user.email ?? '';
  const full_name  = String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? '');
  const avatar_url = (user.user_metadata?.avatar_url ?? user.user_metadata?.picture ?? null) as string | null;

  // Check for existing profile first (most common path after first login)
  const { data: existing } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (existing) return existing as UserProfile;

  // First ever sign-in → insert new profile; role defaults to 'user' (see DB migration)
  const { data, error } = await supabase
    .from('user_profiles')
    .insert({ id: user.id, email, full_name, avatar_url })
    .select()
    .single();

  if (error) {
    console.error('[auth] upsertProfile:', error.message);
    return null;
  }
  return data as UserProfile;
}

export async function getProfile(userId: string): Promise<UserProfile | null> {
  const { data } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', userId)
    .single();
  return (data ?? null) as UserProfile | null;
}

/**
 * Persist the signed-in person's shell preferences on their own profile row
 * (RLS allows updating own non-role fields). Resolves false on failure —
 * callers keep the browser copy authoritative locally and retry on the next
 * change, so a failed save never blocks or reverts the customization.
 */
export async function saveShellPreferences(
  userId: string,
  preferences: ShellPreferences,
): Promise<boolean> {
  // .select('id') makes the row count visible: an RLS-filtered update can
  // otherwise succeed with an error-free response that changed nothing
  // (the 2026-12 favourites bug — saves "succeeded" against a revoked
  // UPDATE privilege and favourites never left the browser).
  const { data, error } = await supabase
    .from('user_profiles')
    .update({ shell_preferences: preferences })
    .eq('id', userId)
    .select('id');
  if (error) {
    console.warn('[shell-preferences] save failed:', error.message);
    return false;
  }
  if (!data || data.length === 0) {
    console.warn('[shell-preferences] save changed no row (own-row update blocked?)');
    return false;
  }
  return true;
}

/**
 * The signed-in user's id for non-React storage syncs (input histories,
 * shift presets). React surfaces should read session state from useAuth();
 * this is the sanctioned funnel for module-level code with no hook access.
 * Resolves null when signed out or the session cannot be read.
 */
export async function getSessionUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.id ?? null;
  } catch { return null; }
}

/**
 * Read-modify-write for one slice of the account preferences: fetches the
 * current JSONB fresh (so a slice written from another device/tab is never
 * clobbered by a stale in-memory copy), hands the raw object to `mutate`,
 * and saves the result. Resolves false on any failure — callers keep their
 * local copy authoritative and retry later, like saveShellPreferences.
 */
export async function updateShellPreferences(
  userId: string,
  mutate: (raw: Record<string, unknown>) => Record<string, unknown>,
): Promise<boolean> {
  const profile = await getProfile(userId).catch(() => null);
  const stored = profile?.shell_preferences;
  const raw: Record<string, unknown> = stored && typeof stored === 'object' && !Array.isArray(stored)
    ? (stored as Record<string, unknown>)
    : {};
  return saveShellPreferences(userId, mutate({ ...raw }) as ShellPreferences);
}

/**
 * Removes any persisted Supabase session from this browser. Sign-out calls
 * this after revoking server-side; it also runs when the revoke itself fails
 * (flaky network), so a dead session can never resurrect on the next load.
 */
export function clearStoredSession(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const doomed: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) doomed.push(key);
  }
  for (const key of doomed) window.localStorage.removeItem(key);
}
