// app/cmms/scheduled-work-orders/page.tsx -- planned preventive work orders
// (eMaint scheduled WOs). Each template names its interval; the asset is
// matched from the description wording, and assignments booked to the same
// wording show in the detail.
'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useCmmsList } from '@/components/cmms/useCmmsList';
import { DownloadXlsxButton } from '@/components/cmms/DownloadXlsxButton';
import { AssetPicker } from '@/components/cmms/pickers';
import {
  Button, DataRegion, DataTable, Drawer, EmptyState, Fact, FactList, FactSection,
  Field, FilterField, FormDialog, Input, MetricGrid, MetricTile, MotionList,
  MotionListItem, PageHeader, Pagination, RecordCard, RowActions, SearchField,
  Select, StatusBadge, Toolbar, UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE,
  ZoomLink, deriveDataStatus, isTransientStatus, useViewPreference, type Column,
} from '@/components/ui-system';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';
import {
  cmmsSummary, createScheduledWorkOrder, deleteScheduledWorkOrder, getScheduledWorkOrder,
  listScheduledWorkOrders, updateScheduledWorkOrder,
  type CmmsScheduledDetail, type CmmsScheduledWo,
  exportScheduledWorkOrdersXlsx,
} from '@/lib/cmms';

const ALL = 'all';
const PAGE_SIZES = [25, 50, 100].map(n => ({ value: String(n), label: `${n} per page` }));
const INTERVALS = ['Day', 'Week', 'Month', 'Custom'];
const MATCHED_OPTIONS = [
  { value: ALL, label: 'All' },
  { value: 'true', label: 'Asset matched' },
  { value: 'false', label: 'No asset matched' },
];

const yn = (v: boolean | null | undefined) => (v === null || v === undefined ? 'Not recorded' : v ? 'Yes' : 'No');

function intervalText(wo: CmmsScheduledWo): string {
  if (!wo.schedule_interval) return 'No interval recorded';
  const amount = wo.schedule_interval_amount?.trim();
  if (wo.schedule_interval === 'Custom') return amount ? `Custom (every ${amount})` : 'Custom';
  return amount && amount !== '1' ? `Every ${amount} ${wo.schedule_interval}s` : `Every ${wo.schedule_interval.toLowerCase()}`;
}

function EnabledTag({ wo }: { wo: CmmsScheduledWo }) {
  return wo.enabled
    ? <StatusBadge tone="success" icon="active">Enabled</StatusBadge>
    : <StatusBadge tone="neutral" icon="inactive">Disabled</StatusBadge>;
}

interface SwoForm {
  emaint_number: string;
  description: string;
  task_text: string;
  type_code: string;
  enabled: string;
  schedule_interval: string;
  schedule_interval_amount: string;
  asset_id: string;
  has_projections: string;
  projection_length: string;
  projection_interval: string;
  suppression_days: string;
  populate_children_assets: string;
  copy_custom_fields: string;
  is_shadow: string;
  lead_time: string;
  align_based_on: string;
  start_time: string;
}

const blankForm = (): SwoForm => ({
  emaint_number: '', description: '', task_text: '', type_code: 'P', enabled: 'yes',
  schedule_interval: '', schedule_interval_amount: '', asset_id: '',
  has_projections: '', projection_length: '', projection_interval: '', suppression_days: '',
  populate_children_assets: '', copy_custom_fields: '', is_shadow: '',
  lead_time: '', align_based_on: '', start_time: '',
});

function formFromItem(item: CmmsScheduledWo): SwoForm {
  const s = (v: string | null | undefined) => v ?? '';
  const b = (v: boolean | null | undefined) => (v === null || v === undefined ? '' : v ? 'yes' : 'no');
  return {
    emaint_number: String(item.emaint_number), description: item.description,
    task_text: s(item.task_text), type_code: s(item.type_code),
    enabled: b(item.enabled) || 'yes',
    schedule_interval: s(item.schedule_interval),
    schedule_interval_amount: s(item.schedule_interval_amount),
    asset_id: item.asset_id === null ? '' : String(item.asset_id),
    has_projections: b(item.has_projections), projection_length: s(item.projection_length),
    projection_interval: s(item.projection_interval), suppression_days: s(item.suppression_days),
    populate_children_assets: b(item.populate_children_assets),
    copy_custom_fields: b(item.copy_custom_fields), is_shadow: b(item.is_shadow),
    lead_time: s(item.lead_time), align_based_on: s(item.align_based_on), start_time: s(item.start_time),
  };
}

