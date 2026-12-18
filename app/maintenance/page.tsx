// app/maintenance/page.tsx — work orders: raise them, follow them through the artisan's report and the foreman's sign-off, plan the
// recurring ones as schedules, and look back over the numbers.
'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';
import {
  Button, BulkBar, DataRegion, DataTable, EmptyState, IconButton, MetricGrid, MetricTile, MotionList, MotionListItem, Notice, PageHeader, Pagination, Progress, RecordCard, SearchField, Select, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger,
  Toolbar, UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE, ZoomLink, deriveDataStatus, isTransientStatus, pageSlice, pruneSelection, toggleOne, useConfirm, useViewPreference, type Column,
  LoadingPulse,
} from '@/components/ui-system';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { fmtDate } from '@/components/shared/utils';
import { exportFilename } from '@/lib/exportUtils';
import { formatDate } from '@/lib/format';
import { useRecordDeepLink } from '@/lib/useRecordDeepLink';
import { bulkDeleteWorkOrders, deleteWorkOrder, fetchWorkOrderById, uploadStrandedLocalFields, uploadStrandedSchedules } from './api';
import { GuideView } from './GuideView';
import { AttentionPanel } from './AttentionPanel';
import { AnalyticsView } from './AnalyticsView';
import { QuickCloseDialog, type QuickCloseRequest } from './QuickCloseDialog';
import { NO_FILTERS, bulkCloseRefusal, countByStatus, countHiddenSelected, filterOrders, isAwaitingSignoff, isClosable, isFiltered, isOverdue, type OrderFilters, type SortKey } from './helpers';
import { PRIORITY, classificationLabel, priorityMeta, statusMeta } from './meta';
import { ScheduleForm } from './ScheduleForm';
import { SchedulesView } from './SchedulesView';
import { useSchedules, useWorkOrders } from './useMaintenanceData';
import { WorkOrderDetail } from './WorkOrderDetail';
import { WorkOrderForm } from './WorkOrderForm';
import type { MaintenanceSchedule, WorkOrder, WorkOrderPriority } from './types';
import { exportStatusColor } from '@/lib/status';
import { useConfirmDelete } from '@/lib/useConfirmDelete';

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'date-desc', label: 'Newest first' }, { value: 'date-asc', label: 'Oldest first' }, { value: 'priority', label: 'Priority' }, { value: 'status', label: 'Status' }, { value: 'machine', label: 'Machine, A to Z' },
];
const EXPORT_COLUMNS: DLColumn[] = [
  { key: 'work_order_number', label: 'WO #', width: 14 }, { key: 'equipment_info', label: 'Equipment', width: 24 }, { key: 'classification', label: 'Classification', width: 18 }, { key: 'discipline', label: 'Discipline', width: 14 },
  { key: 'trade', label: 'Trade', width: 14 }, { key: 'status', label: 'Status', width: 14, format: v => statusMeta(String(v)).label }, { key: 'priority', label: 'Priority', width: 12, format: v => priorityMeta(String(v)).label },
  { key: 'allocated_to', label: 'Allocated To', width: 18 }, { key: 'authorising_foreman', label: 'Foreman', width: 18 }, { key: 'to_department', label: 'Department', width: 18 },
  { key: 'date_raised', label: 'Date Raised', width: 14, format: v => (v ? formatDate(v as string) : '') }, { key: 'due_date', label: 'Due Date', width: 14, format: v => (v ? formatDate(v as string) : '') },
  { key: 'progress', label: 'Progress', width: 10, format: v => `${v ?? 0}%` }, { key: 'estimated_hours', label: 'Est. Hours', width: 12 }, { key: 'total_time_worked', label: 'Time Worked', width: 12 },
  { key: 'work_done_details', label: 'Work Done', width: 30 }, { key: 'cause_of_failure', label: 'Cause of Failure', width: 26 },
];
const PAGE_SIZE = 25;

