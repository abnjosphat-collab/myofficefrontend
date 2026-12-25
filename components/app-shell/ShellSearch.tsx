// components/app-shell/ShellSearch.tsx — destination search over the module catalogue. Rendered at the top of the
// sidebar (desktop panel and mobile drawer), not in the top bar: one home for search in every shell.
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { DestinationSearch, type DestinationResult } from '@/components/ui-system';
import { clearSearchHistory, getSearchHistory, trackSearch } from '@/lib/usage';
import { api } from '@/lib/apiClient';
import { scoreModule, searchWords } from '@/lib/moduleSearch';
import { QUICK_ACTIONS, SEARCH_ACTIONS, SEARCH_PAGES, type Category, type Module } from './modules';

type ModuleResult = DestinationResult & { href?: string; recentQuery?: string };

/** One entity group from GET /api/search (owner Q1 phase 2). */
type EntityHit = { id: string | number; label: string; sublabel: string };
type SearchGroups = { people: EntityHit[]; equipment: EntityHit[]; documents: EntityHit[] };
const EMPTY_GROUPS: SearchGroups = { people: [], equipment: [], documents: [] };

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
  useEffect(() => { if (focusSignal > 0) inputRef.current?.focus(); }, [focusSignal]);

  // Entity groups (phase 2): debounced, aborted on change, additive only -
  // a failed lookup leaves the static module search fully working.
  const [entities, setEntities] = useState<SearchGroups>(EMPTY_GROUPS);
  const [entityLoading, setEntityLoading] = useState(false);
  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setEntityLoading(true);
      api.get<SearchGroups>('/api/search?q=' + encodeURIComponent(q), { signal: controller.signal })
        .then(groups => setEntities(groups))
        .catch(() => { /* static search still works without entities */ })
        .finally(() => { if (!controller.signal.aborted) setEntityLoading(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [value]);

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
    ...activeGroups.people.map(p => ({ id: 'person:' + p.id, href: '/employees?q=' + encodeURIComponent(p.label), kind: 'Person', title: p.label, subtitle: p.sublabel || undefined, icon: 'user' as const })),
    ...activeGroups.equipment.map(e => ({ id: 'equipment:' + e.id, href: '/equipment?q=' + encodeURIComponent(e.label), kind: 'Equipment', title: e.label, subtitle: e.sublabel || undefined, icon: 'equipment' as const })),
    ...activeGroups.documents.map(d => ({ id: 'document:' + d.id, href: '/documents?q=' + encodeURIComponent(d.label), kind: 'Document', title: d.label, subtitle: d.sublabel || undefined, icon: 'folder' as const })),
  ], [activeGroups]);

  const recent = useMemo<ModuleResult[]>(
    () => history.map(query => ({ id: `recent:${query}`, kind: 'Recent', title: query, icon: 'history' as const, recentQuery: query })),
    [history],
  );

  const refreshHistory = useCallback(() => setHistory(getSearchHistory(6)), []);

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
        results={[...matches, ...entityMatches].slice(0, 14)}
        loading={entityLoading && value.trim().length >= 2}
        idleResults={recent}
        onClearIdle={() => { clearSearchHistory(); refreshHistory(); }}
        onChoose={choose}
      />
    </div>
  );
}
