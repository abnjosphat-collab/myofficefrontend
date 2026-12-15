// app/equipment/page.tsx — the equipment register: every asset with its status, location and details.
'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';
import { Button, DataRegion, DataTable, Dialog, EmptyState, MetricGrid, MetricTile, PageHeader, Pagination, RecordCard, SearchField, Select, StatusBadge, Toolbar, UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE, MotionList, MotionListItem, ZoomLink, deriveDataStatus, isTransientStatus, sortRows, useViewPreference, type Column, type IconMeaning, type SortState, type Tone, FilterField, Fact, FactList, FactSection, DetailActions, RowActions, BulkBar, useBulkSelection, rowId } from '@/components/ui-system';
import { useBulkDelete } from '@/lib/useBulkDelete';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { useLookupList } from '@/hooks/useLookups';
import { exportFilename } from '@/lib/exportUtils';
import { useApiList } from '@/lib/useApiList';
import { fmtDate, formatCurrency } from '@/components/shared/utils';
import { EquipmentFormDialog } from './EquipmentFormDialog';
import { createEquipment, deleteEquipment, updateEquipment } from './api';
import { NO_EQUIPMENT_FILTERS, STATUSES, STATUS_LABELS, calcAge, countByStatus, filterEquipment, type EquipmentFilters } from './equipmentLogic';
import type { EquipmentItem } from './types';
import { priorityTone, statusTone } from '@/lib/status';
import { useConfirmDelete } from '@/lib/useConfirmDelete';

const ALL = 'all';
const STATUS_META: Record<string, { tone: Tone; icon: IconMeaning }> = {
  operational: { tone: statusTone('operational'), icon: 'active' }, maintenance: { tone: statusTone('maintenance'), icon: 'maintenance' }, out_of_service: { tone: statusTone('out_of_service'), icon: 'breakdown' },
  reserved: { tone: statusTone('reserved'), icon: 'pending' }, retired: { tone: statusTone('retired'), icon: 'inactive' },
};
const CRIT_TONE: Record<string, Tone> = { High: priorityTone('High'), Medium: priorityTone('Medium'), Low: priorityTone('Low') };
const PAGE_SIZES = [12, 24, 48, 96].map(n => ({ value: String(n), label: `${n} per page` }));
const statusOf = (e: EquipmentItem) => (e.status || '').toLowerCase();
const StatusTag = ({ item }: { item: EquipmentItem }) => { const s = statusOf(item); const m = STATUS_META[s]; return <StatusBadge tone={m?.tone ?? 'neutral'} icon={m?.icon}>{STATUS_LABELS[s] ?? (item.status || 'Unknown')}</StatusBadge>; };
const dateText = (d?: string) => (d ? fmtDate(d) : '');
const historyHref = (id: number | string) => `/equipment/history?equipment=${id}`;

const EXPORT_COLUMNS: DLColumn[] = [
  { key: 'equipment_id', label: 'Equipment ID', width: 16 }, { key: 'name', label: 'Name', width: 28 }, { key: 'category', label: 'Category', width: 18 }, { key: 'status', label: 'Status', width: 16 },
  { key: 'location', label: 'Location', width: 18 }, { key: 'department', label: 'Department', width: 18 }, { key: 'model', label: 'Model', width: 20 }, { key: 'serial_number', label: 'Serial Number', width: 18 },
  { key: 'commission_date', label: 'Commission Date', width: 16, format: v => dateText(v as string) }, { key: 'purchase_cost', label: 'Purchase Cost', width: 16 }, { key: 'supplier', label: 'Supplier', width: 22 },
];
const EXPORT_PDF: DLColumn[] = [
  { key: 'equipment_id', label: 'ID' }, { key: 'name', label: 'Name' }, { key: 'category', label: 'Category' }, { key: 'status', label: 'Status' }, { key: 'location', label: 'Location' },
  { key: 'department', label: 'Department' }, { key: 'model', label: 'Model' }, { key: 'serial_number', label: 'Serial No.' }, { key: 'commission_date', label: 'Commissioned', format: v => dateText(v as string) },
];

