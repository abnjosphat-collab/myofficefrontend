// lib/useGlobalSearch.ts — the one entity-search fetch behind both search
// surfaces (sidebar ShellSearch and homepage HomeSearch): debounced,
// aborted on change, and honest about failure — a failed lookup clears the
// groups instead of leaving the previous query's hits on screen. Module/
// page ranking stays local (lib/moduleSearch); this hook only fetches
// people, equipment and documents from GET /api/search.
'use client';

import { useEffect, useState } from 'react';
import { api } from './apiClient';

/** One entity group from GET /api/search. */
export interface EntityHit {
  id: string | number;
  label: string;
  sublabel: string;
  /** Register department (people only): lets the hit link into the right register. */
  department?: string | null;
  // Person quick-view fields (people only, when the register carries them).
  employee_id?: string | null;
  designation?: string | null;
  section?: string | null;
  phone?: string | null;
  email?: string | null;
}

/** Labelled detail rows for a person hit's quick view (present fields only). */
export function personDetails(hit: EntityHit): Array<{ label: string; value: string }> {
  const rows: Array<[string, string | null | undefined]> = [
    ['Mine number', hit.employee_id],
    ['Job title', hit.designation],
    ['Department', hit.department],
    ['Section', hit.section],
    ['Phone', hit.phone],
    ['Email', hit.email],
  ];
  return rows.filter(([, value]) => !!value).map(([label, value]) => ({ label, value: value as string }));
}

export interface SearchGroups {
  people: EntityHit[];
  equipment: EntityHit[];
  documents: EntityHit[];
}

export const EMPTY_SEARCH_GROUPS: SearchGroups = { people: [], equipment: [], documents: [] };

export function useGlobalSearch(value: string): { groups: SearchGroups; loading: boolean } {
  const [groups, setGroups] = useState<SearchGroups>(EMPTY_SEARCH_GROUPS);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      api.get<SearchGroups>('/api/search?q=' + encodeURIComponent(q), { signal: controller.signal })
        // Normalise: a partial or non-object answer (empty-list fallback, trimmed
        // proxy) must not leave a group undefined for consumers to .map over.
        .then(found => setGroups(found && typeof found === 'object' && !Array.isArray(found)
          ? {
              people: Array.isArray(found.people) ? found.people : [],
              equipment: Array.isArray(found.equipment) ? found.equipment : [],
              documents: Array.isArray(found.documents) ? found.documents : [],
            }
          : EMPTY_SEARCH_GROUPS))
        .catch(() => setGroups(EMPTY_SEARCH_GROUPS))
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [value]);

  // Under two characters there is never a result to show (derived, so a
  // shrink below the threshold clears immediately without stale hits).
  const tooShort = value.trim().length < 2;
  return { groups: tooShort ? EMPTY_SEARCH_GROUPS : groups, loading: tooShort ? false : loading };
}

/** The register link for a person hit: the right department register, with
 * the name as the search text (the register's own filter is tokenized). */
export const personHref = (hit: EntityHit): string =>
  // The mine number is unique, so it lands the register on exactly this person.
  hit.department
    ? `/employees?department=${encodeURIComponent(hit.department)}&q=${encodeURIComponent(hit.employee_id || hit.label)}`
    : `/employees?q=${encodeURIComponent(hit.employee_id || hit.label)}`;
