// app/cmms/assets/page.tsx -- the CMMS asset register: eMaint assets, paged and
// searched server-side, with fitted parts, child assets and assignments in the
// detail drawer. Links to the live Equipment register when an asset is matched.
'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useCmmsList } from '@/components/cmms/useCmmsList';
import { DownloadXlsxButton } from '@/components/cmms/DownloadXlsxButton';
import { PartPicker } from '@/components/cmms/pickers';
import {
  Button, DataRegion, DataTable, Drawer, EmptyState, Fact, FactList, FactSection,
  Field, FilterField, FormDialog, Input, MetricGrid, MetricTile, MotionList,
  MotionListItem, PageHeader, Pagination, RecordCard, RowActions, SearchField,
  Select, StatusBadge, Toolbar, UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE,
  ZoomLink, deriveDataStatus, isTransientStatus, useViewPreference,
  type Column, type IconMeaning, type SortState, type Tone,
} from '@/components/ui-system';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';
import {
  cmmsFilters, cmmsSummary, createAsset, deleteAsset, fitPart, getAsset, listAssets, removeAssetPart, updateAsset,
  type CmmsAsset, type CmmsAssetDetail, type CmmsFilters,
  exportAssetsXlsx,
} from '@/lib/cmms';

const ALL = 'all';
const PAGE_SIZES = [25, 50, 100].map(n => ({ value: String(n), label: `${n} per page` }));

const STATUS_STYLE: Record<string, { tone: Tone; icon: IconMeaning }> = {
  Available: { tone: 'success', icon: 'active' },
  'Out of Service': { tone: 'danger', icon: 'breakdown' },
  'Under Maintenance': { tone: 'warning', icon: 'maintenance' },
};

function StatusTag({ asset }: { asset: CmmsAsset }) {
  const style = asset.available_status ? STATUS_STYLE[asset.available_status] : undefined;
  return (
    <StatusBadge tone={style?.tone ?? 'neutral'} icon={style?.icon ?? 'pending'}>
      {asset.available_status || 'Not recorded'}
    </StatusBadge>
  );
}

interface AssetForm {
  asset_code: string;
  description: string;
  emaint_number: string;
  asset_type: string;
  manufacturer: string;
  model_number: string;
  criticality: string;
  department: string;
  parent_asset_text: string;
  process_area: string;
  available_status: string;
  available_for_service: string;
  planned_production_time: string;
  drive_size: string;
  equipment_id: string;
}

const blankForm = (): AssetForm => ({
  asset_code: '', description: '', emaint_number: '', asset_type: '', manufacturer: '',
  model_number: '', criticality: '', department: '', parent_asset_text: '',
  process_area: '', available_status: '', available_for_service: '',
  planned_production_time: '', drive_size: '', equipment_id: '',
});

function formFromItem(item: CmmsAsset): AssetForm {
  const s = (v: string | number | boolean | null | undefined) => (v === null || v === undefined ? '' : String(v));
  return {
    asset_code: item.asset_code, description: item.description,
    emaint_number: s(item.emaint_number), asset_type: s(item.asset_type),
    manufacturer: s(item.manufacturer), model_number: s(item.model_number),
    criticality: s(item.criticality), department: s(item.department),
    parent_asset_text: s(item.parent_asset_text), process_area: s(item.process_area),
    available_status: s(item.available_status),
    available_for_service: item.available_for_service === null ? '' : item.available_for_service ? 'yes' : 'no',
    planned_production_time: s(item.planned_production_time), drive_size: s(item.drive_size),
    equipment_id: s(item.equipment_id),
  };
}

