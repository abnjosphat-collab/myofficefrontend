// components/app-shell/useAppShellState.ts — shell-wide state (sidebar, favorites,
// quick actions, usage tracking) shared by every page via AppShell. Extracted from
// app/page.tsx's HomePage component so it isn't re-created per page.
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { planInitialSync, type ShellPreferences } from '@/lib/shellPreferences';
import { saveShellPreferences } from '@/lib/supabase';
import { getAppearanceSnapshot, setAppearance, subscribeAppearance } from '@/components/ui-system/appearance/appearanceStore';
import { getDefaultView, getMotionPref, onPrefsChange, setDefaultView, setMotionPref } from '@/lib/prefs';
import { getMuted, getVoice, setMuted, setVoice, SOUND_EVENT } from '@/lib/notificationSound';
import { getEvents, recentModuleHrefs, USAGE_EVENT } from '@/lib/usage';
import {
  CATEGORIES, ALL_MODULES_BY_HREF,
  USAGE_KEY, AUTO_QA_DISMISSED_KEY, BUILTIN_QA_DISMISSED_KEY, MANUAL_QA_KEY, FAVORITES_KEY, SIDEBAR_COLLAPSED_KEY,
  QUICK_ACTIONS,
  FREQUENT_THRESHOLD, FREQUENT_LIMIT,
  readJSON, writeJSON,
  type Module, type QuickAction, type Category,
} from './modules';

/** The favorites merge applied to any incoming set (localStorage load or the
 * account copy): drop suspended/removed pins ('/portable-tools', and Tools —
 * the owner removed its sidebar links; Maintenance and Equipment pins drop the
 * same way at the CMMS cutover — their routes stay reachable, everyday pins go).
 * Nothing is auto-seeded. */
export function mergeFavoriteHrefs(saved: string[]): string[] {
  return saved.filter(href => href !== '/portable-tools' && href !== '/tools' && href !== '/maintenance' && href !== '/equipment');
}

