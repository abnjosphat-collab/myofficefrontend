// app/experimental/employees/calcPrototype.ts — the prototype register's pure search/filter/sort rules,
// kept separate from the page so the behaviour is testable without rendering (project standard).
import type { ProtoEmployee } from './fixtures';

/** Visible status slice: active people by default, or archived, or everyone. */
export type ProtoStatusFilter = 'active' | 'archived' | 'all';

/** The register controls: free-text search, a section multi-filter and the status slice. */
export interface ProtoFilters {
  query: string;
  sections: ReadonlySet<string>;
  status: ProtoStatusFilter;
}

export const PROTO_DEFAULT_FILTERS: ProtoFilters = { query: '', sections: new Set<string>(), status: 'active' };

const haystack = (p: ProtoEmployee) => `${p.firstName} ${p.lastName} ${p.employeeId} ${p.designation}`.toLowerCase();

/** People matching every active control: search text in name/mine number/designation, section set, status slice. */
export function filterPeople(people: readonly ProtoEmployee[], filters: ProtoFilters): ProtoEmployee[] {
  const q = filters.query.trim().toLowerCase();
  return people.filter(p =>
    (filters.status === 'all' || p.status === filters.status) &&
    (filters.sections.size === 0 || filters.sections.has(p.section)) &&
    (!q || haystack(p).includes(q)));
}

/** Sort keys the prototype offers. */
export type ProtoSortKey = 'name' | 'number' | 'section';

/** A sorted copy of the list (the input is never mutated). */
export function sortPeople(people: readonly ProtoEmployee[], key: ProtoSortKey, dir: 'asc' | 'desc'): ProtoEmployee[] {
  const value = (p: ProtoEmployee) => key === 'name' ? `${p.lastName} ${p.firstName}`.toLowerCase() : key === 'number' ? p.employeeId.toLowerCase() : p.section.toLowerCase();
  return [...people].sort((a, b) => {
    const cmp = value(a).localeCompare(value(b)) || a.id - b.id;
    return dir === 'asc' ? cmp : -cmp;
  });
}