function EquipmentContent() {
  const { scope } = useAuth();
  const confirmDelete = useConfirmDelete();
  const list = useApiList<EquipmentItem>('/api/equipment');
  const items = list.items;
  const lookupLocations = useLookupList('location');
  const [view, setView] = useViewPreference('equipment', VIEW_CARDS_TABLE);
  const [f, setF] = useState<EquipmentFilters>(NO_EQUIPMENT_FILTERS);
  const [sort, setSort] = useState<SortState>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentItem | null>(null);
  const [viewingId, setViewingId] = useState<number | string | null>(null);
  const set = (patch: Partial<EquipmentFilters>) => { setF(p => ({ ...p, ...patch })); setPage(1); };

  const categories = useMemo(() => [...new Set(items.map(i => i.category).filter(Boolean) as string[])].sort(), [items]);
  const locations = useMemo(() => [...new Set([...items.map(i => i.location).filter(Boolean) as string[], ...lookupLocations])].sort(), [items, lookupLocations]);
  const filtered = useMemo(() => filterEquipment(items, f), [items, f]);
  const ordered = useMemo(() => sortRows(filtered, sort ?? { id: 'name', direction: 'asc' }, (r, id) => String(r[id as keyof EquipmentItem] ?? '').toLowerCase()), [filtered, sort]);
  const pageRows = useMemo(() => ordered.slice((page - 1) * pageSize, page * pageSize), [ordered, page, pageSize]);
  const listCalm = JSON.stringify([f, sort, page, pageSize]);
  const counts = useMemo(() => countByStatus(items), [items]);
  const viewing = useMemo(() => items.find(i => i.id === viewingId) ?? null, [items, viewingId]);
  const locationOptions = useMemo(() => locations, [locations]);

  const status = deriveDataStatus({ loaded: list.loaded, loading: list.loading, error: list.error, errorStatus: list.errorStatus, count: filtered.length, transient: isTransientStatus(list.errorStatus) });
  const pending = list.loading && !list.loaded;
  const unavailable = !list.loaded && !list.loading;
  const tile = { loading: pending, unavailable };
  const hasFilters = JSON.stringify(f) !== JSON.stringify(NO_EQUIPMENT_FILTERS);
  const clear = () => { setF(NO_EQUIPMENT_FILTERS); setPage(1); };
  const statusTile = (s: string) => ({ selected: f.status === s, onClick: () => set({ status: f.status === s ? ALL : s }) });

  const openForm = (i: EquipmentItem | null) => { setViewingId(null); setEditing(i); setFormOpen(true); };
  const save = async (id: number | string | null, body: Record<string, unknown>) => {
    try { if (id === null) await createEquipment(body); else await updateEquipment(id, { id, ...body }); }
    catch (e) { throw new Error(`The equipment was not saved: ${(e as Error).message}`); }
    await list.refetch();
  };
  const remove = async (i: EquipmentItem) => {
    await confirmDelete({ title: `Delete ${i.name}?`, message: 'The asset is removed from the register. This cannot be undone.', what: `${i.name}`, run: async () => { await deleteEquipment(i.id); setViewingId(null); }, done: 'Equipment deleted.', after: () => list.refetch() });
  };

  const COLUMNS: Column<EquipmentItem>[] = [
    { id: 'name', header: 'Equipment', sortable: true, sticky: true, cell: i => <div><p className="font-medium text-ink">{i.name}</p><p className="font-mono text-caption text-ink-muted">{i.equipment_id}</p></div> },
    { id: 'category', header: 'Category', sortable: true, hideBelow: 'lg', cell: i => i.category || <span className="text-ink-muted">None</span> },
    { id: 'status', header: 'Status', sortable: true, cell: i => <StatusTag item={i} /> },
    { id: 'location', header: 'Location', sortable: true, hideBelow: 'md', cell: i => i.location || <span className="text-ink-muted">None</span> },
    { id: 'department', header: 'Department', sortable: true, hideBelow: 'lg', cell: i => i.department || <span className="text-ink-muted">None</span> },
    { id: 'model', header: 'Model', sortable: true, hideBelow: 'lg', cell: i => i.model || <span className="text-ink-muted">None</span> },
    { id: 'criticality', header: 'Criticality', hideBelow: 'md', cell: i => (i.criticality ? <StatusBadge tone={CRIT_TONE[i.criticality] ?? 'neutral'}>{i.criticality}</StatusBadge> : <span className="text-ink-muted">Not set</span>) },
  ];

  const bulk = useBulkSelection(items, filtered, rowId);
  const { confirmBulkDelete, deleting } = useBulkDelete();
  const removeMany = () => void confirmBulkDelete({
    title: `Delete ${bulk.chosen.length} ${bulk.chosen.length === 1 ? 'asset' : 'assets'}?`,
    message: 'They go to Recently deleted, where a manager can put each one back exactly as it was.',
    ids: bulk.chosen.map(r => r.id), run: id => deleteEquipment(id), singular: 'asset', plural: 'assets',
    after: async () => { bulk.clear(); await list.refetch(); },
  });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Core management' }, { label: 'Equipment' }]}
        title="Equipment"
        description={scope ? `Every asset with its status, location and details. — showing ${scope} only.` : 'Every asset with its status, location and details.'}
        actions={(
          <>
            <Button icon="upload" asChild><Link href="/maintenance/import?kind=assets">Import</Link></Button>
            <Button variant="secondary" asChild><Link href="/equipment/checklists">Machine checklists</Link></Button>
            <ZoomLink zoomId="equipment:new" className="inline-block"><Button variant="primary" icon="plus" disabled={unavailable} onClick={() => openForm(null)}>Add equipment</Button></ZoomLink>
          </>
        )}
      />

      <MetricGrid compact>
        <MetricTile compact label="Total" value={items.length} selected={f.status === ALL} onClick={() => set({ status: ALL })} {...tile} />
        <MetricTile compact label="Operational" tone="success" value={counts.operational ?? 0} {...statusTile('operational')} {...tile} />
        <MetricTile compact label="Maintenance" tone={counts.maintenance ? 'warning' : 'default'} value={counts.maintenance ?? 0} {...statusTile('maintenance')} {...tile} />
        <MetricTile compact label="Out of service" tone={counts.out_of_service ? 'danger' : 'default'} value={counts.out_of_service ?? 0} {...statusTile('out_of_service')} {...tile} />
        <MetricTile compact label="Reserved" value={counts.reserved ?? 0} {...statusTile('reserved')} {...tile} />
      </MetricGrid>

      <Toolbar
        filtered={hasFilters} onClear={clear} activeCount={[f.category, f.location].filter(v => v !== ALL).length}
        trailing={(<>
          {items.length > 0 && <DownloadButton data={items as unknown as Record<string, unknown>[]} columns={EXPORT_COLUMNS} pdfColumns={EXPORT_PDF} filename={exportFilename('Equipment_Register')} title="Equipment Register" />}
          <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
        </>)}
        moreFilters={(
          <>
            <FilterField label="Category"><Select aria-label="Filter by category" value={f.category} onValueChange={v => set({ category: v })} options={[{ value: ALL, label: 'All categories' }, ...categories.map(c => ({ value: c, label: c }))]} /></FilterField>
            <FilterField label="Location"><Select aria-label="Filter by location" value={f.location} onValueChange={v => set({ location: v })} options={[{ value: ALL, label: 'All locations' }, ...locationOptions.map(l => ({ value: l, label: l }))]} /></FilterField>
          </>
        )}
      >
        <SearchField value={f.search} onValueChange={v => set({ search: v })} placeholder="Search name, ID, model, category or serial" wrapperClassName="min-w-56 max-w-md flex-1 max-md:max-w-none max-md:basis-full" />
        <Select className="w-44" aria-label="Filter by status" value={f.status} onValueChange={v => set({ status: v })} options={[{ value: ALL, label: 'All statuses' }, ...STATUSES.map(s => ({ value: s, label: STATUS_LABELS[s] }))]} />
      </Toolbar>

      <BulkBar {...bulk.bar} actions={<><DownloadButton size="sm" label="Download selected" data={bulk.chosen as unknown as Record<string, unknown>[]} columns={EXPORT_COLUMNS} pdfColumns={EXPORT_PDF} filename={exportFilename('Equipment_Register')} title="Equipment Register" /><Button size="sm" variant="danger" icon="delete" pending={deleting} onClick={removeMany}>Delete selected</Button></>} />
      <DataRegion
        status={status} subject="equipment" error={list.error} onRetry={() => list.refetch()}
        empty={hasFilters
          ? <EmptyState icon="search" title="No equipment matches" description="Try a different search or filter." action={<Button onClick={clear}>Clear filters</Button>} />
          : scope ? <EmptyState icon="equipment" title={`No ${scope} equipment yet`} description="Add the first asset to start the register." action={<ZoomLink zoomId="equipment:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openForm(null)}>Add equipment</Button></ZoomLink>} /> : <EmptyState icon="equipment" title="No equipment yet" description="Add the first asset to start the register." action={<ZoomLink zoomId="equipment:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openForm(null)}>Add equipment</Button></ZoomLink>} />}
      >
        <p className="font-sans text-caption text-ink-muted">{filtered.length} of {items.length} items{hasFilters ? ' (filtered)' : ''}<UpdatedCaption at={list.updatedAt} /></p>
        {view === 'cards' ? (
          <MotionList calmKey={listCalm} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {pageRows.map(i => (
              <MotionListItem key={i.id}>
              <ZoomLink zoomId={`equipment:rec:${i.id}`}>
              <RecordCard {...bulk.card(i, `Select ${i.name}`)}
                eyebrow={<span className="font-mono">{i.equipment_id}{i.category ? <span className="font-sans"> · {i.category}</span> : null}</span>}
                title={i.name}
                status={<StatusTag item={i} />}
                facts={[
                  { label: 'Location', value: i.location || 'Not recorded' },
                  { label: 'Department', value: i.department || 'Not recorded' },
                  { label: 'Model', value: [i.manufacturer, i.model].filter(Boolean).join(' ') || 'Not recorded' },
                  ...(i.criticality ? [{ label: 'Criticality', value: <StatusBadge tone={CRIT_TONE[i.criticality] ?? 'neutral'}>{i.criticality}</StatusBadge> }] : []),
                  { label: 'Age', value: calcAge(i.commission_date) },
                ]}
                action={(
                  <span className="inline-flex items-center gap-1">
                    <Button variant="ghost" size="sm" icon="history" asChild><Link href={historyHref(i.id)} aria-label={`History of ${i.name}`}>History</Link></Button>
                    <RowActions subject={`${i.name}`} onEdit={() => openForm(i)} onDelete={() => remove(i)} />
                  </span>
                )}
                onOpen={() => setViewingId(i.id)} openLabel={`View ${i.name}`}
              />
              </ZoomLink>
              </MotionListItem>
            ))}
          </MotionList>
        ) : (
          <DataTable {...bulk.table} rowSelectLabel={r => `Select ${r.name}`}
            caption="Equipment register" rows={pageRows} columns={COLUMNS} getRowId={i => String(i.id)} sort={sort} onSortChange={s => { setSort(s); setPage(1); }} stillKey={listCalm}
            onRowActivate={i => setViewingId(i.id)}
            rowActions={i => (
              <span className="inline-flex items-center gap-1">
                <Button variant="ghost" size="sm" icon="history" asChild><Link href={historyHref(i.id)} aria-label={`History of ${i.name}`}>History</Link></Button>
                <RowActions subject={`${i.name}`} onEdit={() => openForm(i)} onDelete={() => remove(i)} />
              </span>
            )}
          />
        )}
        {filtered.length > pageSize && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Pagination page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} className="min-w-0 flex-1" />
            <Select className="w-36" aria-label="Items per page" value={String(pageSize)} onValueChange={v => { setPageSize(Number(v)); setPage(1); }} options={PAGE_SIZES} />
          </div>
        )}
      </DataRegion>

      <Dialog
        open={!!viewing} onOpenChange={o => { if (!o) setViewingId(null); }} title={viewing?.name ?? 'Equipment'} description={viewing?.equipment_id} size="lg"
        footer={viewing && (<DetailActions onDelete={() => remove(viewing)} onClose={() => setViewingId(null)} onEdit={() => openForm(viewing)} primary="edit"><Button variant="secondary" icon="history" asChild><Link href={historyHref(viewing.id)}>History</Link></Button></DetailActions>)} zoomId={viewing ? `equipment:rec:${viewing.id}` : undefined}
      >
        {viewing && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap gap-2"><StatusTag item={viewing} />{viewing.criticality && <StatusBadge tone={CRIT_TONE[viewing.criticality] ?? 'neutral'}>{viewing.criticality} criticality</StatusBadge>}</div>
            {viewing.description && <p className="whitespace-pre-wrap rounded-control bg-surface-subtle p-3 font-sans text-body text-ink [overflow-wrap:anywhere]">{viewing.description}</p>}
            <FactList columns={3}>
              <Fact label="Category">{viewing.category}</Fact><Fact label="Location">{viewing.location}</Fact><Fact label="Department">{viewing.department}</Fact>
              <Fact label="Manufacturer">{viewing.manufacturer}</Fact><Fact label="Model">{viewing.model}</Fact><Fact label="Serial number">{viewing.serial_number}</Fact>
              <Fact label="Power rating">{viewing.power_rating}</Fact><Fact label="Commissioned">{dateText(viewing.commission_date)}</Fact><Fact label="Age">{calcAge(viewing.commission_date)}</Fact>
              <Fact label="Supplier">{viewing.supplier}</Fact><Fact label="Supplier contact">{viewing.supplier_contact}</Fact><Fact label="Supplier phone">{viewing.supplier_phone}</Fact>
              <Fact label="Warranty">{viewing.warranty_info}</Fact><Fact label="Maintenance interval">{viewing.maintenance_interval != null ? `${viewing.maintenance_interval} months` : ''}</Fact><Fact label="Purchase cost">{viewing.purchase_cost != null ? formatCurrency(viewing.purchase_cost) : ''}</Fact>
            </FactList>
            {viewing.specifications && <FactSection title="Specifications"><p className="whitespace-pre-wrap font-sans text-body text-ink [overflow-wrap:anywhere]">{viewing.specifications}</p></FactSection>}
            {viewing.maintenance_notes && <FactSection title="Maintenance notes"><p className="whitespace-pre-wrap font-sans text-body text-ink [overflow-wrap:anywhere]">{viewing.maintenance_notes}</p></FactSection>}
          </div>
        )}
      </Dialog>
      <EquipmentFormDialog open={formOpen} item={editing} locations={locations} onOpenChange={o => { setFormOpen(o); if (!o) setEditing(null); }} onSave={save} />
    </div>
  );
}

export default function EquipmentPage() {
  return <AppShell migrated><EquipmentContent /></AppShell>;
}