function AssetFormDialog({ open, item, onOpenChange, onSave }: {
  open: boolean;
  item: CmmsAsset | null;
  onOpenChange: (open: boolean) => void;
  onSave: (id: number | null, body: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState<AssetForm>(blankForm);
  const [touched, setTouched] = useState(false);
  useResetOnOpen(dialogKey(open, item?.id), () => {
    setTouched(false);
    setForm(item ? formFromItem(item) : blankForm());
  });
  const set = (patch: Partial<AssetForm>) => setForm(f => ({ ...f, ...patch }));
  const text = (k: keyof AssetForm, placeholder?: string) => (
    <Input value={form[k]} onChange={e => set({ [k]: e.target.value } as Partial<AssetForm>)} placeholder={placeholder} />
  );
  const missingCode = !form.asset_code.trim();
  const missingDescription = !form.description.trim();

  const submit = async () => {
    setTouched(true);
    if (missingCode || missingDescription) return false;
    const num = (v: string) => (v.trim() === '' ? null : Number(v));
    const optional = (v: string) => (v.trim() === '' ? null : v.trim());
    await onSave(item?.id ?? null, {
      asset_code: form.asset_code.trim(),
      description: form.description.trim(),
      emaint_number: num(form.emaint_number),
      asset_type: optional(form.asset_type),
      manufacturer: optional(form.manufacturer),
      model_number: optional(form.model_number),
      criticality: optional(form.criticality),
      department: optional(form.department),
      parent_asset_text: optional(form.parent_asset_text),
      process_area: optional(form.process_area),
      available_status: optional(form.available_status),
      available_for_service: form.available_for_service === '' ? null : form.available_for_service === 'yes',
      planned_production_time: optional(form.planned_production_time),
      drive_size: optional(form.drive_size),
      equipment_id: optional(form.equipment_id),
    });
    toast.success(item ? 'CMMS asset updated.' : 'CMMS asset added.');
  };

  return (
    <FormDialog
      open={open} onOpenChange={onOpenChange}
      title={item ? 'Edit CMMS asset' : 'Add CMMS asset'}
      description={item ? item.asset_code : 'The Asset ID and description are required.'}
      submitLabel={item ? 'Update asset' : 'Add asset'}
      onSubmit={submit} size="xl" zoomId={item ? undefined : 'cmms-assets:new'}
    >
      <div className="flex flex-col gap-5">
        <section aria-labelledby="cmms-asset-basic" className="flex flex-col gap-3">
          <h3 id="cmms-asset-basic" className="border-b border-line pb-1.5 font-display text-section font-semibold text-ink">Asset</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Asset ID" required error={touched && missingCode ? 'Enter the Asset ID.' : undefined}>{text('asset_code', 'D-PP-44-CRU-001')}</Field>
            <Field label="Description" required error={touched && missingDescription ? 'Enter the description.' : undefined}>{text('description', 'Primary crusher')}</Field>
            <Field label="eMaint number" optional><Input type="number" inputMode="numeric" value={form.emaint_number} onChange={e => set({ emaint_number: e.target.value })} placeholder="901" /></Field>
            <Field label="Asset type" optional>{text('asset_type', 'CRU')}</Field>
            <Field label="Manufacturer" optional>{text('manufacturer', 'SINOTRUCK')}</Field>
            <Field label="Model number" optional>{text('model_number')}</Field>
            <Field label="Criticality" optional>{text('criticality', '3')}</Field>
            <Field label="Department" optional>{text('department', 'Engineering')}</Field>
            <Field label="Parent asset" optional>{text('parent_asset_text', 'Lobe Shaft Winder')}</Field>
            <Field label="Process area" optional>{text('process_area', '44')}</Field>
            <Field label="Available status" optional>{text('available_status', 'Available')}</Field>
            <Field label="Available for service" optional>
              <Select aria-label="Available for service" value={form.available_for_service || '__none__'}
                onValueChange={v => set({ available_for_service: v === '__none__' ? '' : v })}
                options={[{ value: '__none__', label: 'Not set' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
            </Field>
            <Field label="Planned production time" optional>{text('planned_production_time', '24')}</Field>
            <Field label="Drive size" optional>{text('drive_size', 'TB')}</Field>
            <Field label="Linked Equipment ID" optional>{text('equipment_id', 'EQ-001')}</Field>
          </div>
        </section>
      </div>
    </FormDialog>
  );
}

function FitPartDialog({ open, asset, onOpenChange, onFitted }: {
  open: boolean;
  asset: CmmsAsset | null;
  onOpenChange: (open: boolean) => void;
  onFitted: () => void;
}) {
  const [partId, setPartId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [note, setNote] = useState('');
  useResetOnOpen(dialogKey(open, asset?.id), () => {
    setPartId(''); setQuantity('1'); setNote('');
  });
  const submit = async () => {
    if (!asset || !partId) return false;
    await fitPart(asset.id, {
      part_id: Number(partId),
      quantity: Number(quantity) || 1,
      note: note.trim() || null,
    });
    toast.success('Part fitted to this asset.');
    onFitted();
  };
  return (
    <FormDialog
      open={open} onOpenChange={onOpenChange} title="Fit a part"
      description={asset ? `Add a catalogue part to ${asset.description}.` : ''}
      submitLabel="Fit part" onSubmit={submit} size="md"
    >
      <div className="flex flex-col gap-4">
        <Field label="Part" required>
          <PartPicker value={partId} onValueChange={setPartId} placeholder="Search part number or description" />
        </Field>
        <Field label="Quantity" optional>
          <Input type="number" inputMode="decimal" min="0" step="0.01" value={quantity} onChange={e => setQuantity(e.target.value)} />
        </Field>
        <Field label="Note" optional>
          <Input value={note} onChange={e => setNote(e.target.value)} placeholder="Wear set, side, position" />
        </Field>
      </div>
    </FormDialog>
  );
}

function AssetDetailDrawer({ assetId, onClose, onSwitch, onEdit, onDelete, onChanged }: {
  assetId: number | null;
  onClose: () => void;
  onSwitch: (id: number) => void;
  onEdit: (asset: CmmsAsset) => void;
  onDelete: (asset: CmmsAsset) => void;
  onChanged: () => void;
}) {
  const [loaded, setLoaded] = useState<{ forId: number; detail: CmmsAssetDetail } | null>(null);
  const [failed, setFailed] = useState<{ forId: number; message: string } | null>(null);
  const [fitOpen, setFitOpen] = useState(false);
  const confirmDelete = useConfirmDelete();

  useEffect(() => {
    if (assetId === null) return;
    let live = true;
    void getAsset(assetId)
      .then(d => { if (live) setLoaded({ forId: assetId, detail: d }); })
      .catch(e => { if (live) setFailed({ forId: assetId, message: e instanceof Error ? e.message : 'The asset could not be loaded.' }); });
    return () => { live = false; };
  }, [assetId]);

  const detail = loaded?.forId === assetId ? loaded.detail : null;
  const loadError = failed?.forId === assetId ? failed.message : null;
  const asset = detail?.asset ?? null;
  const removeFitted = (linkId: number, label: string) => {
    if (!asset) return;
    void confirmDelete({
      title: `Remove ${label}?`,
      message: 'The part stays in the catalogue; only this fitting is removed.',
      what: label,
      run: async () => { await removeAssetPart(asset.id, linkId); },
      done: 'Part removed from this asset.',
      after: async () => { onChanged(); if (assetId !== null) setLoaded({ forId: assetId, detail: await getAsset(assetId) }); },
    });
  };

  return (
    <>
      <Drawer
        open={assetId !== null} onOpenChange={o => { if (!o) onClose(); }}
        title={asset?.description ?? 'CMMS asset'}
        description={asset?.asset_code}
        footer={asset ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" icon="close" onClick={onClose}>Close</Button>
            <span className="flex-1" />
            <Button variant="danger" icon="delete" onClick={() => onDelete(asset)}>Delete</Button>
            <Button variant="primary" icon="edit" onClick={() => onEdit(asset)}>Edit</Button>
          </div>
        ) : undefined}
      >
        {loadError ? (
          <p className="font-sans text-body text-danger">{loadError}</p>
        ) : !detail ? (
          <p className="font-sans text-body-sm text-ink-muted">Loading the asset…</p>
        ) : asset && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusTag asset={asset} />
              {asset.criticality && <StatusBadge tone="warning" icon="critical">{asset.criticality} criticality</StatusBadge>}
              {asset.asset_type && <StatusBadge tone="neutral">{asset.asset_type}</StatusBadge>}
            </div>
            <FactList columns={3}>
              <Fact label="Asset ID">{asset.asset_code}</Fact>
              <Fact label="eMaint number">{asset.emaint_number ?? ''}</Fact>
              <Fact label="Type">{asset.asset_type}</Fact>
              <Fact label="Manufacturer">{asset.manufacturer}</Fact>
              <Fact label="Model">{asset.model_number}</Fact>
              <Fact label="Department">{asset.department}</Fact>
              <Fact label="Process area">{asset.process_area}</Fact>
              <Fact label="Parent asset">{asset.parent_asset_text}</Fact>
              <Fact label="Available for service">{asset.available_for_service === null ? 'Not recorded' : asset.available_for_service ? 'Yes' : 'No'}</Fact>
              <Fact label="Planned production time">{asset.planned_production_time}</Fact>
              <Fact label="Drive size">{asset.drive_size}</Fact>
              <Fact label="Section">{asset.section}</Fact>
            </FactList>

            {detail.equipment && (
              <FactSection title="Live equipment register">
                <p className="font-sans text-body text-ink">
                  {detail.equipment.name} ({detail.equipment.equipment_id})
                  {detail.equipment.status ? ` — ${detail.equipment.status}` : ''}
                  {detail.equipment.location ? ` — ${detail.equipment.location}` : ''}
                </p>
                <p className="mt-1">
                  <Link className="font-sans text-body-sm text-action underline underline-offset-2" href="/equipment">Open the Equipment register</Link>
                </p>
              </FactSection>
            )}

            <FactSection title="Child assets">
              {detail.children.length === 0 ? (
                <p className="font-sans text-body-sm text-ink-muted">No child assets.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {detail.children.map(child => (
                    <li key={child.id}>
                      <button type="button" className="focus-ring font-sans text-body text-ink underline-offset-2 hover:underline" onClick={() => onSwitch(child.id)}>
                        {child.description} <span className="font-mono text-caption text-ink-muted">{child.asset_code}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </FactSection>

            <FactSection title="Fitted parts">
              {detail.parts.length === 0 ? (
                <p className="font-sans text-body-sm text-ink-muted">No parts fitted yet.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {detail.parts.map(row => (
                    <li key={row.link_id} className="flex flex-wrap items-center gap-2 font-sans text-body text-ink">
                      <span className="min-w-0 flex-1">
                        {row.part ? `${row.part.part_number} — ${row.part.description}` : 'Part removed from the catalogue'}
                        <span className="text-ink-muted"> · qty {row.quantity ?? 1}{row.note ? ` · ${row.note}` : ''}</span>
                      </span>
                      <Button size="sm" variant="ghost" icon="delete" aria-label={`Remove ${row.part?.part_number ?? 'part'}`} onClick={() => removeFitted(row.link_id, row.part?.part_number ?? 'this part')}>Remove</Button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2">
                <Button size="sm" variant="secondary" icon="plus" onClick={() => setFitOpen(true)}>Fit a part</Button>
              </div>
            </FactSection>

            <FactSection title="Scheduled work orders">
              {detail.scheduled_work_orders.length === 0 ? (
                <p className="font-sans text-body-sm text-ink-muted">No scheduled work orders matched to this asset yet.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {detail.scheduled_work_orders.map(s => (
                    <li key={s.id} className="font-sans text-body text-ink">
                      <Link className="underline-offset-2 hover:underline" href={`/cmms/scheduled-work-orders?swo=${s.id}`}>
                        {s.description}
                      </Link>
                      <span className="text-ink-muted"> — {s.schedule_interval || 'No interval recorded'}{s.schedule_interval_amount ? ` × ${s.schedule_interval_amount}` : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </FactSection>

            <FactSection title="Assignments">
              {detail.assignments.length === 0 ? (
                <p className="font-sans text-body-sm text-ink-muted">No assignments for this asset.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {detail.assignments.map(a => (
                    <li key={a.id} className="font-sans text-body text-ink">
                      <Link className="underline-offset-2 hover:underline" href={`/cmms/assignments?asset_id=${asset.id}`}>
                        {a.work_order_text || a.asset_text || `Assignment ${a.assignment_number}`}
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
      <FitPartDialog
        open={fitOpen} asset={asset}
        onOpenChange={o => { if (!o) setFitOpen(false); }}
        onFitted={async () => {
          setFitOpen(false);
          onChanged();
          if (assetId !== null) setLoaded({ forId: assetId, detail: await getAsset(assetId) });
        }}
      />
    </>
  );
}

function AssetsContent() {
  const confirmDelete = useConfirmDelete();
  const query = useSearchParams();
  const [search, setSearch] = useState('');
  const [assetType, setAssetType] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [department, setDepartment] = useState(ALL);
  const [sort, setSort] = useState<SortState>({ id: 'description', direction: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [view, setView] = useViewPreference('cmms-assets', VIEW_CARDS_TABLE);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CmmsAsset | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(() => {
    const id = Number(query.get('asset'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [filters, setFilters] = useState<CmmsFilters | null>(null);
  const [summary, setSummary] = useState<{ assets: number; assignments_without_asset: number } | null>(null);

  useEffect(() => {
    let live = true;
    void cmmsFilters().then(f => { if (live) setFilters(f); }).catch(() => {});
    void cmmsSummary().then(s => { if (live) setSummary(s); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const params = useMemo(() => ({
    q: search,
    asset_type: assetType === ALL ? undefined : assetType,
    available_status: status === ALL ? undefined : status,
    department: department === ALL ? undefined : department,
    sort: sort?.id ?? 'description',
    dir: sort?.direction === 'desc' ? 'desc' : 'asc',
    page,
    page_size: pageSize,
  }), [search, assetType, status, department, sort, page, pageSize]);

  const list = useCmmsList<CmmsAsset>(
    useCallback(signal => listAssets(params, signal), [params]),
    JSON.stringify(params),
  );

  const setFilter = (fn: () => void) => { fn(); setPage(1); };
  const hasFilters = search !== '' || assetType !== ALL || status !== ALL || department !== ALL;
  const clear = () => { setSearch(''); setAssetType(ALL); setStatus(ALL); setDepartment(ALL); setPage(1); };

  const dataStatus = deriveDataStatus({
    loaded: list.loaded, loading: list.loading,
    error: list.error, errorStatus: list.errorStatus,
    count: list.total, transient: isTransientStatus(list.errorStatus),
  });

  const openForm = (item: CmmsAsset | null) => { setViewingId(null); setEditing(item); setFormOpen(true); };
  const save = async (id: number | null, body: Record<string, unknown>) => {
    try {
      if (id === null) await createAsset(body);
      else await updateAsset(id, body);
    } catch (e) {
      throw new Error(`The CMMS asset was not saved: ${(e as Error).message}`);
    }
    await list.refetch();
  };
  const remove = (item: CmmsAsset) => {
    void confirmDelete({
      title: `Delete ${item.description}?`,
      message: 'The asset leaves the CMMS register. Assignments keep their work order text.',
      what: item.description,
      run: async () => { await deleteAsset(item.id); setViewingId(null); },
      done: 'CMMS asset deleted.',
      after: () => list.refetch(),
    });
  };

  const COLUMNS: Column<CmmsAsset>[] = [
    {
      id: 'description', header: 'Asset', sortable: true, sticky: true,
      cell: a => (<div><p className="font-medium text-ink">{a.description}</p><p className="font-mono text-caption text-ink-muted">{a.asset_code}</p></div>),
    },
    { id: 'asset_type', header: 'Type', sortable: true, hideBelow: 'md', cell: a => a.asset_type || <span className="text-ink-muted">None</span> },
    { id: 'available_status', header: 'Status', sortable: true, cell: a => <StatusTag asset={a} /> },
    { id: 'department', header: 'Department', sortable: true, hideBelow: 'lg', cell: a => a.department || <span className="text-ink-muted">None</span> },
    { id: 'manufacturer', header: 'Manufacturer', sortable: true, hideBelow: 'lg', cell: a => a.manufacturer || <span className="text-ink-muted">None</span> },
  ];

  const calmKey = JSON.stringify([params]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="CMMS Assets"
        description="Every asset in the CMMS register, with its parts, children and assignments."
        actions={(
          <ZoomLink zoomId="cmms-assets:new" className="inline-block">
            <Button variant="primary" icon="plus" disabled={!list.loaded} onClick={() => openForm(null)}>Add asset</Button>
          </ZoomLink>
        )}
      />

      <MetricGrid compact>
        <MetricTile compact label="Assets in CMMS" value={summary?.assets ?? list.total} />
        <MetricTile compact label="Showing" value={list.total} />
        <MetricTile compact label="Assignments without an asset" tone={summary && summary.assignments_without_asset > 0 ? 'warning' : 'default'} value={summary?.assignments_without_asset ?? '—'} />
      </MetricGrid>

      <Toolbar
        filtered={hasFilters} onClear={clear}
        activeCount={[assetType, status, department].filter(v => v !== ALL).length}
        trailing={(
          <>
            <DownloadXlsxButton filenameBase="CMMS Assets" noun="assets" count={list.total} disabled={!list.loaded} load={() => exportAssetsXlsx(params)} />
            <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
          </>
        )}
        moreFilters={(
          <>
            <FilterField label="Type"><Select aria-label="Filter by type" value={assetType} onValueChange={v => setFilter(() => setAssetType(v))} options={[{ value: ALL, label: 'All types' }, ...(filters?.asset_types ?? []).map(v => ({ value: v, label: v }))]} /></FilterField>
            <FilterField label="Status"><Select aria-label="Filter by status" value={status} onValueChange={v => setFilter(() => setStatus(v))} options={[{ value: ALL, label: 'All statuses' }, ...(filters?.available_statuses ?? []).map(v => ({ value: v, label: v }))]} /></FilterField>
            <FilterField label="Department"><Select aria-label="Filter by department" value={department} onValueChange={v => setFilter(() => setDepartment(v))} options={[{ value: ALL, label: 'All departments' }, ...(filters?.departments ?? []).map(v => ({ value: v, label: v }))]} /></FilterField>
          </>
        )}
      >
        <SearchField value={search} onValueChange={v => setFilter(() => setSearch(v))} placeholder="Search description, Asset ID, model or manufacturer" wrapperClassName="min-w-56 max-w-md flex-1 max-md:max-w-none max-md:basis-full" />
      </Toolbar>

      <DataRegion
        status={dataStatus} subject="CMMS assets" error={list.error} onRetry={() => list.refetch()}
        empty={hasFilters
          ? <EmptyState icon="search" title="No assets match" description="Try a different search or filter." action={<Button onClick={clear}>Clear filters</Button>} />
          : <EmptyState icon="equipment" title="No CMMS assets yet" description="Add the first asset to start the register." action={<ZoomLink zoomId="cmms-assets:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openForm(null)}>Add asset</Button></ZoomLink>} />}
      >
        <p className="font-sans text-caption text-ink-muted">{list.total} assets{hasFilters ? ' (filtered)' : ''}<UpdatedCaption at={list.updatedAt} /></p>
        {view === 'cards' ? (
          <MotionList calmKey={calmKey} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.items.map(a => (
              <MotionListItem key={a.id}>
                <ZoomLink zoomId={`cmms-assets:rec:${a.id}`}>
                  <RecordCard
                    eyebrow={<span className="font-mono">{a.asset_code}{a.asset_type ? <span className="font-sans"> · {a.asset_type}</span> : null}</span>}
                    title={a.description}
                    status={<StatusTag asset={a} />}
                    facts={[
                      { label: 'Department', value: a.department || 'Not recorded' },
                      { label: 'Manufacturer', value: [a.manufacturer, a.model_number].filter(Boolean).join(' ') || 'Not recorded' },
                      { label: 'Parent asset', value: a.parent_asset_text || 'Top level' },
                      ...(a.criticality ? [{ label: 'Criticality', value: <StatusBadge tone="warning" icon="critical">{a.criticality}</StatusBadge> }] : []),
                    ]}
                    action={<RowActions subject={a.description} onEdit={() => openForm(a)} onDelete={() => remove(a)} />}
                    onOpen={() => setViewingId(a.id)} openLabel={`View ${a.description}`}
                  />
                </ZoomLink>
              </MotionListItem>
            ))}
          </MotionList>
        ) : (
          <DataTable
            caption="CMMS assets" rows={list.items} columns={COLUMNS} getRowId={a => String(a.id)}
            sort={sort} onSortChange={s => { setSort(s); setPage(1); }} stillKey={calmKey}
            onRowActivate={a => setViewingId(a.id)}
            rowActions={a => <RowActions subject={a.description} onEdit={() => openForm(a)} onDelete={() => remove(a)} />}
          />
        )}
        {list.total > pageSize && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Pagination page={page} pageSize={pageSize} total={list.total} onPageChange={setPage} className="min-w-0 flex-1" />
            <Select className="w-36" aria-label="Items per page" value={String(pageSize)} onValueChange={v => { setPageSize(Number(v)); setPage(1); }} options={PAGE_SIZES} />
          </div>
        )}
      </DataRegion>

      <AssetDetailDrawer
        assetId={viewingId}
        onClose={() => setViewingId(null)}
        onSwitch={id => setViewingId(id)}
        onEdit={a => openForm(a)}
        onDelete={a => remove(a)}
        onChanged={() => list.refetch()}
      />
      <AssetFormDialog
        open={formOpen} item={editing}
        onOpenChange={o => { setFormOpen(o); if (!o) setEditing(null); }}
        onSave={save}
      />
    </div>
  );
}

export default function CmmsAssetsPage() {
  return (
    <AppShell migrated>
      <Suspense fallback={null}><AssetsContent /></Suspense>
    </AppShell>
  );
}
