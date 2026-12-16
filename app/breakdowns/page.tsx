// app/breakdowns/page.tsx — equipment breakdowns: log them, track them to resolution, and see where and when machines fail. Records as
// cards or a table with filters that also scope the Analytics tab (the full analytics page is linked from it).
'use client';

import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';
import { Button, DataRegion, DataTable, EmptyState, IconButton, Input, Menu, MenuContent, MenuItem, MenuTrigger, MetricGrid, MetricTile, MotionList, MotionListItem, Notice, PageHeader, Pagination, RecordCard, SearchField, Select, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger, Toolbar, UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE, ZoomLink, deriveDataStatus, isTransientStatus, pageSlice, useViewPreference, type Column, FilterField, BulkBar, useBulkSelection, rowId } from '@/components/ui-system';
import { useBulkDelete } from '@/lib/useBulkDelete';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { fmtDate, formatCurrency } from '@/components/shared/utils';
import { exportFilename } from '@/lib/exportUtils';
import { useRecordDeepLink } from '@/lib/useRecordDeepLink';
import { minutesToDisplay } from './calcBreakdowns';
import { BreakdownDetail } from './BreakdownDetail';
import { BreakdownForm } from './BreakdownForm';
import { ALL, NO_FILTERS, OPEN, costOf, distinct, downtimeOf, filterBreakdowns, isFiltered, sortBreakdowns, summarise, type Filters, type SortKey } from './breakdownLogic';
import { PRIORITIES, STATUSES, TYPES, priorityMeta, statusMeta, typeMeta } from './breakdownMeta';
import { InsightsPanel } from './insights/InsightsPanel';
import type { Breakdown, BreakdownFormData, CreateBreakdownResult } from './types';
import { createBreakdown, deleteBreakdown, fetchBreakdownById, insightQuery, raiseWorkOrderForBreakdown, updateBreakdown, useBreakdowns } from './useBreakdownsData';
import { useConfirmDelete } from '@/lib/useConfirmDelete';

const PAGE_SIZE = 24;
const SORTS: { value: SortKey; label: string }[] = [{ value: 'date', label: 'Date' }, { value: 'machine', label: 'Machine' }, { value: 'priority', label: 'Priority' }, { value: 'status', label: 'Status' }, { value: 'downtime', label: 'Downtime' }, { value: 'cost', label: 'Parts cost' }];
const opts = (any: string, list: { value: string; label: string }[]) => [{ value: ALL, label: any }, ...list.map(m => ({ value: m.value, label: m.label }))];
const EXPORT: DLColumn[] = [
  { key: 'machine_name', label: 'Machine', width: 22 }, { key: 'machine_id', label: 'Machine ID', width: 14 }, { key: 'breakdown_description', label: 'Description', width: 32 },
  { key: 'status', label: 'Status', width: 14, format: v => statusMeta(String(v)).label }, { key: 'priority', label: 'Priority', width: 12, format: v => priorityMeta(String(v)).label },
  { key: 'breakdown_type', label: 'Type', width: 14, format: v => typeMeta(String(v)).label }, { key: 'breakdown_nature', label: 'Nature', width: 18 }, { key: 'location', label: 'Location', width: 18 },
  { key: 'department', label: 'Department', width: 16 }, { key: 'artisan_name', label: 'Artisan', width: 18 }, { key: 'breakdown_date', label: 'Date', width: 14, format: v => (v ? fmtDate(String(v)) : '') },
  { key: 'downtime', label: 'Downtime', width: 12, format: (_v, row) => minutesToDisplay(downtimeOf(row as unknown as Breakdown)) }, { key: 'cost', label: 'Parts cost', width: 12, format: (_v, row) => costOf(row as unknown as Breakdown).toFixed(2) },
];

