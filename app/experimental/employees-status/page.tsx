// app/experimental/employees-status/page.tsx — EXPERIMENTAL preview (owner, 19 Dec 2026): the employee
// register fused with the Employee dashboard's person view. The list is the live register (same roster
// read, same cards/table); opening a person shows the live register detail with the dashboard folded in
// as a Status section (see StatusSection). Read-only preview — no edits, deletes or bulk actions — so the
// owner can judge the fold-in before any live change. Nothing here is stored.
'use client';

import { Suspense, useMemo, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { Button, DataRegion, DataTable, EmptyState, MotionList, MotionListItem, PageHeader, Pagination, PersonAvatar, PhoneLinks, RecordCard, SearchField, StatusBadge, Toolbar, UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE, ZoomLink, deriveDataStatus, isTransientStatus, pageSlice, useViewPreference, type Column } from '@/components/ui-system';
import { formatMineNumber } from '@/lib/registerMatch';
import { normalizeDesignation } from '@/lib/employeeCatalog';
import { normalizeSection } from '@/lib/sections';
import { useRoster } from '../../employees/useEmployeesData';
import { CLASS_TONE, ETYPE_LABEL, ETYPE_TONE, fullName, sortEmployees } from '../../employees/roster';
import type { Employee } from '../../employees/types';
import { EmployeeDetail } from '../../employees/EmployeeDetail';
import { StatusSection } from './StatusSection';

const PAGE_SIZE = 50;

function PreviewContent() {
  const list = useRoster();
  const employees = list.items;
  const [view, setView] = useViewPreference('employees-status', VIEW_CARDS_TABLE, 'table');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [viewingId, setViewingId] = useState<number | null>(null);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? employees.filter(e => [fullName(e), e.employee_id || '', e.designation || '', e.section || '', e.supervisor || ''].join(' ').toLowerCase().includes(q))
      : employees;
    return sortEmployees(filtered, 'first_name', 'asc');
  }, [employees, search]);
  const visible = pageSlice(matches, page, PAGE_SIZE);
  const status = deriveDataStatus({ loaded: list.loaded, loading: list.loading, error: list.error, errorStatus: list.errorStatus, count: matches.length, transient: isTransientStatus(list.errorStatus) });
  const viewing = useMemo(() => employees.find(e => e.id === viewingId) ?? null, [employees, viewingId]);

  const badges = (e: Employee) => (
    <>
      {e.archived && <StatusBadge tone="neutral">Archived</StatusBadge>}
      {e.section && <StatusBadge tone="info">{normalizeSection(e.section)}</StatusBadge>}
      {e.employment_type ? <StatusBadge tone={ETYPE_TONE[e.employment_type] ?? 'neutral'}>{ETYPE_LABEL[e.employment_type] ?? e.employment_type}</StatusBadge> : <StatusBadge tone="warning">Type not set</StatusBadge>}
      {e.employee_class && <StatusBadge tone={CLASS_TONE[e.employee_class] ?? 'neutral'}>{e.employee_class}</StatusBadge>}
    </>
  );
  const card = (e: Employee) => (
    <ZoomLink zoomId={`employees-status:rec:${e.id}`} className="h-full">
    <RecordCard
      leading={<PersonAvatar />}
      eyebrow={formatMineNumber(e.employee_id)} title={fullName(e)} subtitle={normalizeDesignation(e.designation) || 'No designation'} openLabel={`Open ${fullName(e)}`} onOpen={() => setViewingId(e.id)}
      status={badges(e)}
      facts={[...(e.phone ? [{ label: 'Phone', value: <PhoneLinks value={e.phone} /> }] : []), ...(e.supervisor ? [{ label: 'Supervisor', value: e.supervisor }] : [])]}
    />
    </ZoomLink>
  );
  const COLUMNS: Column<Employee>[] = [
    { id: 'name', header: 'Name', sticky: true, cell: e => <div className="min-w-0"><p className="font-medium text-ink">{fullName(e)}</p><p className="font-mono text-caption text-ink-muted">{formatMineNumber(e.employee_id)}</p></div> },
    { id: 'designation', header: 'Designation', hideBelow: 'md', cell: e => normalizeDesignation(e.designation) || <span className="text-ink-muted">None</span> },
    { id: 'section', header: 'Section', hideBelow: 'lg', cell: e => (e.section ? <StatusBadge tone="info">{normalizeSection(e.section)}</StatusBadge> : '—') },
    { id: 'type', header: 'Type', hideBelow: 'md', cell: e => (e.employment_type ? <StatusBadge tone={ETYPE_TONE[e.employment_type] ?? 'neutral'}>{ETYPE_LABEL[e.employment_type] ?? e.employment_type}</StatusBadge> : <StatusBadge tone="warning">Type not set</StatusBadge>) },
    { id: 'class', header: 'Class', hideBelow: 'lg', cell: e => (e.employee_class ? <StatusBadge tone={CLASS_TONE[e.employee_class] ?? 'neutral'}>{e.employee_class}</StatusBadge> : <span className="text-ink-muted">Unclassified</span>) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Experimental' }, { label: 'Employees + Status' }]}
        title="Employees + Status"
        description="Experimental preview: the register detail with the employee dashboard folded in as a Status section. Read-only — nothing here can be edited."
      />
      <Toolbar filtered={search.trim() !== ''} onClear={() => { setSearch(''); setPage(1); }} trailing={<ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />}>
        <SearchField value={search} onValueChange={v => { setSearch(v); setPage(1); }} placeholder="Search personnel" wrapperClassName="min-w-48 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
      </Toolbar>
      <DataRegion
        status={status} subject="personnel" skeletonRows={4} error={list.error} onRetry={() => list.refetch()}
        empty={search.trim()
          ? <EmptyState icon="search" title="No one matches" description="Try a different search." action={<Button onClick={() => setSearch('')}>Clear search</Button>} />
          : <EmptyState icon="employees" title="No people yet" description="The register is empty." />}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-sans text-caption text-ink-muted" role="status">
            {matches.length} {matches.length === 1 ? 'person' : 'people'}{matches.length !== employees.length ? ` of ${employees.length}` : ''}
            <UpdatedCaption at={list.updatedAt} />
          </p>
        </div>
        {view === 'cards' ? (
          <MotionList as="ul" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Personnel">
            {visible.map(e => <MotionListItem as="li" key={e.id} className="relative">{card(e)}</MotionListItem>)}
          </MotionList>
        ) : (
          <DataTable caption="Personnel" rows={visible} columns={COLUMNS} getRowId={e => String(e.id)} onRowActivate={e => setViewingId(e.id)} />
        )}
        {matches.length > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={matches.length} onPageChange={setPage} />}
      </DataRegion>

      <EmployeeDetail
        employee={viewing}
        readOnly
        statusSection={viewing ? <StatusSection employee={viewing} /> : undefined}
        onClose={() => setViewingId(null)}
        onEdit={() => {}}
        onDelete={() => {}}
      />
    </div>
  );
}

export default function EmployeesStatusPreviewPage() {
  return <AppShell migrated><Suspense fallback={null}><PreviewContent /></Suspense></AppShell>;
}
