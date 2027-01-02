// components/app-shell/ShellSearch.tsx — destination search over the module catalogue. Rendered at the top of the
// sidebar (desktop panel and mobile drawer), not in the top bar: one home for search in every shell.
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DestinationSearch, type DestinationResult } from '@/components/ui-system';
import { clearSearchHistory, getSearchHistory, hasSearchBackup, restoreSearchHistory, trackSearch } from '@/lib/usage';
import { personDetails, personHref, useGlobalSearch } from '@/lib/useGlobalSearch';
import { scoreModule, searchWords } from '@/lib/moduleSearch';
import { QUICK_ACTIONS, SEARCH_ACTIONS, SEARCH_PAGES, type Category, type Module } from './modules';

type ModuleResult = DestinationResult & { href?: string; recentQuery?: string };

const EMPTY_GROUPS = { people: [], equipment: [], documents: [] };

const toResult = (module: Module, kind: string): ModuleResult => ({
  id: module.href,
  href: module.href,
  kind,
  title: module.title,
  subtitle: module.description,
  icon: module.icon,
});

export function ShellSearch({ value, onValueChange, visibleCategories, focusSignal = 0 }: {
  value: string;
  onValueChange: (value: string) => void;
  visibleCategories: Category[];
  /** Each bump focuses the field (the collapsed rail's search button expands first, then bumps this). */
  focusSignal?: number;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [canRestore, setCanRestore] = useState(false);
  useEffect(() => { if (focusSignal > 0) inputRef.current?.focus(); }, [focusSignal]);

  // Entity groups (phase 2): the shared hook debounces, aborts on change and
  // clears stale hits on failure; the static module search works regardless.
  const { groups: entities, loading: entityLoading } = useGlobalSearch(value);

  const matches = useMemo<ModuleResult[]>(() => {
    const words = searchWords(value);
    if (words.length === 0) return [];
    // One ranked index (owner Q1 phase 1): catalogue modules, sub-pages and
    // quick actions compete on the same score. Sub-pages and actions follow
    // their parent module's visibility; pinned quick actions stay open.
    const visibleHrefs = new Set(visibleCategories.flatMap(category => category.modules.map(module => module.href)));
    const shown = (module: Module) => !module.parentHref || visibleHrefs.has(module.parentHref);
    const candidates: Array<{ module: Module; kind: string; order: number }> = [];
    let order = 0;
    for (const category of visibleCategories) for (const entry of category.modules) candidates.push({ module: entry, kind: category.title, order: order++ });
    for (const entry of SEARCH_PAGES) if (shown(entry)) candidates.push({ module: entry, kind: 'Page', order: order++ });
    for (const entry of SEARCH_ACTIONS) if (shown(entry)) candidates.push({ module: entry, kind: 'Quick action', order: order++ });
    for (const action of QUICK_ACTIONS) candidates.push({ module: { icon: action.icon, title: action.label, description: '', href: action.href }, kind: 'Quick action', order: order++ });
    return candidates
      .map(candidate => ({ ...candidate, score: scoreModule(candidate.module, words) }))
      .filter(candidate => candidate.score > 0)
      .sort((a, b) => b.score - a.score || a.order - b.order)
      .slice(0, 8)
      .map(candidate => toResult(candidate.module, candidate.kind));
  }, [value, visibleCategories]);

  const activeGroups = value.trim().length < 2 ? EMPTY_GROUPS : entities;
  const entityMatches = useMemo<ModuleResult[]>(() => [
    ...activeGroups.people.map(p => ({ id: 'person:' + p.id, href: personHref(p), kind: 'Person', title: p.label, subtitle: [p.sublabel, p.department].filter(Boolean).join(' · ') || undefined, icon: 'user' as const, details: personDetails(p), openLabel: 'Open employee page' })),
    ...activeGroups.equipment.map(e => ({ id: 'equipment:' + e.id, href: '/equipment?q=' + encodeURIComponent(e.label), kind: 'Equipment', title: e.label, subtitle: e.sublabel || undefined, icon: 'equipment' as const })),
    ...activeGroups.documents.map(d => ({ id: 'document:' + d.id, href: '/documents?q=' + encodeURIComponent(d.label), kind: 'Document', title: d.label, subtitle: d.sublabel || undefined, icon: 'folder' as const })),
  ], [activeGroups]);

  const recent = useMemo<ModuleResult[]>(
    () => history.map(query => ({ id: `recent:${query}`, kind: 'Recent', title: query, icon: 'history' as const, recentQuery: query })),
    [history],
  );

  const refreshHistory = useCallback(() => { setHistory(getSearchHistory(6)); setCanRestore(hasSearchBackup()); }, []);

  const choose = useCallback((result: ModuleResult) => {
    if (result.recentQuery) {
      onValueChange(result.recentQuery);
      requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }
    if (value.trim()) trackSearch(value, matches.length);
    if (result.href) router.push(result.href);
    onValueChange('');
  }, [matches.length, onValueChange, router, value]);

  return (
    <div onFocusCapture={refreshHistory}>
      <DestinationSearch
        inputRef={inputRef}
        label="Search modules and pages"
        placeholder="Search modules and pages"
        hint="Searches modules, pages, actions, people, equipment and documents."
        value={value}
        onValueChange={onValueChange}
        // People first: a name typed here usually wants the person, not a module
        // that happens to share a word. Server ranks people by relevance.
        results={[...new Map(
          [...entityMatches.filter(r => r.kind === 'Person'), ...matches, ...entityMatches.filter(r => r.kind !== 'Person')]
            .map(r => [r.id, r] as const),
        ).values()].slice(0, 14)}
        loading={entityLoading && value.trim().length >= 2}
        idleResults={recent}
        onClearIdle={() => { clearSearchHistory(); refreshHistory(); }}
        onRestoreIdle={canRestore && history.length === 0 ? () => { restoreSearchHistory(); refreshHistory(); } : undefined}
        startCollapsed
        expandSignal={focusSignal}
        onChoose={choose}
      />
    </div>
  );
}