function BreakdownsContent() {
  const { scope } = useAuth();
  const confirmDelete = useConfirmDelete();
  const list = useBreakdowns();
  const rows = list.items;
  const [view, setView] = useViewPreference('breakdowns', VIEW_CARDS_TABLE);
  const [tab, setTab] = useState('records');
  // A link from another page (Availability's "Breakdowns" on a machine row) arrives as ?q=<machine> and starts searched.
  const params = useSearchParams();
  const [f, setF] = useState<Filters>(() => ({ ...NO_FILTERS, search: params?.get('q')?.trim() ?? '' }));
  const [sort, setSort] = useState<SortKey>('date');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [formFor, setFormFor] = useState<{ record: Breakdown | null } | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(null);
  const set = (patch: Partial<Filters>) => { setF(prev => ({ ...prev, ...patch })); setPage(1); };
  const clear = () => { setF(NO_FILTERS); setPage(1); };

  const viewing = useMemo(() => rows.find(b => b.id === viewingId) ?? null, [rows, viewingId]);
  // Bell deep link (?open=<id>): land on the breakdown.
  const [deepNotice, setDeepNotice] = useState<string | null>(null);
  useRecordDeepLink({
    records: rows,
    ready: list.loaded || !!list.error,
    listFailed: !list.loaded && !!list.error,
    getId: b => b.id,
    fetchById: fetchBreakdownById,
    merge: row => list.setItems(prev => (prev.some(b => b.id === row.id) ? prev : [...prev, row])),
    onOpen: record => setViewingId(record.id),
    onMissing: (id, reason) => setDeepNotice(reason === 'gone'
      ? `That breakdown (#${id}) no longer exists — it may have been deleted.`
      : `That breakdown (#${id}) could not be loaded — try again from the bell.`),
  });
  const matches = useMemo(() => sortBreakdowns(filterBreakdowns(rows, f), sort, dir), [rows, f, sort, dir]);
  const visible = pageSlice(matches, page, PAGE_SIZE);
  const listCalm = JSON.stringify([f, sort, dir, page]);
  const stats = useMemo(() => summarise(rows), [rows]);
  const departments = useMemo(() => distinct(rows, b => b.department), [rows]);
  const locations = useMemo(() => distinct(rows, b => b.location), [rows]);
  const filtered = isFiltered(f);
  const status = deriveDataStatus({ loaded: list.loaded, loading: list.loading, error: list.error, errorStatus: list.errorStatus, count: matches.length, transient: isTransientStatus(list.errorStatus) });
  const tile = { loading: list.loading && !list.loaded, unavailable: !list.loaded && !list.loading };
  const query = useMemo(() => insightQuery({ from: f.from, to: f.to, department: f.department, status: f.status, type: f.type, priority: f.priority, location: f.location }), [f]);

  const save = async (form: BreakdownFormData, id?: number): Promise<CreateBreakdownResult | void> => {
    if (id) { await updateBreakdown(id, form); await list.refetch(); return; }
    const created = await createBreakdown(form);
    await list.refetch();
    return created;
  };
  const raiseFor = async (b: Breakdown) => {
    const out = await raiseWorkOrderForBreakdown(b.id);
    toast.success(out.already_linked ? `Work order ${out.work_order.work_order_number} is already linked.` : `Work order ${out.work_order.work_order_number} raised.`);
    await list.refetch();
  };
  const remove = async (b: Breakdown) => {
    await confirmDelete({ title: 'Delete this breakdown?', message: `${b.machine_name}, ${b.breakdown_date ? fmtDate(b.breakdown_date) : 'no date'}. This cannot be undone.`, what: 'The breakdown', run: async () => { await deleteBreakdown(b.id); setViewingId(null); }, done: 'Breakdown deleted.', after: () => list.refetch() });
  };

  const actionsOf = (b: Breakdown) => (
    <Menu>
      <MenuTrigger asChild><IconButton icon="more-vertical" size="sm" variant="ghost" label={`More actions for ${b.machine_name}`} /></MenuTrigger>
      <MenuContent><MenuItem icon="eye" onSelect={() => setViewingId(b.id)}>View</MenuItem><MenuItem icon="edit" onSelect={() => setFormFor({ record: b })}>Edit</MenuItem><MenuItem icon="delete" onSelect={() => remove(b)}>Delete</MenuItem></MenuContent>
    </Menu>
  );
  const badges = (b: Breakdown) => <><StatusBadge tone={statusMeta(b.status).tone}>{statusMeta(b.status).label}</StatusBadge><StatusBadge tone={priorityMeta(b.priority).tone}>{priorityMeta(b.priority).label}</StatusBadge></>;
  const downtimeText = (b: Breakdown) => (downtimeOf(b) > 0 ? minutesToDisplay(downtimeOf(b)) : 'Not recorded');
  const COLUMNS: Column<Breakdown>[] = [
    { id: 'machine', header: 'Machine', sticky: true, cell: b => <div className="min-w-0"><p className="font-medium text-ink [overflow-wrap:anywhere]">{b.machine_name}</p><p className="text-caption text-ink-muted">{b.machine_id}</p></div> },
    { id: 'date', header: 'Date', cell: b => <span className="whitespace-nowrap tabular">{b.breakdown_date ? fmtDate(b.breakdown_date) : 'No date'}</span> },
    { id: 'status', header: 'Status', cell: b => <StatusBadge tone={statusMeta(b.status).tone}>{statusMeta(b.status).label}</StatusBadge> },
    { id: 'priority', header: 'Priority', hideBelow: 'md', cell: b => <StatusBadge tone={priorityMeta(b.priority).tone}>{priorityMeta(b.priority).label}</StatusBadge> },
    { id: 'type', header: 'Kind', hideBelow: 'lg', cell: b => typeMeta(b.breakdown_type).label },
    { id: 'artisan', header: 'Artisan', hideBelow: 'lg', cell: b => b.artisan_name || <span className="text-ink-muted">Not assigned</span> },
    { id: 'down', header: 'Downtime', numeric: true, hideBelow: 'md', cell: b => <span className="tabular">{downtimeText(b)}</span> },
    { id: 'cost', header: 'Parts cost', numeric: true, hideBelow: 'lg', cell: b => <span className="tabular">{costOf(b) > 0 ? formatCurrency(costOf(b)) : ''}</span> },
  ];

  const bulk = useBulkSelection(rows, matches, rowId);
  const { confirmBulkDelete, deleting } = useBulkDelete();
  const removeMany = () => void confirmBulkDelete({
    title: `Delete ${bulk.chosen.length} ${bulk.chosen.length === 1 ? 'breakdown' : 'breakdowns'}?`,
    message: 'They go to Recently deleted, where a manager can put each one back exactly as it was.',
    ids: bulk.chosen.map(r => r.id), run: id => deleteBreakdown(Number(id)), singular: 'breakdown', plural: 'breakdowns',
    after: async () => { bulk.clear(); await list.refetch(); },
  });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Operations & Maintenance' }, { label: 'Breakdowns' }]}
        title="Breakdowns"
        description={scope ? `Log, track and resolve equipment failures. — showing ${scope} only.` : 'Log, track and resolve equipment failures.'}
        actions={(
          <>
            <ZoomLink zoomId="breakdowns:new" className="inline-block"><Button variant="primary" icon="plus" disabled={!list.loaded} onClick={() => setFormFor({ record: null })}>Log breakdown</Button></ZoomLink>
          </>
        )}
      />

      {deepNotice && (
        <Notice tone="warning" title={deepNotice} action={<Button size="sm" variant="ghost" aria-label="Dismiss notification message" onClick={() => setDeepNotice(null)}>Dismiss</Button>} />
      )}

      <MetricGrid compact>
        <MetricTile compact label="Total" value={stats.total} selected={!filtered} onClick={clear} {...tile} />
        <MetricTile compact label="Open" tone={stats.open ? 'warning' : 'default'} value={stats.open} detail="Logged or in progress" selected={f.status === OPEN} onClick={() => set({ status: f.status === OPEN ? ALL : OPEN })} {...tile} />
        <MetricTile compact label="Critical" tone={stats.critical ? 'danger' : 'default'} value={stats.critical} selected={f.priority === 'critical'} onClick={() => set({ priority: f.priority === 'critical' ? ALL : 'critical' })} {...tile} />
        <MetricTile compact label="Average downtime" value={stats.avgDowntimeMinutes === null ? 'None yet' : minutesToDisplay(stats.avgDowntimeMinutes)} detail={stats.avgDowntimeCount ? `${stats.avgDowntimeCount} finished with times` : 'No finished breakdown has times'} {...tile} />
      </MetricGrid>

      <Toolbar
        filtered={filtered} onClear={clear}
        activeCount={[f.type !== ALL, f.department !== ALL, f.location !== ALL, f.from !== '', f.to !== '', f.status !== ALL && f.status !== OPEN, f.priority !== ALL && f.priority !== 'critical'].filter(Boolean).length}
        trailing={tab === 'records' ? (
          <>
            <Select aria-label="Sort by" className="w-36" value={sort} onValueChange={v => setSort(v as SortKey)} options={SORTS} />
            <IconButton icon="sort" variant="ghost" label={dir === 'asc' ? 'Ascending, reverse' : 'Descending, reverse'} onClick={() => setDir(d => (d === 'asc' ? 'desc' : 'asc'))} />
            {list.loaded && matches.length > 0 && <DownloadButton data={matches as unknown as Record<string, unknown>[]} columns={EXPORT} filename={exportFilename('breakdowns')} title="Equipment Breakdowns" formats={['excel']} />}
            <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
          </>
        ) : undefined}
        moreFilters={(
          <>
            <FilterField label="Status"><Select aria-label="Status" value={f.status} onValueChange={v => set({ status: v })} options={[{ value: ALL, label: 'Any status' }, { value: OPEN, label: 'Open' }, ...STATUSES.map(m => ({ value: m.value, label: m.label }))]} /></FilterField>
            <FilterField label="Priority"><Select aria-label="Priority" value={f.priority} onValueChange={v => set({ priority: v })} options={opts('Any priority', PRIORITIES)} /></FilterField>
            <FilterField label="Kind of fault"><Select aria-label="Kind of fault" value={f.type} onValueChange={v => set({ type: v })} options={opts('Any kind', TYPES)} /></FilterField>
            {departments.length > 1 && <FilterField label="Department"><Select aria-label="Department" value={f.department} onValueChange={v => set({ department: v })} options={[{ value: ALL, label: 'Any department' }, ...departments.map(d => ({ value: d, label: d }))]} /></FilterField>}
            <FilterField label="Location"><Select aria-label="Location" value={f.location} onValueChange={v => set({ location: v })} options={[{ value: ALL, label: 'Any location' }, ...locations.map(l => ({ value: l, label: l }))]} /></FilterField>
            <div role="group" aria-label="Date range" className="flex flex-col gap-3">
              <FilterField label="From date"><Input aria-label="From date" type="date" value={f.from} onChange={e => set({ from: e.target.value })} /></FilterField>
              <FilterField label="To date"><Input aria-label="To date" type="date" value={f.to} onChange={e => set({ to: e.target.value })} /></FilterField>
            </div>
          </>
        )}
      >
        <SearchField value={f.search} onValueChange={search => set({ search })} placeholder="Search machine, artisan, place or notes" wrapperClassName="min-w-48 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
      </Toolbar>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Breakdown views">
          <TabsTrigger value="records" icon="table-view">Records</TabsTrigger>
          <TabsTrigger value="analytics" icon="analytics">Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="records" className="mt-4 flex flex-col gap-4">
          <BulkBar {...bulk.bar} actions={<><DownloadButton size="sm" label="Download selected" data={bulk.chosen as unknown as Record<string, unknown>[]} columns={EXPORT} filename={exportFilename('breakdowns')} title="Equipment Breakdowns" formats={['excel']} /><Button size="sm" variant="danger" icon="delete" pending={deleting} onClick={removeMany}>Delete selected</Button></>} />
          <DataRegion
            status={status} subject="breakdowns" error={list.error} onRetry={() => list.refetch()}
            empty={filtered
              ? <EmptyState icon="search" title="No breakdowns match" description="Try fewer filters or a different search." action={<Button onClick={clear}>Clear filters</Button>} />
              : scope ? <EmptyState icon="breakdown" title={`No ${scope} breakdowns logged yet`} description="Log the first one when a machine fails." action={<ZoomLink zoomId="breakdowns:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => setFormFor({ record: null })}>Log breakdown</Button></ZoomLink>} /> : <EmptyState icon="breakdown" title="No breakdowns logged yet" description="Log the first one when a machine fails." action={<ZoomLink zoomId="breakdowns:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => setFormFor({ record: null })}>Log breakdown</Button></ZoomLink>} />}
          >
            <p className="font-sans text-caption text-ink-muted" role="status">{matches.length} {matches.length === 1 ? 'breakdown' : 'breakdowns'}{matches.length !== rows.length ? ` of ${rows.length}` : ''}<UpdatedCaption at={list.updatedAt} /></p>
            {view === 'cards' ? (
              <MotionList as="ul" calmKey={listCalm} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Breakdowns">
                {visible.map(b => (
                  <MotionListItem as="li" key={b.id} className="relative">
                    <ZoomLink zoomId={`breakdowns:rec:${b.id}`}>
                    <RecordCard {...bulk.card(b, `Select breakdown ${b.machine_name}`)}
                      eyebrow={b.machine_id} title={b.machine_name} subtitle={b.breakdown_description || undefined} openLabel={`Open the breakdown of ${b.machine_name}, ${b.breakdown_date ? fmtDate(b.breakdown_date) : 'no date'}`} onOpen={() => setViewingId(b.id)} status={badges(b)}
                      facts={[{ label: 'Date', value: b.breakdown_date ? fmtDate(b.breakdown_date) : 'No date' }, { label: 'Kind', value: typeMeta(b.breakdown_type).label }, ...(b.location ? [{ label: 'Location', value: b.location }] : []), ...(b.artisan_name ? [{ label: 'Artisan', value: b.artisan_name }] : []), { label: 'Downtime', value: downtimeText(b) }, ...(costOf(b) > 0 ? [{ label: 'Parts', value: formatCurrency(costOf(b)) }] : [])]}
                      action={actionsOf(b)}
                    />
                    </ZoomLink>
                  </MotionListItem>
                ))}
              </MotionList>
            ) : (
              <DataTable {...bulk.table} rowSelectLabel={r => `Select breakdown ${r.machine_name}`} caption="Breakdowns" rows={visible} columns={COLUMNS} getRowId={b => String(b.id)} onRowActivate={b => setViewingId(b.id)} rowActions={actionsOf} stillKey={listCalm} />
            )}
            {matches.length > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={matches.length} onPageChange={setPage} />}
          </DataRegion>
        </TabsContent>

        <TabsContent value="analytics" className="mt-4 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-sans text-body-sm text-ink-muted">Counted from the same records, with the filters above. Search does not apply here.</p>
            <Button asChild icon="external"><Link href="/breakdowns/analytics">Open the full analytics page</Link></Button>
          </div>
          {f.status === OPEN && <Notice tone="info" title="Open is a records filter">The analytics cover every status; choose a single status above to narrow them.</Notice>}
          <InsightsPanel query={query} enabled={tab === 'analytics'} />
        </TabsContent>
      </Tabs>

      <BreakdownDetail record={viewing} onClose={() => setViewingId(null)} onEdit={b => { setViewingId(null); setFormFor({ record: b }); }} onDelete={remove} onRaiseWorkOrder={raiseFor} />
      <BreakdownForm open={!!formFor} record={formFor?.record ?? null} onOpenChange={o => { if (!o) setFormFor(null); }} onSave={save} />
    </div>
  );
}

export default function BreakdownsPage() {
  return <AppShell migrated><Suspense fallback={null}><BreakdownsContent /></Suspense></AppShell>;
}