function ScheduledWoFormDialog({ open, item, onOpenChange, onSave }: {
  open: boolean;
  item: CmmsScheduledWo | null;
  onOpenChange: (open: boolean) => void;
  onSave: (id: number | null, body: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState<SwoForm>(blankForm);
  const [touched, setTouched] = useState(false);
  useResetOnOpen(dialogKey(open, item?.id), () => {
    setTouched(false);
    setForm(item ? formFromItem(item) : blankForm());
  });
  const set = (patch: Partial<SwoForm>) => setForm(f => ({ ...f, ...patch }));
  const text = (k: keyof SwoForm, placeholder?: string) => (
    <Input value={form[k]} onChange={e => set({ [k]: e.target.value } as Partial<SwoForm>)} placeholder={placeholder} />
  );
  const yesNo = (k: keyof SwoForm, label: string) => (
    <Field label={label} optional>
      <Select aria-label={label} value={form[k] || '__none__'}
        onValueChange={v => set({ [k]: v === '__none__' ? '' : v } as Partial<SwoForm>)}
        options={[{ value: '__none__', label: 'Not set' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
    </Field>
  );
  const missingNumber = !form.emaint_number.trim();
  const missingDescription = !form.description.trim();

  const submit = async () => {
    setTouched(true);
    if (missingNumber || missingDescription) return false;
    const optional = (v: string) => (v.trim() === '' ? null : v.trim());
    const flag = (v: string) => (v === '' ? null : v === 'yes');
    await onSave(item?.id ?? null, {
      emaint_number: Number(form.emaint_number),
      description: form.description.trim(),
      task_text: optional(form.task_text),
      type_code: optional(form.type_code),
      enabled: form.enabled === 'yes',
      schedule_interval: optional(form.schedule_interval),
      schedule_interval_amount: optional(form.schedule_interval_amount),
      asset_id: form.asset_id === '' ? null : Number(form.asset_id),
      has_projections: flag(form.has_projections),
      projection_length: optional(form.projection_length),
      projection_interval: optional(form.projection_interval),
      suppression_days: optional(form.suppression_days),
      populate_children_assets: flag(form.populate_children_assets),
      copy_custom_fields: flag(form.copy_custom_fields),
      is_shadow: flag(form.is_shadow),
      lead_time: optional(form.lead_time),
      align_based_on: optional(form.align_based_on),
      start_time: optional(form.start_time),
    });
    toast.success(item ? 'Scheduled work order updated.' : 'Scheduled work order added.');
  };

  return (
    <FormDialog
      open={open} onOpenChange={onOpenChange}
      title={item ? 'Edit scheduled work order' : 'Add scheduled work order'}
      description={item ? `eMaint ${item.emaint_number}` : 'The eMaint number and description are required.'}
      submitLabel={item ? 'Update work order' : 'Add work order'}
      onSubmit={submit} size="lg" zoomId={item ? undefined : 'cmms-swo:new'}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="eMaint number" required error={touched && missingNumber ? 'Enter the eMaint number.' : undefined}>
          <Input type="number" inputMode="numeric" value={form.emaint_number} onChange={e => set({ emaint_number: e.target.value })} />
        </Field>
        <Field label="Enabled" optional>
          <Select aria-label="Enabled" value={form.enabled} onValueChange={v => set({ enabled: v })}
            options={[{ value: 'yes', label: 'Enabled' }, { value: 'no', label: 'Disabled' }]} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Description" required error={touched && missingDescription ? 'Enter the description.' : undefined}>{text('description', 'Southwell Winder - Weekly PM')}</Field>
        </div>
        <Field label="Task" optional>{text('task_text')}</Field>
        <Field label="Type" optional>{text('type_code', 'P')}</Field>
        <Field label="Schedule interval" optional>
          <Select aria-label="Schedule interval" value={form.schedule_interval || '__none__'}
            onValueChange={v => set({ schedule_interval: v === '__none__' ? '' : v })}
            options={[{ value: '__none__', label: 'Not set' }, ...INTERVALS.map(v => ({ value: v, label: v }))]} />
        </Field>
        <Field label="Interval amount" optional>{text('schedule_interval_amount', '1')}</Field>
        <div className="sm:col-span-2">
          <Field label="Asset" optional>
            <AssetPicker
              value={form.asset_id} onValueChange={v => set({ asset_id: v })}
              placeholder="Search assets (optional)"
              initialOption={item?.asset_id ? { value: String(item.asset_id), label: item.asset_text || 'Linked asset' } : undefined}
            />
          </Field>
        </div>
        {yesNo('has_projections', 'Has projections')}
        <Field label="Projection length" optional>{text('projection_length', '30')}</Field>
        <Field label="Projection interval" optional>{text('projection_interval', 'd')}</Field>
        <Field label="Suppression days" optional>{text('suppression_days', '1')}</Field>
        {yesNo('populate_children_assets', 'Populate child assets')}
        {yesNo('copy_custom_fields', 'Copy custom fields')}
        {yesNo('is_shadow', 'Is shadow')}
        <Field label="Lead time" optional>{text('lead_time')}</Field>
        <Field label="Align next work order based on" optional>{text('align_based_on')}</Field>
        <div className="sm:col-span-2">
          <Field label="Start time" optional>{text('start_time')}</Field>
        </div>
      </div>
    </FormDialog>
  );
}

function ScheduledDetailDrawer({ swoId, onClose, onEdit, onDelete }: {
  swoId: number | null;
  onClose: () => void;
  onEdit: (wo: CmmsScheduledWo) => void;
  onDelete: (wo: CmmsScheduledWo) => void;
}) {
  const [loaded, setLoaded] = useState<{ forId: number; detail: CmmsScheduledDetail } | null>(null);
  const [failed, setFailed] = useState<{ forId: number; message: string } | null>(null);

  useEffect(() => {
    if (swoId === null) return;
    let live = true;
    void getScheduledWorkOrder(swoId)
      .then(d => { if (live) setLoaded({ forId: swoId, detail: d }); })
      .catch(e => { if (live) setFailed({ forId: swoId, message: e instanceof Error ? e.message : 'The scheduled work order could not be loaded.' }); });
    return () => { live = false; };
  }, [swoId]);

  const detail = loaded?.forId === swoId ? loaded.detail : null;
  const loadError = failed?.forId === swoId ? failed.message : null;
  const wo = detail?.scheduled_work_order ?? null;

  return (
    <Drawer
      open={swoId !== null} onOpenChange={o => { if (!o) onClose(); }}
      title={wo?.description ?? 'Scheduled work order'}
      description={wo ? `eMaint ${wo.emaint_number}` : undefined}
      footer={wo ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" icon="close" onClick={onClose}>Close</Button>
          <span className="flex-1" />
          <Button variant="danger" icon="delete" onClick={() => onDelete(wo)}>Delete</Button>
          <Button variant="primary" icon="edit" onClick={() => onEdit(wo)}>Edit</Button>
        </div>
      ) : undefined}
    >
      {loadError ? (
        <p className="font-sans text-body text-danger">{loadError}</p>
      ) : !detail ? (
        <p className="font-sans text-body-sm text-ink-muted">Loading the scheduled work order…</p>
      ) : wo && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <EnabledTag wo={wo} />
            {wo.schedule_interval && <StatusBadge tone="neutral" icon="calendar">{intervalText(wo)}</StatusBadge>}
          </div>
          <FactList columns={3}>
            <Fact label="Description">{wo.description}</Fact>
            <Fact label="Task">{wo.task_text}</Fact>
            <Fact label="Type">{wo.type_code}</Fact>
            <Fact label="Interval">{intervalText(wo)}</Fact>
            <Fact label="Has projections">{yn(wo.has_projections)}</Fact>
            <Fact label="Projection">{[wo.projection_length, wo.projection_interval].filter(Boolean).join(' ')}</Fact>
            <Fact label="Suppression days">{wo.suppression_days}</Fact>
            <Fact label="Populate child assets">{yn(wo.populate_children_assets)}</Fact>
            <Fact label="Copy custom fields">{yn(wo.copy_custom_fields)}</Fact>
            <Fact label="Shadow">{yn(wo.is_shadow)}</Fact>
            <Fact label="Lead time">{wo.lead_time}</Fact>
            <Fact label="Align based on">{wo.align_based_on}</Fact>
          </FactList>

          <FactSection title="Asset">
            {detail.asset ? (
              <>
                <p className="font-sans text-body text-ink">
                  {detail.asset.description} <span className="font-mono text-caption text-ink-muted">{detail.asset.asset_code}</span>
                </p>
                <p className="mt-1">
                  <Link className="font-sans text-body-sm text-action underline underline-offset-2" href={`/cmms/assets?asset=${detail.asset.id}`}>
                    Open the CMMS asset
                  </Link>
                </p>
              </>
            ) : (
              <p className="font-sans text-body-sm text-ink-muted">No asset matched from the description yet. Edit this work order to link one.</p>
            )}
          </FactSection>

          <FactSection title="Assignments for this work">
            {detail.assignments.length === 0 ? (
              <p className="font-sans text-body-sm text-ink-muted">No assignments use this wording yet.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {detail.assignments.map(a => (
                  <li key={a.id} className="font-sans text-body text-ink">
                    <Link className="underline-offset-2 hover:underline" href={`/cmms/assignments?assignment=${a.id}`}>
                      {a.work_order_text || `Assignment ${a.assignment_number}`}
                    </Link>
                    <span className="text-ink-muted"> — {a.assignment_status || 'Status not recorded'}</span>
                  </li>
                ))}
              </ul>
            )}
          </FactSection>
        </div>
      )}
    </Drawer>
  );
}

function ScheduledContent() {
  const confirmDelete = useConfirmDelete();
  const query = useSearchParams();
  const [search, setSearch] = useState(() => query.get('q') ?? '');
  const [interval, setInterval] = useState(ALL);
  const [matched, setMatched] = useState(ALL);
  const [assetId, setAssetId] = useState<number | null>(() => {
    const id = Number(query.get('asset_id'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [view, setView] = useViewPreference('cmms-scheduled-work-orders', VIEW_CARDS_TABLE);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CmmsScheduledWo | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(() => {
    const id = Number(query.get('swo'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [summaryTotal, setSummaryTotal] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    void cmmsSummary().then(s => { if (live) setSummaryTotal(s.scheduled_work_orders); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const params = useMemo(() => ({
    q: search,
    schedule_interval: interval === ALL ? undefined : interval,
    matched: matched === ALL ? undefined : matched,
    asset_id: assetId ?? undefined,
    page,
    page_size: pageSize,
  }), [search, interval, matched, assetId, page, pageSize]);
  const list = useCmmsList<CmmsScheduledWo>(
    useCallback(signal => listScheduledWorkOrders(params, signal), [params]),
    JSON.stringify(params),
  );

  const linked = assetId !== null;
  const hasFilters = search !== '' || interval !== ALL || matched !== ALL || linked;
  const clear = () => { setSearch(''); setInterval(ALL); setMatched(ALL); setAssetId(null); setPage(1); };
  const dataStatus = deriveDataStatus({
    loaded: list.loaded, loading: list.loading,
    error: list.error, errorStatus: list.errorStatus,
    count: list.total, transient: isTransientStatus(list.errorStatus),
  });

  const openForm = (item: CmmsScheduledWo | null) => { setViewingId(null); setEditing(item); setFormOpen(true); };
  const save = async (id: number | null, body: Record<string, unknown>) => {
    try {
      if (id === null) await createScheduledWorkOrder(body);
      else await updateScheduledWorkOrder(id, body);
    } catch (e) {
      throw new Error(`The scheduled work order was not saved: ${(e as Error).message}`);
    }
    await list.refetch();
  };
  const remove = (item: CmmsScheduledWo) => {
    void confirmDelete({
      title: `Delete ${item.description}?`,
      message: 'The scheduled work order template leaves the register.',
      what: item.description,
      run: async () => { await deleteScheduledWorkOrder(item.id); setViewingId(null); },
      done: 'Scheduled work order deleted.',
      after: () => list.refetch(),
    });
  };

  const COLUMNS: Column<CmmsScheduledWo>[] = [
    {
      id: 'description', header: 'Work order', sortable: true, sticky: true,
      cell: w => (<div><p className="font-medium text-ink">{w.description}</p><p className="font-mono text-caption text-ink-muted">eMaint {w.emaint_number}</p></div>),
    },
    { id: 'schedule_interval', header: 'Interval', hideBelow: 'md', cell: w => intervalText(w) },
    { id: 'asset_text', header: 'Asset', hideBelow: 'lg', cell: w => w.asset_text || <span className="text-ink-muted">Not matched</span> },
    { id: 'enabled', header: 'Enabled', cell: w => <EnabledTag wo={w} /> },
  ];

  const calmKey = JSON.stringify([params]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Scheduled Work Orders"
        description="Planned preventive work and how often it repeats. Assets and assignments link in from here."
        actions={(
          <ZoomLink zoomId="cmms-swo:new" className="inline-block">
            <Button variant="primary" icon="plus" disabled={!list.loaded} onClick={() => openForm(null)}>Add work order</Button>
          </ZoomLink>
        )}
      />

      <MetricGrid compact>
        <MetricTile compact label="Scheduled work orders" value={summaryTotal ?? list.total} />
        <MetricTile compact label="Showing" value={list.total} />
      </MetricGrid>

      <Toolbar
        filtered={hasFilters} onClear={clear}
        activeCount={[interval !== ALL, matched !== ALL, linked].filter(Boolean).length}
        trailing={(
          <>
            <DownloadXlsxButton filenameBase="CMMS Scheduled Work Orders" noun="scheduled work orders" count={list.total} disabled={!list.loaded} load={() => exportScheduledWorkOrdersXlsx(params)} />
            <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
          </>
        )}
        moreFilters={(
          <>
            <FilterField label="Interval"><Select aria-label="Filter by interval" value={interval} onValueChange={v => { setInterval(v); setPage(1); }} options={[{ value: ALL, label: 'All intervals' }, ...INTERVALS.map(v => ({ value: v, label: v }))]} /></FilterField>
            <FilterField label="Asset"><Select aria-label="Filter by asset match" value={matched} onValueChange={v => { setMatched(v); setPage(1); }} options={MATCHED_OPTIONS} /></FilterField>
          </>
        )}
      >
        <SearchField value={search} onValueChange={v => { setSearch(v); setPage(1); }} placeholder="Search description or task" wrapperClassName="min-w-56 max-w-md flex-1 max-md:max-w-none max-md:basis-full" />
      </Toolbar>

      <DataRegion
        status={dataStatus} subject="Scheduled work orders" error={list.error} onRetry={() => list.refetch()}
        empty={hasFilters
          ? <EmptyState icon="search" title="No scheduled work orders match" description="Try a different search or filter." action={<Button onClick={clear}>Clear filters</Button>} />
          : <EmptyState icon="task" title="No scheduled work orders yet" description="Add the first planned work order." action={<ZoomLink zoomId="cmms-swo:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openForm(null)}>Add work order</Button></ZoomLink>} />}
      >
        <p className="font-sans text-caption text-ink-muted">{list.total} scheduled work orders{hasFilters ? ' (filtered)' : ''}<UpdatedCaption at={list.updatedAt} /></p>
        {view === 'cards' ? (
          <MotionList calmKey={calmKey} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.items.map(w => (
              <MotionListItem key={w.id}>
                <ZoomLink zoomId={`cmms-swo:rec:${w.id}`}>
                  <RecordCard
                    eyebrow={<span className="font-mono">eMaint {w.emaint_number}</span>}
                    title={w.description}
                    status={<EnabledTag wo={w} />}
                    facts={[
                      { label: 'Interval', value: intervalText(w) },
                      { label: 'Asset', value: w.asset_text || 'Not matched' },
                      { label: 'Type', value: w.type_code || 'Not recorded' },
                    ]}
                    action={<RowActions subject={w.description} onEdit={() => openForm(w)} onDelete={() => remove(w)} />}
                    onOpen={() => setViewingId(w.id)} openLabel={`View ${w.description}`}
                  />
                </ZoomLink>
              </MotionListItem>
            ))}
          </MotionList>
        ) : (
          <DataTable
            caption="Scheduled work orders" rows={list.items} columns={COLUMNS} getRowId={w => String(w.id)}
            stillKey={calmKey}
            onRowActivate={w => setViewingId(w.id)}
            rowActions={w => <RowActions subject={w.description} onEdit={() => openForm(w)} onDelete={() => remove(w)} />}
          />
        )}
        {list.total > pageSize && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Pagination page={page} pageSize={pageSize} total={list.total} onPageChange={setPage} className="min-w-0 flex-1" />
            <Select className="w-36" aria-label="Items per page" value={String(pageSize)} onValueChange={v => { setPageSize(Number(v)); setPage(1); }} options={PAGE_SIZES} />
          </div>
        )}
      </DataRegion>

      <ScheduledDetailDrawer
        swoId={viewingId}
        onClose={() => setViewingId(null)}
        onEdit={w => openForm(w)}
        onDelete={w => remove(w)}
      />
      <ScheduledWoFormDialog
        open={formOpen} item={editing}
        onOpenChange={o => { setFormOpen(o); if (!o) setEditing(null); }}
        onSave={save}
      />
    </div>
  );
}

export default function CmmsScheduledWorkOrdersPage() {
  return (
    <AppShell migrated>
      <Suspense fallback={null}><ScheduledContent /></Suspense>
    </AppShell>
  );
}