export function useAppShellState() {
  const { profile, isAtLeast, modules } = useAuth();
  // Role-gated categories (Finance & Accounting, manager+) and module-limited accounts (Mining: Employees + PPE only) filtered out here
  // so every derived list below (favorites, quick actions, the grid itself) can't
  // surface it to someone who shouldn't see it — computed once instead of patching
  // each of the 4 consumers independently.
  const visibleCategories: Category[] = useMemo(() => {
    // Implied access, never a manual grant: an account that can see Personnel also sees the
    // experimental prototypes that study the same register/timesheets. (The Employee dashboard
    // and the Employees+Status preview were removed 19 Dec 2026 — each module holds its own records.)
    const allowed = modules ? new Set(modules.flatMap(href => (href === '/employees' ? [href, '/experimental/employees', '/experimental/nec-timesheets'] : [href]))) : null;
    return CATEGORIES.filter(c => !c.minRole || isAtLeast(c.minRole)).map(c => (allowed ? { ...c, modules: c.modules.filter(m => allowed.has(m.href) && !m.hidden) } : { ...c, modules: c.modules.filter(m => !m.hidden) })).filter(c => c.modules.length > 0);
  }, [isAtLeast, modules]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsedState] = useState(false);
  // A route's temporary collapse (Documents, which brings its own folder tree): never persisted, cleared when the
  // route unmounts, and always overruled by the person's own toggle. The sidebar reads collapsed || forced.
  const [sidebarForceCollapsed, setSidebarForceCollapsed] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [customizeOpen, setCustomizeOpen] = useState(false);

  // Account sync for the deliberate customizations (favorites, quick actions,
  // sidebar collapsed, appearance, default view, motion, sound): the
  // localStorage writes below stay the instant cache,
  // and the same values mirror onto the person's profile row so they follow
  // the account across browsers. prefsRef tracks the last written value per
  // slice; saves are debounced and fire-and-forget — a failed save simply
  // retries on the next change and never blocks the customization.
  const prefsRef = useRef<ShellPreferences>({});
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncedForRef = useRef<string | null>(null);
  const prefsDirtyRef = useRef(false);
  /** True while the account copy is being applied locally, so the device-pref
   * subscriptions below fold values without queueing an upload straight back. */
  const applyingRef = useRef(false);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const queuePrefsSync = () => {
    prefsDirtyRef.current = true;
    const accountId = profileRef.current?.id;
    if (!accountId) return;
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      void saveShellPreferences(accountId, { ...prefsRef.current });
    }, 600);
  };
  useEffect(() => () => { if (syncTimerRef.current) clearTimeout(syncTimerRef.current); }, []);

  // Persisted preference (a Settings-panel option) rather than pure UI state — a
  // user who collapses the sidebar expects it to stay collapsed next session.
  const setSidebarCollapsed = (value: boolean | ((prev: boolean) => boolean)) =>
    setSidebarCollapsedState(prev => {
      const next = typeof value === 'function' ? value(prev) : value;
      writeJSON(SIDEBAR_COLLAPSED_KEY, next);
      prefsRef.current.sidebarCollapsed = next;
      queuePrefsSync();
      return next;
    });

  // localStorage-backed — start with a server-safe default, populate post-mount (see
  // app/page.tsx's original comment: avoids a client/server hydration mismatch).
  const [favoriteHrefs, setFavoriteHrefs] = useState<Set<string>>(
    () => new Set(visibleCategories.flatMap(c => c.modules.filter(m => m.featured).map(m => m.href)))
  );
  const [quickActionHrefs, setQuickActionHrefs] = useState<Set<string>>(new Set());
  const [dismissedAutoHrefs, setDismissedAutoHrefs] = useState<Set<string>>(new Set());
  const [dismissedBuiltinIds, setDismissedBuiltinIds] = useState<Set<string>>(new Set());
  const [quickActionsManageOpen, setQuickActionsManageOpen] = useState(false);
  const [usageCounts, setUsageCounts] = useState<Record<string, number>>({});
  const [recentHrefs, setRecentHrefs] = useState<string[]>([]);

  useEffect(() => {
    const defaultFavorites = visibleCategories.flatMap(c => c.modules.filter(m => m.featured).map(m => m.href));
    const saved = readJSON<string[]>(FAVORITES_KEY, defaultFavorites);
    // Drop suspended/removed pins so they never resurface in the sidebar.
    const merged = mergeFavoriteHrefs(saved);
    if (merged.length !== saved.length) writeJSON(FAVORITES_KEY, merged);
    setFavoriteHrefs(new Set(merged));
    const manualQa = readJSON<string[]>(MANUAL_QA_KEY, []);
    const dismissedAuto = readJSON<string[]>(AUTO_QA_DISMISSED_KEY, []);
    const dismissedBuiltin = readJSON<string[]>(BUILTIN_QA_DISMISSED_KEY, []);
    const sidebarCollapsed = readJSON<boolean>(SIDEBAR_COLLAPSED_KEY, false);
    setQuickActionHrefs(new Set(manualQa));
    setDismissedAutoHrefs(new Set(dismissedAuto));
    setDismissedBuiltinIds(new Set(dismissedBuiltin));
    setUsageCounts(readJSON<Record<string, number>>(USAGE_KEY, {}));
    setRecentHrefs(recentModuleHrefs(getEvents()));
    setSidebarCollapsedState(sidebarCollapsed);
    // Seed the account-sync snapshot with exactly what this browser loaded.
    prefsRef.current = {
      favorites: merged,
      quickActions: manualQa,
      dismissedAuto,
      dismissedBuiltin,
      sidebarCollapsed,
      appearance: getAppearanceSnapshot(),
      defaultView: getDefaultView(),
      motion: getMotionPref(),
      sound: { muted: getMuted(), voice: getVoice() },
    };
    // Deliberately mount-only (see comment above) — visibleCategories is read for its
    // value at that moment, not tracked reactively, same tradeoff as everything else here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Device-pref changes made anywhere in the app (Settings appearance/layout/sound,
  // other tabs) fold into the account snapshot and queue an upload, so the choices
  // follow the person across browsers. While the account copy is being applied
  // (applyingRef) the fold is suppressed — those writes are the sync itself.
  useEffect(() => {
    const fold = () => {
      if (applyingRef.current) return;
      prefsRef.current.appearance = getAppearanceSnapshot();
      prefsRef.current.defaultView = getDefaultView();
      prefsRef.current.motion = getMotionPref();
      prefsRef.current.sound = { muted: getMuted(), voice: getVoice() };
      queuePrefsSync();
    };
    const offPrefs = onPrefsChange(fold);
    const offAppearance = subscribeAppearance(fold);
    window.addEventListener(SOUND_EVENT, fold);
    return () => { offPrefs(); offAppearance(); window.removeEventListener(SOUND_EVENT, fold); };
    // Mount-only: queuePrefsSync reads the account through profileRef.
  }, []);

  // Once per account per session: apply the account's stored customizations
  // here, or upload this browser's set when the account has none yet (see
  // planInitialSync — existing favorites migrate on first sign-in). Needs the
  // loaded profile, which carries the account copy; without one the shell
  // simply runs on localStorage. Applies write the cache but never queue a
  // save back, and a preference changed before the profile loaded (dirty)
  // wins over the account copy instead of being overwritten by it.
  useEffect(() => {
    const accountId = profile?.id;
    if (!accountId || syncedForRef.current === accountId) return;
    syncedForRef.current = accountId;
    const plan = planInitialSync(profile?.shell_preferences, prefsRef.current, prefsDirtyRef.current);
    if (plan.kind === 'upload') {
      void saveShellPreferences(accountId, plan.preferences);
      return;
    }
    const prefs = plan.preferences;
    if (prefs.favorites) {
      const merged = mergeFavoriteHrefs(prefs.favorites);
      if (merged.length !== prefs.favorites.length) writeJSON(FAVORITES_KEY, merged);
      setFavoriteHrefs(new Set(merged));
      prefsRef.current.favorites = merged;
    }
    if (prefs.quickActions) {
      setQuickActionHrefs(new Set(prefs.quickActions));
      writeJSON(MANUAL_QA_KEY, prefs.quickActions);
      prefsRef.current.quickActions = prefs.quickActions;
    }
    if (prefs.dismissedAuto) {
      setDismissedAutoHrefs(new Set(prefs.dismissedAuto));
      writeJSON(AUTO_QA_DISMISSED_KEY, prefs.dismissedAuto);
      prefsRef.current.dismissedAuto = prefs.dismissedAuto;
    }
    if (prefs.dismissedBuiltin) {
      setDismissedBuiltinIds(new Set(prefs.dismissedBuiltin));
      writeJSON(BUILTIN_QA_DISMISSED_KEY, prefs.dismissedBuiltin);
      prefsRef.current.dismissedBuiltin = prefs.dismissedBuiltin;
    }
    if (prefs.sidebarCollapsed !== undefined) {
      setSidebarCollapsedState(prefs.sidebarCollapsed);
      writeJSON(SIDEBAR_COLLAPSED_KEY, prefs.sidebarCollapsed);
      prefsRef.current.sidebarCollapsed = prefs.sidebarCollapsed;
    }
    // Device slices: absent keys keep this browser's value (see ShellPreferences);
    // present keys apply through the same setters Settings uses, with the fold
    // subscriptions suppressed so applying does not queue an upload straight back.
    applyingRef.current = true;
    try {
      if (prefs.appearance) { setAppearance(prefs.appearance); prefsRef.current.appearance = prefs.appearance; }
      if (prefs.defaultView) { setDefaultView(prefs.defaultView); prefsRef.current.defaultView = prefs.defaultView; }
      if (prefs.motion) { setMotionPref(prefs.motion); prefsRef.current.motion = prefs.motion; }
      if (prefs.sound) {
        if (prefs.sound.muted !== undefined) setMuted(prefs.sound.muted);
        if (prefs.sound.voice) setVoice(prefs.sound.voice);
        prefsRef.current.sound = prefs.sound;
      }
    } finally { applyingRef.current = false; }
    prefsDirtyRef.current = false;
  }, [profile, visibleCategories]);

  useEffect(() => {
    // USAGE_EVENT fires synchronously on every tracked open in this tab, so Recent
    // (and the frequent counts beside it) stay live during same-tab navigation;
    // focus/visibility cover cross-tab writes, which dispatch no event here.
    const refresh = () => {
      setUsageCounts(readJSON<Record<string, number>>(USAGE_KEY, {}));
      setRecentHrefs(recentModuleHrefs(getEvents()));
    };
    window.addEventListener(USAGE_EVENT, refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener(USAGE_EVENT, refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  // Persisted directly inside the action — a mount-effect keyed on this state would
  // race the load effect above and clobber whatever was just restored.
  const toggleFavorite = (href: string) => setFavoriteHrefs(prev => {
    const next = new Set(prev);
    if (next.has(href)) next.delete(href); else next.add(href);
    writeJSON(FAVORITES_KEY, Array.from(next));
    prefsRef.current.favorites = Array.from(next);
    queuePrefsSync();
    return next;
  });
  /** Bulk-add — powers the homepage's "select multiple modules, favorite them in
   * one go" flow, so pinning several modules is a single localStorage write
   * instead of N separate toggles. */
  const addFavorites = (hrefs: string[]) => setFavoriteHrefs(prev => {
    const next = new Set(prev);
    hrefs.forEach(h => next.add(h));
    writeJSON(FAVORITES_KEY, Array.from(next));
    prefsRef.current.favorites = Array.from(next);
    queuePrefsSync();
    return next;
  });
  const toggleQuickAction = (href: string) => setQuickActionHrefs(prev => {
    const next = new Set(prev);
    if (next.has(href)) next.delete(href); else next.add(href);
    writeJSON(MANUAL_QA_KEY, Array.from(next));
    prefsRef.current.quickActions = Array.from(next);
    queuePrefsSync();
    return next;
  });
  const dismissAutoAction = (href: string) => setDismissedAutoHrefs(prev => {
    const next = new Set(prev).add(href);
    writeJSON(AUTO_QA_DISMISSED_KEY, Array.from(next));
    prefsRef.current.dismissedAuto = Array.from(next);
    queuePrefsSync();
    return next;
  });
  const restoreAutoAction = (href: string) => setDismissedAutoHrefs(prev => {
    const next = new Set(prev);
    next.delete(href);
    writeJSON(AUTO_QA_DISMISSED_KEY, Array.from(next));
    prefsRef.current.dismissedAuto = Array.from(next);
    queuePrefsSync();
    return next;
  });
  const setBuiltinQuickActionVisible = (id: string, visible: boolean) => setDismissedBuiltinIds(prev => {
    const next = new Set(prev);
    if (visible) next.delete(id); else next.add(id);
    writeJSON(BUILTIN_QA_DISMISSED_KEY, Array.from(next));
    prefsRef.current.dismissedBuiltin = Array.from(next);
    queuePrefsSync();
    return next;
  });
  /** Remove any quick-action card from the homepage row (built-in, pin, or auto suggestion). */
  const removeQuickAction = (action: QuickAction) => {
    if (action.auto) {
      dismissAutoAction(action.href);
      return;
    }
    if (action.builtin || QUICK_ACTIONS.some(b => b.id === action.id)) {
      setBuiltinQuickActionVisible(action.id, false);
      return;
    }
    if (quickActionHrefs.has(action.href)) {
      toggleQuickAction(action.href);
    }
  };

  /** Settings-panel action: wipes favorites/quick-actions/usage back to the
   * app's defaults — in this browser's cache and on the account (the synced
   * slices reset through queuePrefsSync; usage history stays browser-local). */
  const resetCustomizations = () => {
    const defaultFavorites = visibleCategories.flatMap(c => c.modules.filter(m => m.featured).map(m => m.href));
    writeJSON(FAVORITES_KEY, defaultFavorites);
    writeJSON(MANUAL_QA_KEY, []);
    writeJSON(AUTO_QA_DISMISSED_KEY, []);
    writeJSON(BUILTIN_QA_DISMISSED_KEY, []);
    writeJSON(USAGE_KEY, {});
    setFavoriteHrefs(new Set(defaultFavorites));
    setQuickActionHrefs(new Set());
    setDismissedAutoHrefs(new Set());
    setDismissedBuiltinIds(new Set());
    setUsageCounts({});
    prefsRef.current = {
      ...prefsRef.current,
      favorites: defaultFavorites,
      quickActions: [],
      dismissedAuto: [],
      dismissedBuiltin: [],
    };
    queuePrefsSync();
  };

  // Resolved against the visible catalogue so a role-gated module can never leak
  // into Recent, and unknown hrefs (renamed routes, stale history) drop out.
  const recentModules = useMemo(() => {
    const byHref = new Map(visibleCategories.flatMap(c => c.modules.map(m => [m.href, m] as const)));
    return recentHrefs.map(href => byHref.get(href)).filter((m): m is Module => !!m);
  }, [recentHrefs, visibleCategories]);

  const favoriteModules = useMemo(() => {
    const result: { module: Module }[] = [];
    for (const cat of visibleCategories) {
      for (const mod of cat.modules) {
        if (favoriteHrefs.has(mod.href)) result.push({ module: mod });
      }
    }
    return result;
  }, [favoriteHrefs, visibleCategories]);

  const customQuickActions = useMemo(() => {
    const result: QuickAction[] = [];
    for (const cat of visibleCategories) {
      for (const mod of cat.modules) {
        if (quickActionHrefs.has(mod.href)) {
          result.push({ id: mod.href, icon: mod.icon, label: mod.title, href: mod.href, removable: true });
        }
      }
    }
    return result;
  }, [quickActionHrefs, visibleCategories]);

  // Builtin hrefs are deliberately NOT excluded here. A module the user actually
  // leans on (Maintenance, say) used to be permanently ineligible just because a
  // static builtin already pointed at it, so the heaviest-used module in the app
  // could never earn a "Frequently used" card. Consumers dedupe by href instead and
  // let the earned card replace the builtin — see visibleActions in app/page.tsx.
  const frequentQuickActions = useMemo(() => {
    return Object.entries(usageCounts)
      .filter(([href, count]) =>
        count >= FREQUENT_THRESHOLD &&
        !quickActionHrefs.has(href) &&
        !dismissedAutoHrefs.has(href) &&
        ALL_MODULES_BY_HREF.has(href) &&
        !ALL_MODULES_BY_HREF.get(href)!.module.hidden
      )
      .sort(([, a], [, b]) => b - a)
      .slice(0, FREQUENT_LIMIT)
      .map(([href]): QuickAction => {
        const entry = ALL_MODULES_BY_HREF.get(href)!;
        return { id: href, icon: entry.module.icon, label: entry.module.title, href, removable: true, auto: true };
      });
  }, [usageCounts, quickActionHrefs, dismissedAutoHrefs]);

  const visibleQuickActions = useMemo(() => {
    const earned = [...customQuickActions, ...frequentQuickActions];
    const claimed = new Set(earned.map(a => a.href));
    const builtins = QUICK_ACTIONS.filter(
      a => !claimed.has(a.href) && !dismissedBuiltinIds.has(a.id),
    );
    return [...builtins, ...earned];
  }, [customQuickActions, frequentQuickActions, dismissedBuiltinIds]);

  return {
    visibleCategories,
    sidebarOpen, setSidebarOpen,
    sidebarCollapsed, setSidebarCollapsed,
    sidebarForceCollapsed, setSidebarForceCollapsed,

    searchQuery, setSearchQuery,
    customizeOpen, setCustomizeOpen,
    favoriteHrefs, favoriteModules, toggleFavorite, addFavorites,
    recentModules,
    quickActionHrefs, customQuickActions, toggleQuickAction,
    dismissedAutoHrefs, dismissAutoAction, restoreAutoAction,
    dismissedBuiltinIds, setBuiltinQuickActionVisible,
    removeQuickAction, visibleQuickActions,
    quickActionsManageOpen, setQuickActionsManageOpen,
    frequentQuickActions,
    resetCustomizations,
  };
}

export type AppShellState = ReturnType<typeof useAppShellState>;
