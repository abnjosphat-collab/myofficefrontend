// components/home/HomeSearch.tsx — the homepage search: the same module catalogue
// ranking as the sidebar search, plus quick actions, in one left-aligned field with
// typeahead suggestions that navigate. The field rests short and left (owner, 2 Jan 2027)
// and widens only a little while focused or holding a query — never awkwardly large.
// Wired to the shared shell query so typing
// here also filters the module grid below; choosing a result navigates and clears.
// The empty field carries one static example line (no typing animation — motion
// on a standing field only distracts); recent searches still open on focus.
'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DestinationSearch, cn, type DestinationResult } from '@/components/ui-system';
import { clearSearchHistory, getSearchHistory, trackSearch } from '@/lib/usage';
import { rankModules, rankQuickActions, searchWords } from '@/lib/moduleSearch';
import { personHref, useGlobalSearch } from '@/lib/useGlobalSearch';
import { ALL_MODULES_BY_HREF, QUICK_ACTIONS, type Category, type Module, type QuickAction } from '@/components/app-shell/modules';

type HomeResult = DestinationResult & { href?: string; recentQuery?: string };

const toModuleResult = (module: Module, category: Category): HomeResult => ({
  id: module.href,
  href: module.href,
  kind: category.title,
  title: module.title,
  subtitle: module.description,
  icon: module.icon,
});

const toActionResult = (action: QuickAction): HomeResult => ({
  id: `action:${action.id}`,
  href: action.href,
  kind: 'Action',
  title: action.label,
  subtitle: ALL_MODULES_BY_HREF.get(action.href)?.module.title
    ? `In ${ALL_MODULES_BY_HREF.get(action.href)?.module.title}`
    : undefined,
  icon: action.icon,
});

export function HomeSearch({ value, onValueChange, visibleCategories }: {
  value: string;
  onValueChange: (value: string) => void;
  visibleCategories: Category[];
}) {
  const router = useRouter();
  const [history, setHistory] = useState<string[]>([]);

  const matches = useMemo<HomeResult[]>(() => {
    if (searchWords(value).length === 0) return [];
    const modules = visibleCategories
      .flatMap(category => rankModules(category.modules, value).map(module => toModuleResult(module, category)))
      .slice(0, 8);
    const actions = rankQuickActions(QUICK_ACTIONS, value).slice(0, 4).map(toActionResult);
    return [...modules, ...actions];
  }, [value, visibleCategories]);

  // People, equipment and documents too (the same shared fetch the sidebar
  // search uses) — a name typed here now shows its person here, not only in
  // the sidebar dropdown.
  const { groups, loading } = useGlobalSearch(value);
  const entityMatches = useMemo<HomeResult[]>(() => [
    ...groups.people.map(p => ({ id: 'person:' + p.id, href: personHref(p), kind: 'Person', title: p.label, subtitle: p.sublabel || undefined, icon: 'user' as const })),
    ...groups.equipment.map(e => ({ id: 'equipment:' + e.id, href: '/equipment?q=' + encodeURIComponent(e.label), kind: 'Equipment', title: e.label, subtitle: e.sublabel || undefined, icon: 'equipment' as const })),
    ...groups.documents.map(d => ({ id: 'document:' + d.id, href: '/documents?q=' + encodeURIComponent(d.label), kind: 'Document', title: d.label, subtitle: d.sublabel || undefined, icon: 'folder' as const })),
  ], [groups]);
  // People first (same rule as the sidebar search): a typed name wants the person.
  const allResults = [...entityMatches.filter(r => r.kind === 'Person'), ...matches, ...entityMatches.filter(r => r.kind !== 'Person')].slice(0, 14);

  const recent = useMemo<HomeResult[]>(
    () => history.map(query => ({ id: `recent:${query}`, kind: 'Recent', title: query, icon: 'history' as const, recentQuery: query })),
    [history],
  );

  const refreshHistory = useCallback(() => setHistory(getSearchHistory(6)), []);

  const choose = useCallback((result: HomeResult) => {
    if (result.recentQuery) {
      onValueChange(result.recentQuery);
      return;
    }
    if (value.trim()) trackSearch(value, allResults.length);
    if (result.href) router.push(result.href);
    onValueChange('');
  }, [allResults.length, onValueChange, router, value]);

  return (
    <div className={cn('relative w-full transition-[max-width] duration-300 ease-out', value.trim() ? 'max-w-md' : 'max-w-xs focus-within:max-w-md')} onFocusCapture={refreshHistory}>
      <DestinationSearch
        label="Search MyOffice"
        placeholder="Search modules and actions — try “leave”"
        hint="Searches modules, pages, actions, people, equipment and documents."
        value={value}
        onValueChange={onValueChange}
        loading={loading && value.trim().length >= 2}
        results={allResults}
        idleResults={recent}
        onClearIdle={() => { clearSearchHistory(); refreshHistory(); }}
        onChoose={choose}
      />
    </div>
  );
}
