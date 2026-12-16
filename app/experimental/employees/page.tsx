// app/experimental/employees/page.tsx — EXPERIMENTAL prototype of a scanned Employees register (Upwork-hierarchy
// study, see docs/handoffs/experimental-employees-upwork-study/START_HERE.md in the workspace). Synthetic
// fixtures and local state only: zero API or Supabase requests, no production navigation entry, and the real
// /employees register is untouched. The layout is the experiment: one prominent search strip, a single-column
// feed of quiet rows, and details opened on demand in a slide-up sheet that occupies the lower half of the
// screen and slides away on close, leaving the list position untouched.
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { Button, EmptyState, Fact, FactList, FilterField, Icon, IconButton, OptionChecklist, PageHeader, PhoneLinks, EmailLink, SearchField, Select, StatusBadge, Toolbar, cn } from '@/components/ui-system';
import { PROTO_EMPLOYEES, type ProtoEmployee } from './fixtures';
import { filterPeople, sortPeople, PROTO_DEFAULT_FILTERS, type ProtoFilters, type ProtoSortKey, type ProtoStatusFilter } from './calcPrototype';
import { formatDate } from '@/lib/format';

const fullName = (p: ProtoEmployee) => `${p.firstName} ${p.lastName}`;
const SHOW_OPTIONS: { value: ProtoStatusFilter; label: string }[] = [
  { value: 'active', label: 'Active staff' },
  { value: 'archived', label: 'Archived staff' },
  { value: 'all', label: 'Everyone' },
];
const SORT_OPTIONS: { value: ProtoSortKey; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'number', label: 'Mine number' },
  { value: 'section', label: 'Section' },
];
const SECTION_OPTIONS = [...new Set(PROTO_EMPLOYEES.map(p => p.section))].sort().map(s => ({ value: s, label: s }));

const engagementDate = (iso: string) => formatDate(`${iso}T00:00:00`);

