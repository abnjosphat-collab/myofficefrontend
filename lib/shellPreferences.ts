// lib/shellPreferences.ts — the signed-in person's app-shell customizations
// (favorites, manual quick actions, dismissed suggestions, collapsed
// sidebar) as stored on their account row (user_profiles.shell_preferences).
// The browser's localStorage keys stay as the instant local cache; these
// helpers validate the account copy and decide, once per sign-in, whether
// the account copy applies here or this browser's copy uploads to become
// the account copy. Pure logic only — the shell hook does the I/O.

/** The synced slice of shell customizations. Absent keys mean "not set on
 * the account" (apply nothing for that slice, keep this browser's value). */
export interface ShellPreferences {
  favorites?: string[];
  quickActions?: string[];
  dismissedAuto?: string[];
  dismissedBuiltin?: string[];
  sidebarCollapsed?: boolean;
}

function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string') seen.add(item);
  }
  return Array.from(seen);
}

/**
 * Validate an untrusted account blob (it is JSONB written by older/other
 * clients) into a ShellPreferences, or null when it carries no recognizable
 * preference. Unknown keys and wrong-typed values are dropped, never kept.
 */
export function parseShellPreferences(raw: unknown): ShellPreferences | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const source = raw as Record<string, unknown>;
  const parsed: ShellPreferences = {};
  const favorites = stringList(source.favorites);
  if (favorites) parsed.favorites = favorites;
  const quickActions = stringList(source.quickActions);
  if (quickActions) parsed.quickActions = quickActions;
  const dismissedAuto = stringList(source.dismissedAuto);
  if (dismissedAuto) parsed.dismissedAuto = dismissedAuto;
  const dismissedBuiltin = stringList(source.dismissedBuiltin);
  if (dismissedBuiltin) parsed.dismissedBuiltin = dismissedBuiltin;
  if (typeof source.sidebarCollapsed === 'boolean') parsed.sidebarCollapsed = source.sidebarCollapsed;
  return Object.keys(parsed).length > 0 ? parsed : null;
}

/** What the shell should do once, when the account profile first loads. */
export type InitialSyncPlan =
  | { kind: 'apply'; preferences: ShellPreferences }
  | { kind: 'upload'; preferences: ShellPreferences };

/**
 * Decide the first sync for a sign-in:
 * - the person already changed a preference in this browser before the
 *   profile loaded (`dirty`) — this browser's current set wins and uploads;
 * - the account already holds preferences — they apply here (the account
 *   follows the person across browsers);
 * - the account holds none yet — this browser's set uploads, so existing
 *   favorites migrate to the account on the first sign-in after rollout.
 */
export function planInitialSync(
  serverRaw: unknown,
  local: ShellPreferences,
  dirty: boolean,
): InitialSyncPlan {
  if (dirty) return { kind: 'upload', preferences: local };
  const server = parseShellPreferences(serverRaw);
  if (server) return { kind: 'apply', preferences: server };
  return { kind: 'upload', preferences: local };
}