function MaintenanceContent() {
  const confirm = useConfirm();
  const { scope, isAtLeast } = useAuth();
  const canManage = isAtLeast('manager');
  const confirmDelete = useConfirmDelete();
  const orders = useWorkOrders();
  const schedules = useSchedules();
  const items = orders.items;
  const [tab, setTab] = useState('orders');
  const [view, setView] = useViewPreference('maintenance', VIEW_CARDS_TABLE);
  // A link from another page (Availability's "Maintenance" on a machine row) arrives as ?q=<machine> and starts searched.
  const params = useSearchParams();
  const [f, setF] = useState<OrderFilters>(() => ({ ...NO_FILTERS, search: params?.get('q')?.trim() ?? '' }));
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [formFor, setFormFor] = useState<{ order: WorkOrder | null } | null>(null);
  const [schedFor, setSchedFor] = useState<{ schedule: MaintenanceSchedule | null } | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [closing, setClosing] = useState<QuickCloseRequest | null>(null);
  const set = (patch: Partial<OrderFilters>) => { setF(prev => ({ ...prev, ...patch })); setPage(1); };

  // Work done in an older version of this page was kept only in this browser; send it to the server once, then reload.
  const rescued = useRef({ orders: false, schedules: false });
  useEffect(() => {
    if (!orders.loaded || rescued.current.orders) return;
    rescued.current.orders = true;
    uploadStrandedLocalFields(items).then(n => { if (n > 0) { toast.success(`Saved classification data from this browser to ${n} work ${n === 1 ? 'order' : 'orders'}.`); void orders.refetch(); } }).catch((e: Error) => { toast.error(`Classification data in this browser could not be saved yet (${e.message}). It stays on this device and will be retried on the next visit.`); });
  }, [orders, items]);
  useEffect(() => {
    if (rescued.current.schedules) return;
    rescued.current.schedules = true;
    uploadStrandedSchedules().then(n => { if (n > 0) { toast.success(`Moved ${n} ${n === 1 ? 'schedule' : 'schedules'} from this browser to the server.`); void schedules.refetch(); } }).catch((e: Error) => { toast.error(`Schedules in this browser could not be moved to the server yet (${e.message}). They stay on this device and will be retried on the next visit.`); });
  }, [schedules]);

  const viewing = useMemo(() => items.find(w => String(w.id) === viewingId) ?? null, [items, viewingId]);
  const rows = useMemo(() => filterOrders(items, f), [items, f]);
  const visible = pageSlice(rows, page, PAGE_SIZE);
  // List-calm signature: filter/sort/page changes never animate; anything else
  // (background refresh, mutation) animates arrivals and departures.
  const listCalm = JSON.stringify([f, page]);
  const counts = useMemo(() => countByStatus(items), [items]);
  const filtered = isFiltered(f);
  const status = deriveDataStatus({ loaded: orders.loaded, loading: orders.loading, error: orders.error, errorStatus: orders.errorStatus, count: rows.length, transient: isTransientStatus(orders.errorStatus) });
  const tile = { loading: orders.loading && !orders.loaded, unavailable: !orders.loaded && !orders.loading };
  const clear = () => { setF(NO_FILTERS); setPage(1); };
  const chosen = useMemo(() => items.filter(w => selected.has(String(w.id))), [items, selected]);
  // Ids that no longer exist (after a delete or refetch) drop out of the live set;
  // filter changes never prune — hidden selections stay and are counted.
  const live = useMemo(() => pruneSelection(selected, items.map(w => String(w.id))), [selected, items]);
  const shownIds = useMemo(() => new Set(rows.map(w => String(w.id))), [rows]);
  const hiddenCount = countHiddenSelected(live, shownIds);
  const merge = (updated?: WorkOrder) => { if (updated) orders.setItems(prev => prev.map(w => (String(w.id) === String(updated.id) ? { ...w, ...updated } : w))); else void orders.refetch(); };
  // Bell deep link (?open=<id>): land on the work order.
  const [deepNotice, setDeepNotice] = useState<string | null>(null);
  useRecordDeepLink({
    records: items,
    ready: orders.loaded || !!orders.error,
    listFailed: !orders.loaded && !!orders.error,
    getId: w => w.id,
    fetchById: fetchWorkOrderById,
    merge: row => orders.setItems(prev => (prev.some(w => String(w.id) === String(row.id)) ? prev : [...prev, row])),
    onOpen: record => setViewingId(String(record.id)),
    onMissing: (id, reason) => setDeepNotice(reason === 'gone'
      ? `That work order (#${id}) no longer exists — it may have been deleted.`
      : `That work order (#${id}) could not be loaded — try again from the bell.`),
  });

  const remove = async (w: WorkOrder) => {
    await confirmDelete({ title: 'Delete this work order?', message: `${w.work_order_number}, ${w.equipment_info}. This cannot be undone.`, what: 'The work order', run: async () => { await deleteWorkOrder(w.id); setViewingId(null); }, done: 'Work order deleted.', after: () => orders.refetch() });
  };
  const removeMany = async () => {
    if (!await confirm({ title: `Delete ${chosen.length} work ${chosen.length === 1 ? 'order' : 'orders'}?`, message: 'This cannot be undone.', confirmLabel: `Delete ${chosen.length}`, destructive: true })) return;
    try {
      const result = await bulkDeleteWorkOrders({ ids: chosen.map(w => w.id) });
      const names = new Map(items.map(w => [String(w.id), w.work_order_number]));
      if (result.deleted.length) toast.success(`${result.deleted.length} deleted.`);
      if (result.failed.length) toast.error(`${result.failed.length} could not be deleted: ${result.failed.map(s => `${names.get(String(s.id)) ?? `#${s.id}`}: ${s.reason}`).join(' ')}`);
    } catch (e) {
      toast.error(`The work orders were not deleted: ${(e as Error).message}`);
    }
    setSelected(new Set());
    await orders.refetch();
  };

  const actionsOf = (w: WorkOrder) => (
    <span className="inline-flex gap-1">
      {isClosable(w) && <IconButton icon="check" size="sm" variant="ghost" label={`Close work order ${w.work_order_number}`} onClick={() => setClosing({ kind: 'single', order: w })} />}
      <IconButton icon="edit" size="sm" variant="ghost" label={`Edit work order ${w.work_order_number}`} onClick={() => setFormFor({ order: w })} />
    </span>
  );
  const badges = (w: WorkOrder) => { const s = statusMeta(w.status); return <><StatusBadge tone={s.tone}>{s.label}</StatusBadge>{isAwaitingSignoff(w) && <StatusBadge tone="info">Awaiting sign-off</StatusBadge>}{isOverdue(w) && <StatusBadge tone="danger">Overdue</StatusBadge>}</>; };
  const COLUMNS: Column<WorkOrder>[] = [
    { id: 'wo', header: 'Work order', sticky: true, cell: w => <div className="min-w-0"><p className="font-medium text-ink [overflow-wrap:anywhere]">{w.equipment_info}</p><p className="text-caption text-ink-muted tabular">{[`#${w.work_order_number}`, classificationLabel(w), w.trade || w.discipline].filter(Boolean).join(', ')}</p></div> },
    { id: 'status', header: 'Status', cell: w => <div className="flex flex-col items-start gap-1"><span className="flex flex-wrap gap-1">{badges(w)}</span><span className="text-caption text-ink-muted">{priorityMeta(w.priority).label} priority</span></div> },
    { id: 'who', header: 'Assigned', hideBelow: 'md', cell: w => <div><p>{w.allocated_to || w.artisan_name || <span className="text-ink-muted">Unassigned</span>}</p><p className="text-caption text-ink-muted">{w.to_department || 'No department'}</p></div> },
    { id: 'due', header: 'Due', hideBelow: 'md', cell: w => (w.due_date ? <span className={isOverdue(w) ? 'font-semibold text-danger tabular' : 'tabular'}>{fmtDate(w.due_date)}</span> : <span className="text-ink-muted">No deadline</span>) },
    { id: 'progress', header: 'Progress', cell: w => <div className="min-w-32"><Progress value={w.progress ?? 0} label={`${w.equipment_info} progress`} /></div> },
  ];
  const headerAction = tab === 'schedules'
    ? <><Button icon="upload" asChild><Link href="/maintenance/import?kind=schedules">Import</Link></Button>{canManage && <ZoomLink zoomId="maintenance:new-schedule" className="inline-block"><Button variant="primary" icon="plus" disabled={!schedules.loaded} onClick={() => setSchedFor({ schedule: null })}>New schedule</Button></ZoomLink>}</>
    : tab === 'orders' ? <ZoomLink zoomId="maintenance:new-order" className="inline-block"><Button variant="primary" icon="plus" disabled={!orders.loaded} onClick={() => setFormFor({ order: null })}>New work order</Button></ZoomLink> : null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Operations & Maintenance' }, { label: 'Work orders' }]}
        title="Maintenance"
        description={scope ? `Raise a job, follow it to completion, and plan the recurring ones. — showing ${scope} only.` : 'Raise a job, follow it to completion, and plan the recurring ones.'}
        actions={(
          <>
            {headerAction}
          </>
        )}
      />

      {deepNotice && (
        <Notice tone="warning" title={deepNotice} action={<Button size="sm" variant="ghost" aria-label="Dismiss notification message" onClick={() => setDeepNotice(null)}>Dismiss</Button>} />
      )}

      <MetricGrid compact>
        <MetricTile compact label="Work orders" value={counts.all} selected={tab === 'orders' && f.status === 'all'} onClick={() => { setTab('orders'); set({ status: 'all' }); }} {...tile} />
        <MetricTile compact label="Pending" tone={counts.pending ? 'warning' : 'default'} value={counts.pending} selected={tab === 'orders' && f.status === 'pending'} onClick={() => { setTab('orders'); set({ status: f.status === 'pending' ? 'all' : 'pending' }); }} {...tile} />
        <MetricTile compact label="In progress" value={counts['in-progress']} selected={tab === 'orders' && f.status === 'in-progress'} onClick={() => { setTab('orders'); set({ status: f.status === 'in-progress' ? 'all' : 'in-progress' }); }} {...tile} />
        <MetricTile compact label="Completed" tone="success" value={counts.completed} selected={tab === 'orders' && f.status === 'completed'} onClick={() => { setTab('orders'); set({ status: f.status === 'completed' ? 'all' : 'completed' }); }} {...tile} />
        <MetricTile compact label="Awaiting sign-off" tone={counts['sign-off'] ? 'warning' : 'default'} value={counts['sign-off']} selected={tab === 'orders' && f.status === 'sign-off'} onClick={() => { setTab('orders'); set({ status: f.status === 'sign-off' ? 'all' : 'sign-off' }); }} {...tile} />
        <MetricTile compact label="Not done" value={counts['not-done']} selected={tab === 'orders' && f.status === 'not-done'} onClick={() => { setTab('orders'); set({ status: f.status === 'not-done' ? 'all' : 'not-done' }); }} {...tile} />
        <MetricTile compact label="Overdue" tone={counts.overdue ? 'danger' : 'default'} value={counts.overdue} detail={`${counts['on-hold']} on hold`} selected={tab === 'orders' && f.status === 'overdue'} onClick={() => { setTab('orders'); set({ status: f.status === 'overdue' ? 'all' : 'overdue' }); }} {...tile} />
      </MetricGrid>

      <AttentionPanel overdueCount={counts.overdue} onShowOverdue={() => { setTab('orders'); set({ status: 'overdue' }); }} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Maintenance sections">
          <TabsTrigger value="orders" icon="wrench">Work orders</TabsTrigger>
          <TabsTrigger value="schedules" icon="clock" count={schedules.loaded ? schedules.items.filter(s => s.active).length : undefined}>Schedules</TabsTrigger>
          <TabsTrigger value="analytics" icon="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="guide" icon="help">Guide</TabsTrigger>
        </TabsList>

        <TabsContent value="orders" className="mt-4 flex flex-col gap-4">
          <Toolbar
            filtered={filtered}
            onClear={clear}
            trailing={(<>
              <Select aria-label="Order" className="w-36" value={f.sort} onValueChange={v => set({ sort: v as SortKey })} options={SORTS} />
              {tab === 'orders' && rows.length > 0 && <DownloadButton data={rows as unknown as Record<string, unknown>[]} columns={EXPORT_COLUMNS} filename={exportFilename('Work_Orders')} title="Work Orders" statusColumn="status" statusColor={(_v, row) => exportStatusColor(String(row.status))} />}
              <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
            </>)}
          >
            <SearchField value={f.search} onValueChange={search => set({ search })} placeholder="Search machine, artisan or WO number" wrapperClassName="min-w-48 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
          </Toolbar>
          <div role="group" aria-label="Filter by priority" className="flex flex-wrap items-center gap-1.5">
            <span className="font-sans text-caption text-ink-muted">Priority:</span>
            {(Object.keys(PRIORITY) as WorkOrderPriority[]).map(p => { const on = f.priorities.includes(p); return <Button key={p} size="sm" variant={on ? 'primary' : 'secondary'} aria-pressed={on} onClick={() => set({ priorities: on ? f.priorities.filter(x => x !== p) : [...f.priorities, p] })}>{PRIORITY[p].label}</Button>; })}
          </div>
          <BulkBar
            visible={live.size > 0}
              selectedCount={live.size}
              hiddenCount={hiddenCount}
              shownCount={rows.length}
              onSelectAllShown={() => setSelected(prev => new Set([...prev, ...rows.map(w => String(w.id))]))}
              onClear={() => setSelected(new Set())}
              actions={(
                <>
                  <Button size="sm" variant="primary" icon="check" disabled={chosen.every(w => bulkCloseRefusal(w))} onClick={() => setClosing({ kind: 'bulk', orders: chosen })}>Mark done</Button>
                  {canManage && <Button size="sm" variant="danger" icon="delete" onClick={removeMany}>Delete selected</Button>}
                </>
              )}
            />
          <DataRegion
            status={status} subject="work orders" error={orders.error} onRetry={() => orders.refetch()}
            empty={filtered
              ? <EmptyState icon="search" title="No work orders match" description="Try fewer filters or a different search." action={<Button onClick={clear}>Clear filters</Button>} />
              : scope ? <EmptyState icon="wrench" title={`No ${scope} work orders yet`} description="Raise the first one." action={<ZoomLink zoomId="maintenance:new-order" className="inline-block"><Button variant="primary" icon="plus" onClick={() => setFormFor({ order: null })}>New work order</Button></ZoomLink>} /> : <EmptyState icon="wrench" title="No work orders yet" description="Raise the first one." action={<ZoomLink zoomId="maintenance:new-order" className="inline-block"><Button variant="primary" icon="plus" onClick={() => setFormFor({ order: null })}>New work order</Button></ZoomLink>} />}
          >
            <p className="font-sans text-caption text-ink-muted">{rows.length} {rows.length === 1 ? 'work order' : 'work orders'}{rows.length !== items.length ? ` of ${items.length}` : ''}<UpdatedCaption at={orders.updatedAt} /></p>
            {view === 'cards' ? (
              <MotionList as="ul" calmKey={listCalm} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Work orders">
                {visible.map(w => {
                  const p = priorityMeta(w.priority);
                  return (
                    <MotionListItem as="li" key={String(w.id)} className="relative">
                      <ZoomLink zoomId={`maintenance:order:${w.id}`}>
                      <RecordCard
                        eyebrow={`#${w.work_order_number}`} title={w.equipment_info} subtitle={w.job_request_details || undefined} openLabel={`Open work order ${w.work_order_number}, ${w.equipment_info}`} onOpen={() => setViewingId(String(w.id))}
                        selectable selected={selected.has(String(w.id))} onSelectedChange={() => setSelected(prev => toggleOne(String(w.id), prev))} selectLabel={`Select work order ${w.work_order_number}`}
                        status={badges(w)}
                        facts={[{ label: 'Assigned', value: w.allocated_to || w.artisan_name || 'Unassigned' }, { label: 'Priority', value: p.label }, ...(w.due_date ? [{ label: 'Due', value: <span className={isOverdue(w) ? 'font-semibold text-danger' : ''}>{fmtDate(w.due_date)}</span> }] : []), ...(classificationLabel(w) ? [{ label: 'Class', value: classificationLabel(w) }] : [])]}
                        meta={<div className="w-full min-w-40"><Progress value={w.progress ?? 0} label={`${w.equipment_info} progress`} /></div>}
                        action={actionsOf(w)}
                      />
                      </ZoomLink>
                    </MotionListItem>
                  );
                })}
              </MotionList>
            ) : (
              <DataTable caption="Work orders" rows={visible} columns={COLUMNS} getRowId={w => String(w.id)} selected={selected} onSelectedChange={setSelected} onRowActivate={w => setViewingId(String(w.id))} rowZoomId={w => `maintenance:order:${w.id}`} rowActions={actionsOf} stillKey={listCalm} />
            )}
            {rows.length > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />}
          </DataRegion>
        </TabsContent>

        <TabsContent value="schedules" className="mt-4">
          <SchedulesView list={schedules} orders={items} onEdit={s => setSchedFor({ schedule: s })} onNew={() => setSchedFor({ schedule: null })} onRaised={() => void orders.refetch()} canManage={canManage} />
        </TabsContent>

        <TabsContent value="guide" className="mt-4">
          <GuideView canManage={canManage} />
        </TabsContent>

        <TabsContent value="analytics" className="mt-4">
          {orders.loaded
            ? <AnalyticsView orders={items} onOpen={id => setViewingId(String(id))} />
            : (orders.error ? <p className="font-sans text-body-sm text-ink-muted">The work orders could not be loaded; see the Work orders tab.</p> : <LoadingPulse compact label="Loading work orders" />)}
        </TabsContent>
      </Tabs>

      <WorkOrderDetail order={viewing} onClose={() => setViewingId(null)} onEdit={w => { setViewingId(null); setFormFor({ order: w }); }} onDelete={remove} onSaved={merge} onDone={w => setClosing({ kind: 'single', order: w })} canManage={canManage} />
      <QuickCloseDialog
        request={closing} onOpenChange={o => { if (!o) setClosing(null); }} onStale={() => void orders.refetch()}
        onClosed={updated => { merge(updated); setClosing(null); }}
        onBulkClosed={result => {
          const names = new Map(items.map(w => [String(w.id), w.work_order_number]));
          if (result.closed.length) toast.success(`${result.closed.length} ${result.closed.length === 1 ? 'work order' : 'work orders'} closed.`);
          if (result.skipped.length) toast.warning(`${result.skipped.length} not closed: ${result.skipped.map(s => `${names.get(String(s.id)) ?? `#${s.id}`}: ${s.reason}`).join(' ')}`);
          setSelected(new Set()); setClosing(null); void orders.refetch();
        }}
      />
      <WorkOrderForm open={!!formFor} order={formFor?.order ?? null} allOrders={items} onOpenChange={o => { if (!o) setFormFor(null); }} onChanged={merge} />
      <ScheduleForm open={!!schedFor} schedule={schedFor?.schedule ?? null} onOpenChange={o => { if (!o) setSchedFor(null); }} onSaved={() => void schedules.refetch()} />
    </div>
  );
}

export default function MaintenancePage() {
  return <AppShell migrated><Suspense fallback={null}><MaintenanceContent /></Suspense></AppShell>;
}