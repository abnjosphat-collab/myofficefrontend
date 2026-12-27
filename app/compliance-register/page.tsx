// FILE: app/compliance-register/page.tsx
'use client';

import { useMemo, useState } from 'react';
import { PersonNameInput } from '@/components/ui-system';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';
import { SuggestField } from '@/components/shared/SuggestField';
import { Button, DataRegion, DataTable, EmptyState, Field, FormDialog, Input, MetricGrid, MetricTile, PageHeader, RowActions, SearchField, Segmented, StatusBadge, Tag, Toolbar, ZoomLink, deriveDataStatus, isTransientStatus, sortRows, useConfirm, type Column, type SortState, type Tone, BulkBar, useBulkSelection, rowId } from '@/components/ui-system';
import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import { daysUntil } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { exportFilename } from '@/lib/exportUtils';
import type { Status, ComplianceItem } from './types';
import { EXPORT_TONE_HEX, statusTone } from '@/lib/status';

const STATUS_META: Record<Status, { label: string; tone: Tone; icon: 'valid' | 'due-soon' | 'overdue' }> = {
  current: { label: 'Current', tone: statusTone('current'), icon: 'valid' },
  due_soon: { label: 'Due soon', tone: statusTone('due_soon'), icon: 'due-soon' },
  overdue: { label: 'Overdue', tone: statusTone('overdue'), icon: 'overdue' },
};
const FILTERS: { value: Status | 'all'; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'current', label: 'Current' }, { value: 'due_soon', label: 'Due soon' }, { value: 'overdue', label: 'Overdue' }];
const EMPTY_FORM = { equipment_name: '', inspection_type: '', regulatory_body: '', certificate_no: '', expiry_date: '', responsible: '', notes: '' };

const exportColumns: DLColumn[] = [
  { key: 'equipment_name', label: 'Equipment', width: 24 },
  { key: 'inspection_type', label: 'Inspection Type', width: 20 },
  { key: 'regulatory_body', label: 'Regulatory Body', width: 20 },
  { key: 'certificate_no', label: 'Certificate No.', width: 18 },
  { key: 'expiry_date', label: 'Expiry', width: 14, format: v => (v ? formatDate(v as string) : '') },
  { key: 'days', label: 'Days', width: 10, format: (_v, row) => (row.expiry_date ? String(daysUntil(row.expiry_date as string)) : '') },
  { key: 'status', label: 'Status', width: 14, format: v => STATUS_META[v as Status].label },
  { key: 'responsible', label: 'Responsible', width: 20 },
];

/** "12 days left", "Due today" or "3 days overdue": a text value, with colour only as reinforcement. */
function DaysLeft({ expiry }: { expiry: string }) {
  if (!expiry) return <span className="text-ink-muted">Not set</span>;
  const days = daysUntil(expiry);
  const tone = days < 0 ? 'text-danger' : days <= 30 ? 'text-warning' : 'text-success';
  const text = days < 0 ? `${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} overdue` : days === 0 ? 'Due today' : `${days} ${days === 1 ? 'day' : 'days'} left`;
  return <span className={`font-medium tabular ${tone}`}>{text}</span>;
}

const sortValue = (item: ComplianceItem, id: string): unknown => {
  switch (id) {
    case 'days': return item.expiry_date ? daysUntil(item.expiry_date) : null;
    case 'expiry_date': return item.expiry_date;
    default: return String(item[id as keyof ComplianceItem] ?? '').toLowerCase();
  }
};

const COLUMNS: Column<ComplianceItem>[] = [
  { id: 'equipment_name', header: 'Equipment', sortable: true, sticky: true, cell: i => i.equipment_name },
  { id: 'inspection_type', header: 'Inspection type', sortable: true, hideBelow: 'md', cell: i => i.inspection_type },
  { id: 'regulatory_body', header: 'Regulatory body', hideBelow: 'lg', cell: i => (i.regulatory_body ? <Tag>{i.regulatory_body}</Tag> : null) },
  { id: 'certificate_no', header: 'Certificate no.', hideBelow: 'lg', cell: i => <span className="font-mono text-caption text-ink-muted">{i.certificate_no}</span> },
  { id: 'expiry_date', header: 'Expiry', sortable: true, cell: i => <span className="tabular whitespace-nowrap">{i.expiry_date ? formatDate(i.expiry_date) : 'Not set'}</span> },
  { id: 'days', header: 'Time left', sortable: true, cell: i => <DaysLeft expiry={i.expiry_date} /> },
  { id: 'status', header: 'Status', sortable: true, cell: i => <StatusBadge tone={STATUS_META[i.status].tone} icon={STATUS_META[i.status].icon}>{STATUS_META[i.status].label}</StatusBadge> },
  { id: 'responsible', header: 'Responsible', sortable: true, hideBelow: 'md', cell: i => i.responsible },
];

