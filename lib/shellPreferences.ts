// lib/shellPreferences.ts — the signed-in person's app-shell customizations
// (favorites, manual quick actions, dismissed suggestions, collapsed
// sidebar, appearance, default view, motion and notification sound) as
// stored on their account row (user_profiles.shell_preferences).
// The browser's localStorage keys stay as the instant local cache; these
// helpers validate the account copy and decide, once per sign-in, whether
// the account copy applies here or this browser's copy uploads to become
// the account copy. Pure logic only — the shell hook does the I/O.

import { parseAppearance, type Appearance } from '@/components/ui-system/appearance/appearance';
import { VOICES, type SoundVoice } from './notificationSound';
import type { ModuleView, MotionPref } from './prefs';
import { normalizeClockTime } from './shiftTimePresets';

export type { Appearance, ModuleView, MotionPref, SoundVoice };

/** The synced slice of shell customizations. Absent keys mean "not set on
 * the account" (apply nothing for that slice, keep this browser's value). */
export interface ShellPreferences {
  favorites?: string[];
  quickActions?: string[];
  dismissedAuto?: string[];
  dismissedBuiltin?: string[];
  sidebarCollapsed?: boolean;
  /** Theme/font/font-size/guidance record (myoffice_appearance_v1), validated on parse. */
  appearance?: Appearance;
  /** Default module listing view (grid | list). */
  defaultView?: ModuleView;
  /** Reduce-motion choice ('auto' follows the device). */
  motion?: MotionPref;
  /** Notification sound choices (the Settings sound section). */
  sound?: { muted?: boolean; voice?: SoundVoice };
  /** PredictiveInput histories by field key (reasons, locations, …), most-used first. */
  inputHistories?: Record<string, Array<{ value: string; count: number; lastUsed: number }>>;
  /** Learned/saved personal shift time ranges (overtime and timesheets pickers). */
  shiftPresets?: Array<{ start: string; end: string; useCount: number; lastUsedAt: number; label?: string; userAdded: boolean }>;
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
  if (source.appearance && typeof source.appearance === 'object' && !Array.isArray(source.appearance)) {
    const appearance = parseAppearance(JSON.stringify(source.appearance));
    if (appearance) parsed.appearance = appearance;
  }
  if (source.defaultView === 'grid' || source.defaultView === 'list') parsed.defaultView = source.defaultView;
  if (source.motion === 'auto' || source.motion === 'reduce') parsed.motion = source.motion;
  if (source.sound && typeof source.sound === 'object' && !Array.isArray(source.sound)) {
    const s = source.sound as Record<string, unknown>;
    const sound: NonNullable<ShellPreferences['sound']> = {};
    if (typeof s.muted === 'boolean') sound.muted = s.muted;
    if (typeof s.voice === 'string' && s.voice in VOICES) sound.voice = s.voice as SoundVoice;
    if (Object.keys(sound).length > 0) parsed.sound = sound;
  }
  if (source.inputHistories && typeof source.inputHistories === 'object' && !Array.isArray(source.inputHistories)) {
    const histories: NonNullable<ShellPreferences['inputHistories']> = {};
    for (const [key, rawEntries] of Object.entries(source.inputHistories).slice(0, 64)) {
      if (!Array.isArray(rawEntries)) continue;
      const entries = rawEntries.slice(0, 40).flatMap(raw => {
        if (!raw || typeof raw !== 'object') return [];
        const e = raw as Record<string, unknown>;
        const value = typeof e.value === 'string' ? e.value : '';
        const count = typeof e.count === 'number' && Number.isFinite(e.count) ? Math.min(Math.max(e.count, 0), 1_000_000) : NaN;
        const lastUsed = typeof e.lastUsed === 'number' && Number.isFinite(e.lastUsed) ? Math.max(e.lastUsed, 0) : NaN;
        return value && value.length <= 1000 && Number.isFinite(count) && Number.isFinite(lastUsed) ? [{ value, count, lastUsed }] : [];
      });
      if (entries.length > 0) histories[key] = entries;
    }
    if (Object.keys(histories).length > 0) parsed.inputHistories = histories;
  }
  if (Array.isArray(source.shiftPresets)) {
    const entries = source.shiftPresets.slice(0, 128).flatMap(raw => {
      if (!raw || typeof raw !== 'object') return [];
      const e = raw as Record<string, unknown>;
      const start = typeof e.start === 'string' ? normalizeClockTime(e.start) : '';
      const end = typeof e.end === 'string' ? normalizeClockTime(e.end) : '';
      const useCount = typeof e.useCount === 'number' && Number.isFinite(e.useCount) ? Math.min(Math.max(e.useCount, 0), 1_000_000) : NaN;
      const lastUsedAt = typeof e.lastUsedAt === 'number' && Number.isFinite(e.lastUsedAt) ? Math.max(e.lastUsedAt, 0) : NaN;
      if (!start || !end || start === end || !Number.isFinite(useCount) || !Number.isFinite(lastUsedAt)) return [];
      const entry: NonNullable<ShellPreferences['shiftPresets']>[number] = { start, end, useCount, lastUsedAt, userAdded: e.userAdded === true };
      if (typeof e.label === 'string' && e.label.trim()) entry.label = e.label.trim().slice(0, 60);
      return [entry];
    });
    if (entries.length > 0) parsed.shiftPresets = entries;
  }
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