function PrototypeContent() {
  const [filters, setFilters] = useState<ProtoFilters>(() => ({
    query: PROTO_DEFAULT_FILTERS.query,
    sections: new Set(PROTO_DEFAULT_FILTERS.sections),
    status: PROTO_DEFAULT_FILTERS.status,
  }));
  const [sortKey, setSortKey] = useState<ProtoSortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // Sheet motion: `entered` slides the sheet up on open, `closing` slides it away before it unmounts.
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<number | null>(null);

  const people = useMemo(() => sortPeople(filterPeople(PROTO_EMPLOYEES, filters), sortKey, sortDir), [filters, sortKey, sortDir]);
  const selected = useMemo(() => people.find(p => p.id === selectedId) ?? null, [people, selectedId]);
  const filtered = filters.query.trim() !== '' || filters.sections.size > 0 || filters.status !== PROTO_DEFAULT_FILTERS.status;
  const moreActive = (filters.sections.size > 0 ? 1 : 0) + (filters.status !== PROTO_DEFAULT_FILTERS.status ? 1 : 0);

  // `selected` derives from the filtered list above, so a person filtered out loses the panel on its own;
  // the list position is never disturbed otherwise.
  // Opening details slides the sheet up, moves focus to its close control and locks page scroll behind it;
  // Escape (or the backdrop) slides it away and returns focus to the row that opened it.
  useEffect(() => {
    if (selectedId === null) return;
    closeRef.current?.focus();
    const raf = requestAnimationFrame(() => setEntered(true));
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { cancelAnimationFrame(raf); document.body.style.overflow = prevOverflow; };
  }, [selectedId]);

  const closePanel = useCallback((returnFocus: boolean) => {
    if (closingRef.current) return;
    closingRef.current = true;
    const opener = openerRef.current;
    setClosing(true);
    window.setTimeout(() => {
      setSelectedId(null);
      setClosing(false);
      closingRef.current = false;
      setEntered(false);
      openerRef.current = null;
      if (returnFocus && opener !== null) {
        document.querySelector<HTMLElement>(`[data-proto-person="${opener}"]`)?.focus();
      }
    }, 220);
  }, []);

  useEffect(() => {
    if (selectedId === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closePanel(true); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, closePanel]);

  const openPerson = (p: ProtoEmployee) => {
    openerRef.current = p.id;
    setClosing(false);
    closingRef.current = false;
    setEntered(false);
    setSelectedId(p.id);
  };
  const reset = () => {
    setFilters({ query: '', sections: new Set<string>(), status: PROTO_DEFAULT_FILTERS.status });
    setSelectedId(null);
    setClosing(false);
    closingRef.current = false;
    setEntered(false);
    openerRef.current = null;
  };
  const set = (patch: Partial<ProtoFilters>) => setFilters(prev => ({ ...prev, ...patch }));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Employees"
        description="Experimental register prototype built from synthetic people only. Search, filter and sort run locally in the browser; nothing is saved and no live employee data is requested."
        meta="Experimental prototype — synthetic people only. Nothing here is saved."
      />

      <Toolbar
        filtered={filtered}
        onClear={reset}
        activeCount={moreActive}
        trailing={(
          <>
            <Select aria-label="Sort by" className="w-36" value={sortKey} onValueChange={v => setSortKey(v as ProtoSortKey)} options={SORT_OPTIONS} />
            <IconButton icon="sort" variant="ghost" label={sortDir === 'asc' ? 'Sorted ascending, reverse' : 'Sorted descending, reverse'} onClick={() => setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))} />
          </>
        )}
        moreFilters={(
          <>
            <FilterField label="Show">
              <Select aria-label="Show" value={filters.status} onValueChange={v => set({ status: v as ProtoStatusFilter })} options={SHOW_OPTIONS} />
            </FilterField>
            <FilterField label="Section">
              <OptionChecklist
                label="Section" options={SECTION_OPTIONS} value={[...filters.sections]}
                onChange={v => set({ sections: new Set(v) })}
                emptyText="No sections match." pickedWord="selected" noneText="All sections." showChips={false}
              />
            </FilterField>
          </>
        )}
      >
        <SearchField
          value={filters.query}
          onValueChange={query => set({ query })}
          placeholder="Search by name, mine number or designation"
          label="Search people"
          status={`${people.length} ${people.length === 1 ? 'person' : 'people'}`}
          wrapperClassName="min-w-48 max-w-md flex-1 max-md:max-w-none max-md:basis-full"
        />
      </Toolbar>

      <div>
        <section aria-label="People" className="min-w-0 overflow-hidden rounded-card border border-line bg-surface shadow-card">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 pt-4 sm:px-5">
            <h2 className="font-sans text-label font-semibold text-ink">People</h2>
            <p role="status" className="font-sans text-caption text-ink-muted">
              {filters.query.trim()
                ? `${people.length} ${people.length === 1 ? 'result' : 'results'} for “${filters.query.trim()}”`
                : `${people.length} ${people.length === 1 ? 'person' : 'people'}`}
            </p>
          </div>
          {people.length === 0 ? (
            <div className="px-4 pb-5 pt-3 sm:px-5">
              <EmptyState
                icon="search" title="No one matches" description="Try a different search, or clear the filters to see everyone again."
                action={<Button icon="close" onClick={reset}>Clear search and filters</Button>}
              />
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-line-subtle border-t border-line-subtle" aria-label="People">
              {people.map(p => (
                <li key={p.id}>
                  <button
                    type="button" data-proto-person={p.id} aria-expanded={selectedId === p.id}
                    aria-label={`${fullName(p)}, ${p.designation}`}
                    onClick={() => openPerson(p)}
                    className={cn(
                      'focus-ring flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted sm:px-5',
                      selectedId === p.id && 'bg-action-soft/60',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-sans text-body font-medium text-ink">{fullName(p)}</span>
                      <span className="block truncate font-sans text-caption text-ink-muted">{p.designation}</span>
                      <span className="block truncate font-sans text-caption text-ink-muted">{p.employeeId} · {p.section} · {p.department}</span>
                    </span>
                    {p.status === 'archived' && <StatusBadge tone="neutral">Archived</StatusBadge>}
                    <Icon name="chevron-right" size="sm" className="shrink-0 text-ink-muted" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {selected && (
          <>
            <div
              aria-hidden="true"
              onClick={() => closePanel(true)}
              className={cn('fixed inset-0 z-40 bg-ink/30 transition-opacity duration-200', closing || !entered ? 'opacity-0' : 'opacity-100')}
            />
            <aside aria-label={fullName(selected)} className="fixed inset-x-0 bottom-0 z-50 flex justify-center">
              <section className={cn(
                'flex max-h-[72dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-card border border-b-0 border-line bg-surface shadow-card transition-transform duration-300 ease-standard motion-reduce:transition-none',
                closing || !entered ? 'translate-y-full' : 'translate-y-0',
              )}>
              <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line" />
              <header className="flex shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-3 sm:px-5">
                <div className="min-w-0">
                  <h2 className="font-sans text-label font-semibold text-ink">{fullName(selected)}</h2>
                  <p className="mt-0.5 font-sans text-body-sm text-ink-muted">{selected.designation}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {selected.status === 'archived' && <StatusBadge tone="neutral">Archived</StatusBadge>}
                  <IconButton ref={closeRef} icon="close" variant="ghost" label={`Close ${fullName(selected)}`} onClick={() => closePanel(true)} />
                </div>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 pt-3 sm:px-5">
                <FactList columns={2} aria-label={`Details for ${fullName(selected)}`}>
                  <Fact label="Mine number"><span className="font-mono">{selected.employeeId}</span></Fact>
                  <Fact label="Designation">{selected.designation}</Fact>
                  <Fact label="Section">{selected.section}</Fact>
                  <Fact label="Department">{selected.department}</Fact>
                  <Fact label="Employment type">{selected.employmentType}</Fact>
                  <Fact label="Class">{selected.classKind}</Fact>
                  <Fact label="Supervisor">{selected.supervisor}</Fact>
                  <Fact label="Engagement date">{engagementDate(selected.started)}</Fact>
                  <Fact label="Phone">{selected.phone ? <PhoneLinks value={selected.phone} /> : ''}</Fact>
                  <Fact label="Email">{selected.email ? <EmailLink email={selected.email} /> : ''}</Fact>
                  {selected.status === 'archived' && <Fact label="Status">Archived</Fact>}
                </FactList>
              </div>
              </section>
            </aside>
          </>
        )}
      </div>
    </div>
  );
}

export default function ExperimentalEmployeesPage() {
  return <AppShell migrated><PrototypeContent /></AppShell>;
}
