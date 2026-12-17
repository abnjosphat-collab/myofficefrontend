// app/documents/SearchBar.tsx — the one place to find a file, on the shared Toolbar (the Employees/PPE pattern):
// the search stays visible, everything else sits behind Filters with an active count, and the order and the
// cards/table choice ride in the trailing slot. Words match names, comments, tags, folders and inside the files;
// "quoted words" keep a phrase together. Recent searches are kept on this device only. Active filters also show
// as removable chips underneath.
'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, SearchField, Segmented, Select, Tag, Toolbar, ViewToggle, VIEW_CARDS_TABLE } from '@/components/ui-system';
import { FilterPanel, filterCount } from './FilterPanel';
import { NO_FILTERS, SORTS, filterChips, isNarrowed, pushRecentSearch, removeChip } from './documentLogic';
import type { DocFilters, Facets, Place } from './types';

const RECENTS_KEY = 'documents:recent-searches';

function loadRecents(): string[] {
  try {
    const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(RECENTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecents(list: readonly string[]): void {
  try { window.localStorage.setItem(RECENTS_KEY, JSON.stringify(list)); } catch { /* private mode: recents simply do not keep */ }
}

export function SearchBar({ place, filters, facets, view, onViewChange, onChange, pending, onBrowseFolders }: {
  place: Place; filters: DocFilters; facets: Facets; view: 'cards' | 'table'; onViewChange: (v: 'cards' | 'table') => void; onChange: (patch: Partial<DocFilters>) => void;
  /** Words are typed that the list does not answer yet. */
  pending: boolean;
  /** Opens the folder tree (the one folder navigation, now a drawer at every width instead of a second sidebar). */
  onBrowseFolders?: () => void;
}) {
  const inFolder = place.kind === 'folder';
  const count = filterCount(filters);
  const chips = filterChips(filters);
  const searching = filters.q.trim() !== '';
  const sorts = SORTS.filter(s => s.value !== 'relevance' || searching).map(s => ({ value: s.value, label: s.value === 'auto' ? (searching ? 'Order: best match' : 'Order: newest') : s.label }));
  const clearFilters = () => onChange({ ...NO_FILTERS, q: filters.q, everywhere: filters.everywhere, sort: filters.sort });

  const [recents, setRecents] = useState<string[]>(loadRecents);
  const recorded = useRef('');
  useEffect(() => {
    const q = filters.q.trim();
    if (!q || q === recorded.current) return;
    const timer = setTimeout(() => {
      recorded.current = q;
      setRecents(current => { const next = pushRecentSearch(current, q); saveRecents(next); return next; });
    }, 900);
    return () => clearTimeout(timer);
  }, [filters.q]);

  return (
    <div className="flex flex-col gap-2">
      <Toolbar
        inline={2}
        filtered={count > 0} onClear={clearFilters} activeCount={count}
        moreFilters={<FilterPanel filters={filters} facets={facets} inFolder={inFolder} onChange={onChange} onClear={clearFilters} />}
        trailing={(
          <>
            <Select aria-label="Order" className="w-44" value={filters.sort} onValueChange={v => onChange({ sort: v as DocFilters['sort'] })} options={sorts} />
            <ViewToggle value={view} onValueChange={onViewChange} options={VIEW_CARDS_TABLE} />
          </>
        )}
      >
        <SearchField
          value={filters.q} onValueChange={q => onChange({ q })} label="Search documents" loading={pending}
          placeholder={inFolder && !filters.everywhere ? 'Search this folder and below' : 'Search names, tags and the words inside files'}
          wrapperClassName="min-w-56 flex-1"
        />
        {onBrowseFolders && <Button variant="secondary" icon="folder" onClick={onBrowseFolders}>Folders</Button>}
        {inFolder && isNarrowed(filters) && (
          <Segmented label="Search where" value={filters.everywhere ? 'all' : 'here'} onValueChange={v => onChange({ everywhere: v === 'all' })} options={[{ value: 'here', label: 'This folder' }, { value: 'all', label: 'Everywhere' }]} />
        )}
      </Toolbar>

      {chips.length > 0 && (
        <ul className="flex flex-wrap items-center gap-1.5" aria-label="Filters in use">
          {chips.map(c => <li key={c.id}><Tag onRemove={() => onChange(removeChip(filters, c.id))} removeLabel={`${c.label} filter`}>{c.label}</Tag></li>)}
          <li><Button size="sm" variant="ghost" icon="close" onClick={clearFilters}>Clear all</Button></li>
        </ul>
      )}

      {!searching && recents.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Recent searches">
          <span className="font-sans text-caption font-medium text-ink-muted">Recent:</span>
          {recents.map(r => (
            <Button key={r} size="sm" variant="secondary" onClick={() => onChange({ q: r })}>{r}</Button>
          ))}
        </div>
      )}

      {chips.length === 0 && !searching && (
        <p className="font-sans text-caption text-ink-muted">Tip: put words in &quot;quotes&quot; to match that exact phrase inside files.</p>
      )}
    </div>
  );
}