function ComplianceItemDialog({ open, item, onOpenChange, onSubmit }: { open: boolean; item: ComplianceItem | null; onOpenChange: (open: boolean) => void; onSubmit: (form: typeof EMPTY_FORM) => Promise<void> }) {
  // Mounted fresh per open (keyed by the caller), so state initialises from the item being edited.
  const [form, setForm] = useState(() => item ? {
    equipment_name: item.equipment_name, inspection_type: item.inspection_type, regulatory_body: item.regulatory_body,
    certificate_no: item.certificate_no, expiry_date: item.expiry_date, responsible: item.responsible, notes: item.notes,
  } : EMPTY_FORM);
  const [touched, setTouched] = useState(false);
  const set = (patch: Partial<typeof EMPTY_FORM>) => setForm(current => ({ ...current, ...patch }));

  const submit = async () => {
    setTouched(true);
    if (!form.equipment_name.trim() || !form.expiry_date) return false;
    await onSubmit(form);
    setForm(EMPTY_FORM);
    setTouched(false);
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={item ? `Edit ${item.equipment_name}` : 'Add compliance item'} description="Equipment name and expiry date are required." submitLabel={item ? 'Save changes' : 'Add to register'} onSubmit={submit} zoomId="compliance-register:new">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Equipment name" required error={touched && !form.equipment_name.trim() ? 'Enter the equipment name.' : undefined}>
          <Input value={form.equipment_name} onChange={event => set({ equipment_name: event.target.value })} />
        </Field>
        <Field label="Inspection type">
          <SuggestField historyKey="compliance_inspection_type" placeholder="For example, pressure vessel test" value={form.inspection_type} onChange={value => set({ inspection_type: value })} />
        </Field>
        <Field label="Regulatory body">
          <SuggestField historyKey="compliance_regulatory_body" placeholder="For example, DMRE" value={form.regulatory_body} onChange={value => set({ regulatory_body: value })} />
        </Field>
        <Field label="Certificate number"><Input value={form.certificate_no} onChange={event => set({ certificate_no: event.target.value })} /></Field>
        <Field label="Expiry date" required error={touched && !form.expiry_date ? 'Choose the expiry date.' : undefined}>
          <Input type="date" value={form.expiry_date} onChange={event => set({ expiry_date: event.target.value })} />
        </Field>
        <Field label="Responsible person"><PersonNameInput value={form.responsible} onChange={v => set({ responsible: v })} /></Field>
      </div>
    </FormDialog>
  );
}

