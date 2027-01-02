// app/cmms/parts/page.tsx -- the CMMS parts catalogue: 12k+ parts, searched and
// paged server-side. Stock levels stay in the live Spares register; a part
// whose number matches a stock code shows its live quantity in the detail.
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useCmmsList } from '@/components/cmms/useCmmsList';
import { DownloadXlsxButton } from '@/components/cmms/DownloadXlsxButton';
import {
  Button, DataRegion, DataTable, Drawer, EmptyState, Fact, FactList, FactSection,
  Field, FilterField, FormDialog, Input, MotionList, MotionListItem, PageHeader,
  Pagination, RecordCard, RowActions, SearchField, Select, StatusBadge, Toolbar,
  UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE, ZoomLink, deriveDataStatus,
  isTransientStatus, useViewPreference, type Column, type SortState,
} from '@/components/ui-system';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';
import {
  createPart, deletePart, getPart, listParts, updatePart,
  type CmmsPart, type CmmsPartDetail,
  exportPartsXlsx,
} from '@/lib/cmms';

const ALL = 'all';
const PAGE_SIZES = [25, 50, 100].map(n => ({ value: String(n), label: `${n} per page` }));
const YES_NO = [
  { value: ALL, label: 'All' },
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
];

const yn = (v: boolean | null | undefined) => (v === null || v === undefined ? 'Not recorded' : v ? 'Yes' : 'No');

function CriticalTag({ part }: { part: CmmsPart }) {
  return part.critical
    ? <StatusBadge tone="danger" icon="critical">Critical</StatusBadge>
    : <StatusBadge tone="neutral" icon="package">Catalogue</StatusBadge>;
}

interface PartForm {
  part_number: string;
  description: string;
  emaint_number: string;
  unit_of_measure: string;
  stock_item: string;
  critical: string;
  include_in_reorder: string;
  disable_part_adjustments: string;
  stocksite: string;
  stock_code: string;
}

const blankForm = (): PartForm => ({
  part_number: '', description: '', emaint_number: '', unit_of_measure: '',
  stock_item: '', critical: 'no', include_in_reorder: 'no',
  disable_part_adjustments: 'no', stocksite: '', stock_code: '',
});

function formFromItem(item: CmmsPart): PartForm {
  const s = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));
  const b = (v: boolean | null | undefined) => (v ? 'yes' : 'no');
  return {
    part_number: item.part_number, description: item.description,
    emaint_number: s(item.emaint_number), unit_of_measure: s(item.unit_of_measure),
    stock_item: item.stock_item === null ? '' : b(item.stock_item),
    critical: b(item.critical), include_in_reorder: b(item.include_in_reorder),
    disable_part_adjustments: b(item.disable_part_adjustments),
    stocksite: s(item.stocksite), stock_code: s(item.stock_code),
  };
}

