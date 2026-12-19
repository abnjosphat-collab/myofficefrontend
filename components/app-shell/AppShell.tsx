// components/app-shell/AppShell.tsx — the shared page frame for every module route, built only from
// the UI system (components/ui-system). One appearance, one top bar (notifications and settings live
// there), a sidebar that is a drawer below lg with search pinned at its top. No bottom status bar. The
// document scrolls; there is no inner scroll container. The floating Feedback button is not shown for now
// (owner decision, 17 Dec 2026 — people are not expected to use it yet): ShellFeedback and saveFeedback stay
// in the codebase untouched, so showing it again is re-mounting one component, nothing more.
//
// `migrated` is true for routes that already use the UI system. Routes that have not migrated yet
// still render their own spacing and get the saved text size through CSS zoom on their content only
// (never on the shell); the flag and that zoom go away with the last legacy route.
'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { AppFrame, Button, Dialog, IconButton, useAppearance } from '@/components/ui-system';
import { ShellSearch } from './ShellSearch';
import { ShellSidebar } from './ShellSidebar';
import { ShellTopBar } from './ShellTopBar';
import { ShellSettings } from './ShellSettings';
import { UsageTracker } from './UsageTracker';
import { ServiceWorkerRegistrar } from './ServiceWorkerRegistrar';
import { useAppShellState } from './useAppShellState';
import { AppShellContext } from './context';
import { QuickActionsManagePanel } from './QuickActionsManagePanel';
import { ActiveNoticesPopup } from './ActiveNoticesPopup';

// The sidebar lists the favourites only. An empty list keeps the sidebar's Recent section out of sight without removing it from the component.
const NO_RECENT_MODULES: never[] = [];

export function AppShell({ children, migrated = false }: { children: ReactNode; migrated?: boolean }) {
  const s = useAppShellState();
  const { appearance } = useAppearance();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<string | undefined>(undefined);
  const openSettings = (section?: string) => { setSettingsSection(section); setSettingsOpen(true); };
  const [searchFocusSignal, setSearchFocusSignal] = useState(0);

  // App-wide: clicking anywhere in a date/time input opens the native picker (not just
  // the tiny calendar glyph). Delegated so it covers every page's date fields without
  // each one wiring its own onClick. showPicker() needs a user gesture — a click is one.
  useEffect(() => {
    const PICKABLE = ['date', 'time', 'month', 'week', 'datetime-local'];
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (el instanceof HTMLInputElement && PICKABLE.includes(el.type) && !el.disabled && !el.readOnly) {
        const anyEl = el as HTMLInputElement & { showPicker?: () => void };
        if (typeof anyEl.showPicker === 'function') {
          try { anyEl.showPicker(); } catch { /* not allowed in this context — ignore */ }
        }
      }
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  const legacyZoom = !migrated && appearance.fontSize !== 100 ? appearance.fontSize / 100 : undefined;

  return (
    <AppShellContext.Provider value={s}>
      <UsageTracker />
      <ServiceWorkerRegistrar />
      <AppFrame
        contained={migrated}
        topBar={<ShellTopBar onOpenSettings={openSettings} />}
        sidebar={(
          <ShellSidebar
            open={s.sidebarOpen}
            onOpenChange={s.setSidebarOpen}
            collapsed={s.sidebarCollapsed || s.sidebarForceCollapsed}
            onToggleCollapsed={() => {
              // A route's temporary collapse never traps the person: expanding clears it and keeps their choice.
              if (s.sidebarForceCollapsed) { s.setSidebarForceCollapsed(false); s.setSidebarCollapsed(false); }
              else s.setSidebarCollapsed(!s.sidebarCollapsed);
            }}
            favoriteModules={s.favoriteModules}
            recentModules={NO_RECENT_MODULES}
            onToggleFavorite={s.toggleFavorite}
            visibleCategories={s.visibleCategories}
            search={<ShellSearch value={s.searchQuery} onValueChange={s.setSearchQuery} visibleCategories={s.visibleCategories} focusSignal={searchFocusSignal} />}
            onSearchExpand={() => { s.setSidebarForceCollapsed(false); s.setSidebarCollapsed(false); setSearchFocusSignal(n => n + 1); }}
          />
        )}
      >
        {legacyZoom ? <div style={{ zoom: legacyZoom }}>{children}</div> : children}
      </AppFrame>

      <Dialog
        open={s.customizeOpen}
        onOpenChange={s.setCustomizeOpen}
        title="Customise favourites"
        description="Manage the modules pinned to your sidebar."
        size="sm"
        footer={<Button onClick={() => s.setCustomizeOpen(false)}>Done</Button>}
      >
        {s.favoriteModules.length === 0 ? (
          <p className="font-sans text-body text-ink-muted">Nothing pinned yet. Use the bookmark on a module card on the home page.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {s.favoriteModules.map(({ module }) => (
              <li key={module.href} className="flex items-center justify-between gap-2 rounded-control border border-line-subtle bg-surface px-3 py-2">
                <span className="min-w-0 truncate font-sans text-body text-ink">{module.title}</span>
                <IconButton icon="close" variant="danger" size="sm" label={`Remove ${module.title} from favourites`} onClick={() => s.toggleFavorite(module.href)} />
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      <ShellSettings
        open={settingsOpen}
        onOpenChange={next => { setSettingsOpen(next); if (!next) setSettingsSection(undefined); }}
        sidebarCollapsed={s.sidebarCollapsed}
        onSidebarCollapsedChange={s.setSidebarCollapsed}
        onResetCustomizations={s.resetCustomizations}
        initialSection={settingsSection}
      />
      <QuickActionsManagePanel open={s.quickActionsManageOpen} onClose={() => s.setQuickActionsManageOpen(false)} />
      <ActiveNoticesPopup />
    </AppShellContext.Provider>
  );
}