function ComplianceRegisterContent() {
  const confirm = useConfirm();
  const { scope } = useAuth();
  const list = useApiList<ComplianceItem>('/api/compliance');
  const records = list.items;
  const { loading, error, errorStatus, loaded } = list;
  const create = async (body: Partial<ComplianceItem>) => {
    const created = await api.post<ComplianceItem>('/api/compliance', body);
    list.commitItems(prev => [created, ...prev]);
  };
  const update = async (id: ComplianceItem['id'], body: Partial<ComplianceItem>) => {
    const updated = await api.patch<ComplianceItem>(`/api/compliance/${id}`, body);
    list.commitItems(prev => prev.map(item => (item.id === id ? updated : item)));
  };
  const remove = async (id: ComplianceItem['id']) => {
    await api.delete(`/api/compliance/${id}`);
    list.commitItems(prev => prev.filter(item => item.id !== id));
  };
  const refetch = () => { void list.refetch(); };
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ComplianceItem | null>(null);

  const removeItem = async (item: ComplianceItem) => {
    if (!await confirm({ title: `Delete ${item.equipment_name}?`, message: 'The compliance item is removed from the register. This cannot be undone.', confirmLabel: 'Delete', destructive: true })) return;
    try { await remove(item.id); toast.success(`${item.equipment_name} was deleted.`); }
    catch (e) { toast.error(`The item was not deleted: ${(e as Error).message}`); }
  };
  const [sort, setSort] = useState<SortState>(null);

  // A failed request must never read as "nothing registered": the list hook reports
  // loaded/error/errorStatus itself, and DataRegion derives the honest state.
  const displayed = useMemo(() => {
    const tokens = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return records
      .filter(i => filter === 'all' || i.status === filter)
      .filter(i => tokens.length === 0 || tokens.every(tok => [i.equipment_name, i.inspection_type, i.regulatory_body, i.certificate_no, i.responsible].some(v => (v ?? '').toLowerCase().includes(tok))));
  }, [records, filter, search]);
  const rows = useMemo(() => sortRows(displayed, sort, sortValue), [displayed, sort]);
  const listCalm = JSON.stringify([filter, sort, search]);
  const counts = { current: records.filter(i => i.status === 'current').length, due_soon: records.filter(i => i.status === 'due_soon').length, overdue: records.filter(i => i.status === 'overdue').length };
  const status = deriveDataStatus({ loaded, loading, error, errorStatus, count: displayed.length, transient: isTransientStatus(errorStatus) });
  const pending = loading && !loaded;
  const unavailable = !loaded && !loading;

  const submitItem = async (form: typeof EMPTY_FORM) => {
    if (editing) {
      await update(editing.id, form);
      toast.success(`${form.equipment_name} was updated.`);
    } else {
      await create(form);
      toast.success(`${form.equipment_name} was added to the register.`);
    }
    await list.refetch();
  };

  const bulk = useBulkSelection(records, displayed, rowId);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Compliance register"
        description={scope ? `Regulatory certificates and inspection tracking. — showing ${scope} only.` : 'Regulatory certificates and inspection tracking.'}
        actions={(
          <>
            <ZoomLink zoomId="compliance-register:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => setAdding(true)}>Add item</Button></ZoomLink>
          </>
        )}
      />

      <MetricGrid compact>
        <MetricTile compact label="Current" tone="success" value={counts.current} loading={pending} unavailable={unavailable} selected={filter === 'current'} onClick={() => setFilter(filter === 'current' ? 'all' : 'current')} />
        <MetricTile compact label="Due soon" tone="warning" value={counts.due_soon} loading={pending} unavailable={unavailable} selected={filter === 'due_soon'} onClick={() => setFilter(filter === 'due_soon' ? 'all' : 'due_soon')} />
        <MetricTile compact label="Overdue" tone="danger" value={counts.overdue} loading={pending} unavailable={unavailable} selected={filter === 'overdue'} onClick={() => setFilter(filter === 'overdue' ? 'all' : 'overdue')} />
      </MetricGrid>

      <Toolbar
        trailing={displayed.length > 0 && (
          <DownloadButton
            data={displayed}
            columns={exportColumns}
            filename={exportFilename('Compliance_Register')}
            title="Statutory Compliance Register"
            statusColumn="status"
            statusColor={(_v, row) => EXPORT_TONE_HEX[STATUS_META[row.status as Status]?.tone ?? 'neutral']}
          />
        )}
      >
        <SearchField value={search} onValueChange={setSearch} placeholder="Search equipment, certificate, body or responsible" wrapperClassName="min-w-56 max-w-md flex-1 max-md:max-w-none max-md:basis-full" />
        <Segmented label="Status" value={filter} onValueChange={setFilter} options={FILTERS} />
      </Toolbar>

      <BulkBar {...bulk.bar} actions={<><DownloadButton size="sm" label="Download selected" data={bulk.chosen} columns={exportColumns} filename={exportFilename('Compliance_Register')} title="Statutory Compliance Register" statusColumn="status" statusColor={(_v, row) => EXPORT_TONE_HEX[STATUS_META[row.status as Status]?.tone ?? 'neutral']} /><Button size="sm" variant="danger" icon="delete" onClick={async () => {
        if (!await confirm({ title: `Delete ${bulk.chosen.length} ${bulk.chosen.length === 1 ? 'item' : 'items'}?`, message: 'They are removed from the register. This cannot be undone.', confirmLabel: 'Delete', destructive: true })) return;
        try { for (const item of bulk.chosen) await remove(item.id); toast.success(`${bulk.chosen.length} ${bulk.chosen.length === 1 ? 'item' : 'items'} deleted.`); bulk.clear(); }
        catch (e) { toast.error(`Some items were not deleted: ${(e as Error).message}`); }
      }}>Delete selected</Button></>} />
      <DataRegion
        status={status}
        subject="compliance items"
        error={error}
        onRetry={() => refetch()}
        empty={search.trim() !== ''
          ? <EmptyState icon="search" title="No items match that search" description="Try a different equipment, certificate or body." action={<Button onClick={() => setSearch('')}>Clear search</Button>} />
          : filter !== 'all'
          ? <EmptyState icon="search" title={`No ${STATUS_META[filter as Status].label.toLowerCase()} items`} description="Choose a different status to see other items." action={<Button onClick={() => setFilter('all')}>Show all</Button>} />
          : scope ? <EmptyState icon="compliance" title={`No ${scope} items registered yet`} description="Add the first certificate or inspection to start tracking expiry dates." action={<ZoomLink zoomId="compliance-register:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => setAdding(true)}>Add item</Button></ZoomLink>} /> : <EmptyState icon="compliance" title="Nothing registered yet" description="Add the first certificate or inspection to start tracking expiry dates." action={<ZoomLink zoomId="compliance-register:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => setAdding(true)}>Add item</Button></ZoomLink>} />}
      >
        <DataTable {...bulk.table} rowSelectLabel={r => `Select ${r.equipment_name}`} stillKey={listCalm} caption="Statutory compliance items" rows={rows} columns={COLUMNS} getRowId={i => String(i.id)} sort={sort} onSortChange={setSort} rowActions={i => <RowActions subject={i.equipment_name} onEdit={() => setEditing(i)} onDelete={() => void removeItem(i)} />} />
      </DataRegion>

      <ComplianceItemDialog key={editing?.id ?? 'new'} open={adding || editing !== null} item={editing} onOpenChange={o => { if (!o) { setAdding(false); setEditing(null); } }} onSubmit={submitItem} />
    </div>
  );
}

export default function ComplianceRegisterPage() {
  return (
    <AppShell migrated>
      <ComplianceRegisterContent />
    </AppShell>
  );
}