function PartFormDialog({ open, item, onOpenChange, onSave }: {
  open: boolean;
  item: CmmsPart | null;
  onOpenChange: (open: boolean) => void;
  onSave: (id: number | null, body: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState<PartForm>(blankForm);
  const [touched, setTouched] = useState(false);
  useResetOnOpen(dialogKey(open, item?.id), () => {
    setTouched(false);
    setForm(item ? formFromItem(item) : blankForm());
  });
  const set = (patch: Partial<PartForm>) => setForm(f => ({ ...f, ...patch }));
  const text = (k: keyof PartForm, placeholder?: string) => (
    <Input value={form[k]} onChange={e => set({ [k]: e.target.value } as Partial<PartForm>)} placeholder={placeholder} />
  );
  const yesNo = (k: keyof PartForm, label: string) => (
    <Field label={label} optional>
      <Select aria-label={label} value={form[k] || '__none__'}
        onValueChange={v => set({ [k]: v === '__none__' ? '' : v } as Partial<PartForm>)}
        options={[{ value: '__none__', label: 'Not set' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
    </Field>
  );
  const missingNumber = !form.part_number.trim();
  const missingDescription = !form.description.trim();

  const submit = async () => {
    setTouched(true);
    if (missingNumber || missingDescription) return false;
    const optional = (v: string) => (v.trim() === '' ? null : v.trim());
    const flag = (v: string) => v === 'yes';
    await onSave(item?.id ?? null, {
      part_number: form.part_number.trim(),
      description: form.description.trim(),
      emaint_number: form.emaint_number.trim() === '' ? null : Number(form.emaint_number),
      unit_of_measure: optional(form.unit_of_measure),
      stock_item: form.stock_item === '' ? null : flag(form.stock_item),
      critical: flag(form.critical),
      include_in_reorder: flag(form.include_in_reorder),
      disable_part_adjustments: flag(form.disable_part_adjustments),
      stocksite: optional(form.stocksite),
      stock_code: optional(form.stock_code),
    });
    toast.success(item ? 'CMMS part updated.' : 'CMMS part added.');
  };

  return (
    <FormDialog
      open={open} onOpenChange={onOpenChange}
      title={item ? 'Edit CMMS part' : 'Add CMMS part'}
      description={item ? item.part_number : 'The part number and description are required.'}
      submitLabel={item ? 'Update part' : 'Add part'}
      onSubmit={submit} size="lg" zoomId={item ? undefined : 'cmms-parts:new'}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Part number" required error={touched && missingNumber ? 'Enter the part number.' : undefined}>{text('part_number', 'MA1100032')}</Field>
        <Field label="Description" required error={touched && missingDescription ? 'Enter the description.' : undefined}>{text('description', 'Liner plate')}</Field>
        <Field label="eMaint number" optional><Input type="number" inputMode="numeric" value={form.emaint_number} onChange={e => set({ emaint_number: e.target.value })} /></Field>
        <Field label="Unit of measure" optional>{text('unit_of_measure', 'EA')}</Field>
        {yesNo('stock_item', 'Stock item')}
        {yesNo('critical', 'Critical')}
        {yesNo('include_in_reorder', 'Include in reorder list')}
        {yesNo('disable_part_adjustments', 'Disable part adjustments')}
        <Field label="Stock site" optional>{text('stocksite')}</Field>
        <Field label="Linked stock code (Spares)" optional>{text('stock_code', 'Same as part number when stocked')}</Field>
      </div>
    </FormDialog>
  );
}

function PartDetailDrawer({ partId, onClose, onEdit, onDelete }: {
  partId: number | null;
  onClose: () => void;
  onEdit: (part: CmmsPart) => void;
  onDelete: (part: CmmsPart) => void;
}) {
  const [loaded, setLoaded] = useState<{ forId: number; detail: CmmsPartDetail } | null>(null);
  const [failed, setFailed] = useState<{ forId: number; message: string } | null>(null);

  useEffect(() => {
    if (partId === null) return;
    let live = true;
    void getPart(partId)
      .then(d => { if (live) setLoaded({ forId: partId, detail: d }); })
      .catch(e => { if (live) setFailed({ forId: partId, message: e instanceof Error ? e.message : 'The part could not be loaded.' }); });
    return () => { live = false; };
  }, [partId]);

  const detail = loaded?.forId === partId ? loaded.detail : null;
  const loadError = failed?.forId === partId ? failed.message : null;
  const part = detail?.part ?? null;

  return (
    <Drawer
      open={partId !== null} onOpenChange={o => { if (!o) onClose(); }}
      title={part ? `${part.part_number} — ${part.description}` : 'CMMS part'}
      description={part?.part_number}
      footer={part ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" icon="close" onClick={onClose}>Close</Button>
          <span className="flex-1" />
          <Button variant="danger" icon="delete" onClick={() => onDelete(part)}>Delete</Button>
          <Button variant="primary" icon="edit" onClick={() => onEdit(part)}>Edit</Button>
        </div>
      ) : undefined}
    >
      {loadError ? (
        <p className="font-sans text-body text-danger">{loadError}</p>
      ) : !detail ? (
        <p className="font-sans text-body-sm text-ink-muted">Loading the part…</p>
      ) : part && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <CriticalTag part={part} />
            {part.stock_item && <StatusBadge tone="neutral" icon="package">Stock item</StatusBadge>}
          </div>
          <FactList columns={3}>
            <Fact label="Part number">{part.part_number}</Fact>
            <Fact label="eMaint number">{part.emaint_number ?? ''}</Fact>
            <Fact label="Unit of measure">{part.unit_of_measure}</Fact>
            <Fact label="Stock item">{yn(part.stock_item)}</Fact>
            <Fact label="Critical">{yn(part.critical)}</Fact>
            <Fact label="Include in reorder">{yn(part.include_in_reorder)}</Fact>
            <Fact label="Disable part adjustments">{yn(part.disable_part_adjustments)}</Fact>
            <Fact label="Stock site">{part.stocksite}</Fact>
            <Fact label="Linked stock code">{part.stock_code}</Fact>
          </FactList>

          {detail.spare && (
            <FactSection title="Live spares stock">
              <p className="font-sans text-body text-ink">
                {detail.spare.stock_code} — {detail.spare.description}:{' '}
                <strong>{detail.spare.current_quantity ?? 0}</strong> {detail.spare.unit_of_measure ?? ''}
                {detail.spare.storage_location ? ` at ${detail.spare.storage_location}` : ''}
              </p>
              <p className="mt-1">
                <Link className="font-sans text-body-sm text-action underline underline-offset-2" href="/spares">Open the Spares register</Link>
              </p>
            </FactSection>
          )}

          <FactSection title="Fitted to">
            {detail.assets.length === 0 ? (
              <p className="font-sans text-body-sm text-ink-muted">Not fitted to any asset yet.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {detail.assets.map(row => (
                  <li key={row.link_id} className="font-sans text-body text-ink">
                    {row.asset ? (
                      <Link className="underline-offset-2 hover:underline" href={`/cmms/assets?asset=${row.asset.id}`}>
                        {row.asset.description}
                      </Link>
                    ) : 'Asset removed from the register'}
                    <span className="text-ink-muted"> · qty {row.quantity ?? 1}{row.note ? ` · ${row.note}` : ''}</span>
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

function PartsContent() {
  const confirmDelete = useConfirmDelete();
  const [search, setSearch] = useState('');
  const [critical, setCritical] = useState(ALL);
  const [stockItem, setStockItem] = useState(ALL);
  const [sort, setSort] = useState<SortState>({ id: 'description', direction: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [view, setView] = useViewPreference('cmms-parts', VIEW_CARDS_TABLE, 'table');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CmmsPart | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(null);

  const params = useMemo(() => ({
    q: search,
    critical: critical === ALL ? undefined : critical === 'true',
    stock_item: stockItem === ALL ? undefined : stockItem === 'true',
    sort: sort?.id ?? 'description',
    dir: sort?.direction === 'desc' ? 'desc' : 'asc',
    page,
    page_size: pageSize,
  }), [search, critical, stockItem, sort, page, pageSize]);
  const list = useCmmsList<CmmsPart>(
    useCallback(signal => listParts(params, signal), [params]),
    JSON.stringify(params),
  );

  const setFilter = (fn: () => void) => { fn(); setPage(1); };
  const hasFilters = search !== '' || critical !== ALL || stockItem !== ALL;
  const clear = () => { setSearch(''); setCritical(ALL); setStockItem(ALL); setPage(1); };

  const dataStatus = deriveDataStatus({
    loaded: list.loaded, loading: list.loading,
    error: list.error, errorStatus: list.errorStatus,
    count: list.total, transient: isTransientStatus(list.errorStatus),
  });

  const openForm = (item: CmmsPart | null) => { setViewingId(null); setEditing(item); setFormOpen(true); };
  const save = async (id: number | null, body: Record<string, unknown>) => {
    try {
      if (id === null) await createPart(body);
      else await updatePart(id, body);
    } catch (e) {
      throw new Error(`The CMMS part was not saved: ${(e as Error).message}`);
    }
    await list.refetch();
  };
  const remove = (item: CmmsPart) => {
    void confirmDelete({
      title: `Delete ${item.part_number}?`,
      message: 'The part leaves the catalogue. Its fitted links go with it.',
      what: item.part_number,
      run: async () => { await deletePart(item.id); setViewingId(null); },
      done: 'CMMS part deleted.',
      after: () => list.refetch(),
    });
  };

  const COLUMNS: Column<CmmsPart>[] = [
    {
      id: 'description', header: 'Part', sortable: true, sticky: true,
      cell: p => (<div><p className="font-medium text-ink">{p.description}</p><p className="font-mono text-caption text-ink-muted">{p.part_number}</p></div>),
    },
    { id: 'unit_of_measure', header: 'Unit', hideBelow: 'md', cell: p => p.unit_of_measure || <span className="text-ink-muted">None</span> },
    { id: 'critical', header: 'Criticality', cell: p => <CriticalTag part={p} /> },
    { id: 'stock_code', header: 'Stock code', hideBelow: 'lg', cell: p => p.stock_code ? <span className="font-mono">{p.stock_code}</span> : <span className="text-ink-muted">Not stocked</span> },
  ];

  const calmKey = JSON.stringify([params]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="CMMS Parts"
        description="The parts catalogue. Stock levels live in Spares; fitted parts show on each asset."
        actions={(
          <ZoomLink zoomId="cmms-parts:new" className="inline-block">
            <Button variant="primary" icon="plus" disabled={!list.loaded} onClick={() => openForm(null)}>Add part</Button>
          </ZoomLink>
        )}
      />

      <Toolbar
        filtered={hasFilters} onClear={clear}
        activeCount={[critical, stockItem].filter(v => v !== ALL).length}
        trailing={(
          <>
            <DownloadXlsxButton filenameBase="CMMS Parts" noun="parts" count={list.total} disabled={!list.loaded} load={() => exportPartsXlsx(params)} />
            <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
          </>
        )}
        moreFilters={(
          <>
            <FilterField label="Critical"><Select aria-label="Filter by critical" value={critical} onValueChange={v => setFilter(() => setCritical(v))} options={YES_NO} /></FilterField>
            <FilterField label="Stock item"><Select aria-label="Filter by stock item" value={stockItem} onValueChange={v => setFilter(() => setStockItem(v))} options={YES_NO} /></FilterField>
          </>
        )}
      >
        <SearchField value={search} onValueChange={v => setFilter(() => setSearch(v))} placeholder="Search part number, description or stock code" wrapperClassName="min-w-56 max-w-md flex-1 max-md:max-w-none max-md:basis-full" />
      </Toolbar>

      <DataRegion
        status={dataStatus} subject="CMMS parts" error={list.error} onRetry={() => list.refetch()}
        empty={hasFilters
          ? <EmptyState icon="search" title="No parts match" description="Try a different search or filter." action={<Button onClick={clear}>Clear filters</Button>} />
          : <EmptyState icon="package" title="No CMMS parts yet" description="Add the first part to start the catalogue." action={<ZoomLink zoomId="cmms-parts:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openForm(null)}>Add part</Button></ZoomLink>} />}
      >
        <p className="font-sans text-caption text-ink-muted">{list.total} parts{hasFilters ? ' (filtered)' : ''}<UpdatedCaption at={list.updatedAt} /></p>
        {view === 'cards' ? (
          <MotionList calmKey={calmKey} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.items.map(p => (
              <MotionListItem key={p.id}>
                <ZoomLink zoomId={`cmms-parts:rec:${p.id}`}>
                  <RecordCard
                    eyebrow={<span className="font-mono">{p.part_number}</span>}
                    title={p.description}
                    status={<CriticalTag part={p} />}
                    facts={[
                      { label: 'Unit', value: p.unit_of_measure || 'Not recorded' },
                      { label: 'Stock item', value: yn(p.stock_item) },
                      { label: 'Reorder list', value: yn(p.include_in_reorder) },
                      { label: 'Stock code', value: p.stock_code || 'Not stocked' },
                    ]}
                    action={<RowActions subject={p.part_number} onEdit={() => openForm(p)} onDelete={() => remove(p)} />}
                    onOpen={() => setViewingId(p.id)} openLabel={`View ${p.part_number}`}
                  />
                </ZoomLink>
              </MotionListItem>
            ))}
          </MotionList>
        ) : (
          <DataTable
            caption="CMMS parts" rows={list.items} columns={COLUMNS} getRowId={p => String(p.id)}
            sort={sort} onSortChange={s => { setSort(s); setPage(1); }} stillKey={calmKey}
            onRowActivate={p => setViewingId(p.id)}
            rowActions={p => <RowActions subject={p.part_number} onEdit={() => openForm(p)} onDelete={() => remove(p)} />}
          />
        )}
        {list.total > pageSize && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Pagination page={page} pageSize={pageSize} total={list.total} onPageChange={setPage} className="min-w-0 flex-1" />
            <Select className="w-36" aria-label="Items per page" value={String(pageSize)} onValueChange={v => { setPageSize(Number(v)); setPage(1); }} options={PAGE_SIZES} />
          </div>
        )}
      </DataRegion>

      <PartDetailDrawer
        partId={viewingId}
        onClose={() => setViewingId(null)}
        onEdit={p => openForm(p)}
        onDelete={p => remove(p)}
      />
      <PartFormDialog
        open={formOpen} item={editing}
        onOpenChange={o => { setFormOpen(o); if (!o) setEditing(null); }}
        onSave={save}
      />
    </div>
  );
}

export default function CmmsPartsPage() {
  return <AppShell migrated><PartsContent /></AppShell>;
}
