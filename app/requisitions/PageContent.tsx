// app/requisitions/page.tsx — Purchase requisitions
'use client';

import { useMemo, useState } from 'react';
import { PersonNameInput } from '@/components/ui-system';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';
import { Button, ChartPanel, DataRegion, DataTable, Dialog, Distribution, EmptyState, Field, FormDialog, IconButton, Input, MetricGrid, MetricTile, Notice, PageHeader, SearchField, Segmented, Select, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, Toolbar, UpdatedCaption, deriveDataStatus, isTransientStatus, sortRows, type Column, type IconMeaning, type SortState, type Tone, FilterField, Fact, FactList, DetailActions, RowActions, ZoomLink, BulkBar, useBulkSelection } from '@/components/ui-system';
import { useBulkDelete } from '@/lib/useBulkDelete';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { SuggestField } from '@/components/shared/SuggestField';
import { useEmployees } from '@/hooks/useLookups';
import { useApiList } from '@/lib/useApiList';
import { todayLocal } from '@/lib/dates';
import { exportFilename } from '@/lib/exportUtils';
import { formatDate } from '@/lib/format';
import { formatCurrency } from '@/components/shared/utils';
import type { Requisition, RequisitionItem } from './types';
import { apiCreate, apiDelete, apiUpdate, useRequisitionsData } from './useRequisitionsData';
import { api } from '@/lib/apiClient';
import { SageDialog, copyText, sageShareMessage, useSageReferences, type SageReference } from './SageReferences';
import { itemTotal, unifiedRegisterRows, unifiedRowId, type RegisterKindFilter, type UnifiedRow } from './calcRequisitions';
import { exportStatusColor, priorityTone, statusTone } from '@/lib/status';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { SectionBadge } from '@/components/shared/SectionBadge';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';

const STATUSES: Requisition['status'][] = ['Draft', 'Pending', 'Approved', 'Rejected', 'Processing', 'Completed'];
const PRIORITIES: Requisition['priority'][] = ['Critical', 'High', 'Medium', 'Low'];
const SECTIONS: Requisition['section'][] = ['Electrical', 'Mechanical', 'Projects'];
const ALL = '__all__';

const STATUS_META: Record<Requisition['status'], { tone: Tone; icon: IconMeaning }> = {
  Draft: { tone: statusTone('Draft'), icon: 'draft' }, Pending: { tone: statusTone('Pending'), icon: 'pending' }, Approved: { tone: statusTone('Approved'), icon: 'check' },
  Rejected: { tone: statusTone('Rejected'), icon: 'cancel' }, Processing: { tone: statusTone('Processing'), icon: 'clock' }, Completed: { tone: statusTone('Completed'), icon: 'closed' },
};
const PRIORITY_META: Record<Requisition['priority'], { tone: Tone; icon: IconMeaning }> = {
  Critical: { tone: priorityTone('Critical'), icon: 'critical' }, High: { tone: priorityTone('High'), icon: 'warning' }, Medium: { tone: priorityTone('Medium'), icon: 'info' }, Low: { tone: priorityTone('Low'), icon: 'flag' },
};

// An unrecognised status or priority (legacy or malformed data) must not crash the page.
const StatusTag = ({ status }: { status: Requisition['status'] }) => { const m = STATUS_META[status] ?? STATUS_META.Draft; return <StatusBadge tone={m.tone} icon={m.icon}>{status}</StatusBadge>; };
const PriorityTag = ({ priority }: { priority: Requisition['priority'] }) => { const m = PRIORITY_META[priority]; return <StatusBadge tone={m?.tone ?? 'neutral'} icon={m?.icon}>{priority}</StatusBadge>; };

/** The dialog's working copy: cost and qty stay typed text until the edge, so clearing a field leaves it empty instead of snapping. The server `RequisitionItem` keeps its numbers. */
type RequisitionFormItem = { description: string; costPerUnit: string; quantity: string; reason: string };
const newItem = (): RequisitionFormItem => ({ description: '', costPerUnit: '0', quantity: '1', reason: '' });
const toFormItem = (i: RequisitionItem): RequisitionFormItem => ({ description: i.description, costPerUnit: String(i.costPerUnit), quantity: String(i.quantity), reason: i.reason });
const formItemTotal = (items: RequisitionFormItem[]): number => items.reduce((s, i) => s + (parseFloat(i.costPerUnit) || 0) * (parseInt(i.quantity, 10) || 1), 0);
type Form = { date: string; requester: string; section: Requisition['section']; required_for: string; priority: Requisition['priority']; status: Requisition['status']; requisitionNumber: string; items: RequisitionFormItem[]; notes: string };
export const emptyForm = (): Form => ({
  date: todayLocal(), requester: '', section: 'Mechanical', required_for: '', priority: 'Medium', status: 'Draft',
  requisitionNumber: `REQ-${Date.now().toString().slice(-6)}`, items: [newItem()], notes: '',
});

function ItemFields({ item, index, count, touched, onChange, onRemove }: { item: RequisitionFormItem; index: number; count: number; touched: boolean; onChange: (i: number, p: Partial<RequisitionFormItem>) => void; onRemove: (i: number) => void }) {
  const n = index + 1;
  return (
    <fieldset className="grid grid-cols-1 gap-3 rounded-card border border-line p-4 sm:grid-cols-6">
      <legend className="px-1 font-sans text-label font-medium text-ink">Item {n}</legend>
      <div className="sm:col-span-6"><Field label={`Description (item ${n})`} required error={touched && !item.description.trim() ? 'Describe the item.' : undefined}><SuggestField historyKey="item_description" placeholder="Item description" value={item.description} onChange={v => onChange(index, { description: v })} /></Field></div>
      <div className="sm:col-span-2"><Field label={`Unit cost (item ${n})`} optional><Input type="number" min="0" step="0.01" inputMode="decimal" value={item.costPerUnit} onChange={e => onChange(index, { costPerUnit: e.target.value })} /></Field></div>
      <div className="sm:col-span-1"><Field label={`Qty (item ${n})`} optional><Input type="number" min="1" inputMode="numeric" value={item.quantity} onChange={e => onChange(index, { quantity: e.target.value })} /></Field></div>
      <div className="sm:col-span-2"><Field label={`Reason (item ${n})`} optional><SuggestField historyKey="requisition_item_reason" placeholder="Optional" value={item.reason} onChange={v => onChange(index, { reason: v })} /></Field></div>
      <div className="flex items-end justify-between gap-2 sm:col-span-1 sm:justify-end">
        <span className="font-sans text-caption tabular text-ink-muted sm:hidden">{formatCurrency((parseFloat(item.costPerUnit) || 0) * (parseInt(item.quantity, 10) || 1))}</span>
        <IconButton icon="delete" variant="danger" label={`Remove item ${n}`} disabled={count <= 1} onClick={() => onRemove(index)} />
      </div>
    </fieldset>
  );
}

export function ReqDialog({ req, open, onOpenChange, onSaved }: { req?: Requisition; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const { scope } = useAuth();
  const employees = useEmployees();
  const equipment = useApiList<{ id?: number | string; name?: string; location?: string; department?: string; category?: string }>('/api/equipment');
  const [form, setForm] = useState<Form>(emptyForm);
  const [touched, setTouched] = useState(false);
  useResetOnOpen(dialogKey(open, req?.id), () => {
    setTouched(false);
    setForm(req ? { date: req.date, requester: req.requester, section: req.section, required_for: req.required_for, priority: req.priority, status: req.status, requisitionNumber: req.requisitionNumber, items: req.items.length ? req.items.map(toFormItem) : [newItem()], notes: req.notes ?? '' } : { ...emptyForm(), ...(scope ? { section: scope as Requisition['section'] } : {}) });
  });
  const set = (p: Partial<Form>) => setForm(f => ({ ...f, ...p }));
  const people = useMemo(() => employees.map(e => ({ name: `${e.first_name} ${e.last_name}`.trim(), section: e.department })), [employees]);
  const assets = useMemo(() => equipment.items.filter(e => e.name).map(e => ({ name: String(e.name), section: String(e.location ?? e.department ?? e.category ?? '') })), [equipment.items]);
  const setRequester = (name: string) => { const m = people.find(p => p.name === name); set({ requester: name, ...(!scope && m && SECTIONS.includes(m.section as Requisition['section']) ? { section: m.section as Requisition['section'] } : {}) }); };
  const setRequiredFor = (value: string) => { const a = assets.find(x => x.name === value); set({ required_for: value, ...(!scope && a && SECTIONS.includes(a.section as Requisition['section']) ? { section: a.section as Requisition['section'] } : {}) }); };
  const setItem = (i: number, p: Partial<RequisitionFormItem>) => set({ items: form.items.map((it, idx) => (idx === i ? { ...it, ...p } : it)) });
  const total = formItemTotal(form.items);

  const submit = async () => {
    setTouched(true);
    if (!form.requester.trim() || !form.date || form.items.some(i => !i.description.trim())) return false;
    const payload = {
      date: form.date, requester: form.requester, section: form.section, required_for: form.required_for, priority: form.priority, status: form.status,
      requisition_number: form.requisitionNumber, notes: form.notes,
      items: form.items.map(it => ({ description: it.description, cost_per_unit: parseFloat(it.costPerUnit) || 0, quantity: parseInt(it.quantity, 10) || 1, reason: it.reason })),
    };
    if (req) await apiUpdate(req.id, payload, req.updatedAt || undefined); else await apiCreate(payload);
    toast.success(req ? 'Requisition updated.' : 'Requisition created.');
    onSaved();
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={req ? `Edit ${req.requisitionNumber}` : 'New purchase requisition'} description="Requester, date and at least one described item are required." submitLabel={req ? 'Save changes' : 'Create requisition'} onSubmit={submit} size="xl" zoomId={req ? undefined : 'requisitions:new'}>
      <div className="flex flex-col gap-5">
        <section aria-labelledby="rq-basic" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <h3 id="rq-basic" className="font-display text-section font-semibold text-ink sm:col-span-3">Requisition</h3>
          <div className="sm:col-span-2">
            <Field label="Requester" required error={touched && !form.requester.trim() ? 'Enter the requester.' : undefined}>
              <PersonNameInput value={form.requester} onChange={setRequester} placeholder="Type a name to search employees" />
            </Field>
          </div>
          <Field label="Date" required error={touched && !form.date ? 'Enter the date.' : undefined}><Input type="date" value={form.date} onChange={e => set({ date: e.target.value })} /></Field>
          {scope
            ? <Field label="Section" description={req ? 'The section stays as it is.' : `Your account raises requisitions in ${scope}.`}><Input aria-label="Section" value={form.section || scope} disabled /></Field>
            : <Field label="Section"><Select aria-label="Section" value={form.section} onValueChange={v => set({ section: v as Requisition['section'] })} options={SECTIONS.map(s => ({ value: s, label: s }))} /></Field>}
          <Field label="Priority"><Select aria-label="Priority" value={form.priority} onValueChange={v => set({ priority: v as Requisition['priority'] })} options={PRIORITIES.map(p => ({ value: p, label: p }))} /></Field>
          <Field label="Status"><Select aria-label="Status" value={form.status} onValueChange={v => set({ status: v as Requisition['status'] })} options={STATUSES.map(s => ({ value: s, label: s }))} /></Field>
          <div className="sm:col-span-2">
            <Field label="Required for" optional description={equipment.error ? 'The equipment list could not be loaded; type the asset, project or work order instead.' : 'Pick equipment or type a project, work order or other reason.'}>
              <Input list="rq-assets" value={form.required_for} onChange={e => setRequiredFor(e.target.value)} autoComplete="off" placeholder="Equipment, project or work order" />
              <datalist id="rq-assets">{assets.map(a => <option key={a.name} value={a.name} label={a.section || undefined} />)}</datalist>
            </Field>
          </div>
          <Field label="Requisition number"><Input value={form.requisitionNumber} onChange={e => set({ requisitionNumber: e.target.value })} placeholder="For example, REQ-001" /></Field>
        </section>

        <section aria-labelledby="rq-items" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h3 id="rq-items" className="font-display text-section font-semibold text-ink">Line items ({form.items.length})</h3>
            <Button size="sm" icon="plus" onClick={() => set({ items: [...form.items, newItem()] })}>Add item</Button>
          </div>
          {form.items.map((it, i) => <ItemFields key={i} item={it} index={i} count={form.items.length} touched={touched} onChange={setItem} onRemove={idx => set({ items: form.items.filter((_, j) => j !== idx) })} />)}
          <p className="text-right font-sans text-body text-ink">Total: <span className="font-semibold tabular">{formatCurrency(total)}</span></p>
        </section>

        <Field label="Notes" optional><Textarea rows={2} value={form.notes} onChange={e => set({ notes: e.target.value })} placeholder="Any additional notes" /></Field>
      </div>
    </FormDialog>
  );
}

function DetailDialog({ req, onClose, onEdit, onDelete }: { req: Requisition | null; onClose: () => void; onEdit: (r: Requisition) => void; onDelete: (r: Requisition) => void }) {
  const total = req ? itemTotal(req.items) : 0;
  const itemColumns: Column<RequisitionItem & { id: string }>[] = [
    { id: 'description', header: 'Description', cell: i => i.description },
    { id: 'reason', header: 'Reason', hideBelow: 'md', cell: i => i.reason || <span className="text-ink-muted">None</span> },
    { id: 'cost', header: 'Unit cost', numeric: true, cell: i => formatCurrency(i.costPerUnit) },
    { id: 'qty', header: 'Qty', numeric: true, cell: i => i.quantity },
    { id: 'total', header: 'Total', numeric: true, cell: i => formatCurrency(i.costPerUnit * i.quantity) },
  ];
  return (
    <Dialog
      open={!!req}
      onOpenChange={open => { if (!open) onClose(); }}
      title={req ? `Requisition ${req.requisitionNumber}` : 'Requisition'}
      description={req ? `${req.requester}, ${formatDate(req.date)}` : undefined}
      size="lg"
      footer={req && (
        <DetailActions onDelete={() => onDelete(req)} onClose={onClose} onEdit={() => onEdit(req)} />
      )}
    >
      {req && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-2"><StatusTag status={req.status} /><PriorityTag priority={req.priority} /><SectionBadge section={req.section} /><StatusBadge tone="success">{formatCurrency(total)}</StatusBadge></div>
          <FactList>
            <Fact label="Requester">{req.requester}</Fact>
            <Fact label="Date">{formatDate(req.date)}</Fact>
            <Fact label="Required for">{req.required_for || 'Not specified'}</Fact>
            <Fact label="Reference">#{req.lineNumber}</Fact>
          </FactList>
          <DataTable caption="Requisition items" rows={req.items.map((i, n) => ({ ...i, id: String(n) }))} columns={itemColumns} getRowId={i => i.id} density="compact" />
          <p className="text-right font-sans text-body text-ink">Total: <span className="font-semibold tabular">{formatCurrency(total)}</span></p>
          {req.notes && <div><h3 className="font-sans text-caption text-ink-muted">Notes</h3><p className="mt-1 whitespace-pre-wrap font-sans text-body text-ink">{req.notes}</p></div>}
        </div>
      )}
    </Dialog>
  );
}

const EXPORT_COLUMNS: DLColumn[] = [
  { key: 'requisitionNumber', label: 'Req #', width: 14 },
  { key: 'date', label: 'Date', width: 14, format: v => (v ? formatDate(v as string) : '') },
  { key: 'requester', label: 'Requester', width: 18 },
  { key: 'section', label: 'Section', width: 14 },
  { key: 'priority', label: 'Priority', width: 12 },
  { key: 'status', label: 'Status', width: 14 },
  { key: 'required_for', label: 'Required For', width: 22 },
  { key: 'items', label: 'Cost', width: 14, format: (_v, row) => formatCurrency(itemTotal((row.items as RequisitionItem[]) ?? [])) },
  { key: 'notes', label: 'Notes', width: 26 },
];

function RequisitionsContent() {
  const confirmDelete = useConfirmDelete();
  const { scope } = useAuth();
  const { reqs, loading, loaded, error, errorStatus, updatedAt, refetch } = useRequisitionsData();
  const sageList = useSageReferences();
  const [tab, setTab] = useState('register');
  const [kindF, setKindF] = useState<RegisterKindFilter>('all');
  const [sageEditing, setSageEditing] = useState<SageReference | undefined>();
  const [sageDialogOpen, setSageDialogOpen] = useState(false);
  const [sageBusyId, setSageBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusF, setStatusF] = useState(ALL);
  const [priorityF, setPriorityF] = useState(ALL);
  const [sectionF, setSectionF] = useState(ALL);
  const effSection = scope ?? sectionF;
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<SortState>(null);
  const [editing, setEditing] = useState<Requisition | undefined>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [viewing, setViewing] = useState<Requisition | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reqs.filter(r =>
      (statusF === ALL || r.status === statusF) && (priorityF === ALL || r.priority === priorityF) && (effSection === ALL || r.section === effSection)
      && (!dateFrom || r.date >= dateFrom) && (!dateTo || r.date <= dateTo)
      && (!q || r.requester.toLowerCase().includes(q) || r.requisitionNumber.toLowerCase().includes(q) || r.required_for.toLowerCase().includes(q) || r.items.some(i => i.description.toLowerCase().includes(q))));
  }, [reqs, statusF, priorityF, effSection, dateFrom, dateTo, search]);
  const reqFiltersActive = statusF !== ALL || priorityF !== ALL || sectionF !== ALL || !!dateFrom || !!dateTo;
  const unified = useMemo(() => unifiedRegisterRows(filtered, sageList.items, kindF, search, reqFiltersActive), [filtered, sageList.items, kindF, search, reqFiltersActive]);
  const rows = useMemo(() => sortRows(unified, sort, (r, id) => {
    if (id === 'number') return (r.kind === 'requisition' ? r.req.requisitionNumber : r.ref.sageNumber).toLowerCase();
    if (id === 'requester') return (r.kind === 'requisition' ? r.req.requester : r.ref.requesterName).toLowerCase();
    if (id === 'date') return r.kind === 'requisition' ? (r.req.createdAt || r.req.date) : r.ref.createdAt;
    if (id === 'state') return (r.kind === 'requisition' ? r.req.status : r.ref.signed ? 'Signed' : 'Not signed').toLowerCase();
    if (id === 'value') return r.kind === 'requisition' ? String(Math.round(itemTotal(r.req.items) * 100)).padStart(14, '0') : '';
    if (id === 'section') return (r.kind === 'requisition' ? r.req.section : r.ref.requesterSection).toLowerCase();
    return '';
  }), [unified, sort]);
  const allUnified = useMemo<UnifiedRow[]>(() => [
    ...reqs.map(req => ({ kind: 'requisition' as const, req })),
    ...sageList.items.map(ref => ({ kind: 'sage' as const, ref })),
  ], [reqs, sageList.items]);
  const bulk = useBulkSelection(allUnified, unified, unifiedRowId);
  const { confirmBulkDelete, deleting } = useBulkDelete();
  const chosenReqs = bulk.chosen.filter((r): r is Extract<UnifiedRow, { kind: 'requisition' }> => r.kind === 'requisition');
  const removeMany = () => {
    if (chosenReqs.length === 0) { toast.info('Select at least one requisition to delete. Sage references are deleted one by one.'); return; }
    const sageChosen = bulk.chosen.length - chosenReqs.length;
    void confirmBulkDelete({
      title: `Delete ${chosenReqs.length} ${chosenReqs.length === 1 ? 'requisition' : 'requisitions'}?`,
      message: `They go to Recently deleted, where a manager can put each one back exactly as it was.${sageChosen > 0 ? ` The ${sageChosen} selected Sage ${sageChosen === 1 ? 'reference is' : 'references are'} kept — delete those one by one.` : ''}`,
      ids: chosenReqs.map(r => r.req.id), run: id => apiDelete(String(id)), singular: 'requisition', plural: 'requisitions',
      after: async () => { bulk.clear(); await refetch(); },
    });
  };
  const listCalm = JSON.stringify([search, effSection, statusF, priorityF, dateFrom, dateTo, sort, tab, kindF]);
  const sum = (list: Requisition[]) => list.reduce((s, r) => s + itemTotal(r.items), 0);
  const stats = useMemo(() => ({ total: filtered.length, value: sum(filtered), pending: filtered.filter(r => r.status === 'Pending').length, approved: filtered.filter(r => r.status === 'Approved').length, critical: filtered.filter(r => r.priority === 'Critical').length }), [filtered]);
  const byStatus = STATUSES.map(s => { const l = filtered.filter(r => r.status === s); return { id: s, status: s, count: l.length, value: sum(l) }; }).filter(r => r.count > 0);
  const byPriority = PRIORITIES.map(p => ({ name: p, value: filtered.filter(r => r.priority === p).length })).filter(r => r.value > 0);
  const bySection = SECTIONS.map(s => { const l = filtered.filter(r => r.section === s); return { name: s, value: l.length, cost: sum(l) }; });

  const status = deriveDataStatus({ loaded, loading, error, errorStatus, count: tab === 'analytics' ? filtered.length : unified.length, transient: isTransientStatus(errorStatus) });
  const pending = loading && !loaded;
  const unavailable = !loaded && !loading;
  const hasFilters = !!search || kindF !== 'all' || statusF !== ALL || priorityF !== ALL || sectionF !== ALL || !!dateFrom || !!dateTo;
  const clearFilters = () => { setSearch(''); setKindF('all'); setStatusF(ALL); setPriorityF(ALL); setSectionF(ALL); setDateFrom(''); setDateTo(''); };

  const openEditor = (r?: Requisition) => { setViewing(null); setEditing(r); setDialogOpen(true); };
  const remove = async (r: Requisition) => {
    await confirmDelete({ title: `Delete requisition ${r.requisitionNumber}?`, message: 'This cannot be undone. Only managers can delete requisitions.', what: 'The requisition', run: async () => { await apiDelete(r.id); setViewing(null); }, done: 'Requisition deleted.', after: () => refetch() });
  };
  const openSageEditor = (ref?: SageReference) => { setSageEditing(ref); setSageDialogOpen(true); };
  const toggleSageSigned = async (ref: SageReference) => {
    setSageBusyId(ref.id);
    try {
      await api.patch(`/api/requisitions/sage-references/${ref.id}`, { signed: !ref.signed, expected_updated_at: ref.updatedAt || undefined });
      toast.success(ref.signed ? 'Marked as not signed.' : 'Marked as signed.');
      await sageList.refetch();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'The signed marker could not be saved.'); }
    finally { setSageBusyId(null); }
  };
  const removeSage = async (ref: SageReference) => {
    await confirmDelete({ title: `Delete Sage reference ${ref.sageNumber}?`, message: 'This removes the saved Sage number from the register. The requisition in Sage itself is not touched.', what: 'The Sage reference', run: async () => { await api.delete(`/api/requisitions/sage-references/${ref.id}`); }, done: 'Sage reference deleted.', after: () => sageList.refetch() });
  };
  const activateRow = (r: UnifiedRow) => { if (r.kind === 'requisition') setViewing(r.req); else openSageEditor(r.ref); };

  // One consistent format for both kinds (owner, 30 Dec 2026): Requester | Date and time | Req No | State | Value | Section.
  // The kind rides as a small muted label under the number; requisitions also carry their priority under the status.
  const REGISTER_COLUMNS: Column<UnifiedRow>[] = [
    { id: 'requester', header: 'Requester', sortable: true, sticky: true, cell: r => r.kind === 'requisition'
      ? r.req.requester
      : <span className="flex flex-col"><span>{r.ref.requesterName}{r.ref.requesterEmployeeId && <span className="ml-2 tabular text-ink-muted">{r.ref.requesterEmployeeId}</span>}</span><span className="max-w-64 truncate text-caption text-ink-muted" title={r.ref.itemsText}>{r.ref.itemsText}</span></span> },
    { id: 'date', header: 'Date and time', sortable: true, hideBelow: 'md', cell: r => {
      const when = r.kind === 'requisition' ? (r.req.createdAt || r.req.date) : r.ref.createdAt;
      return <span className="whitespace-nowrap tabular">{formatDate(when.slice(0, 10))}{when.length > 10 ? ` ${when.slice(11, 16)}` : ''}</span>;
    } },
    { id: 'number', header: 'Req No', sortable: true, cell: r => r.kind === 'requisition'
      ? <span className="flex flex-col items-start"><span className="whitespace-nowrap tabular">{r.req.requisitionNumber}<span className="ml-2 text-ink-muted">#{r.req.lineNumber}</span></span><span className="text-caption text-ink-muted">Requisition</span></span>
      : <span className="flex flex-col items-start gap-0.5"><button type="button" className="focus-ring shrink-0 rounded-control bg-surface-subtle px-3 py-2 text-left font-sans text-body font-semibold tabular text-ink" title="Copy the Sage number" onClick={() => void copyText(r.ref.sageNumber, 'Sage number copied.')}>{r.ref.sageNumber}</button><span className="text-caption text-ink-muted">Sage reference</span></span> },
    { id: 'state', header: 'State', sortable: true, cell: r => r.kind === 'requisition'
      ? <span className="flex flex-col items-start gap-1"><StatusTag status={r.req.status} /><PriorityTag priority={r.req.priority} /></span>
      : <StatusBadge tone={r.ref.signed ? 'success' : 'warning'}>{r.ref.signed ? 'Signed' : 'Not signed'}</StatusBadge> },
    { id: 'value', header: 'Value', sortable: true, numeric: true, cell: r => r.kind === 'requisition' ? formatCurrency(itemTotal(r.req.items)) : <span className="text-ink-muted">—</span> },
    { id: 'section', header: 'Section', sortable: true, hideBelow: 'lg', cell: r => r.kind === 'requisition'
      ? <SectionBadge section={r.req.section} />
      : (SECTIONS as readonly string[]).includes(r.ref.requesterSection) ? <SectionBadge section={r.ref.requesterSection as (typeof SECTIONS)[number]} /> : <span>{r.ref.requesterSection || '—'}</span> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Requisitions"
        description={scope ? `Purchase requests and the Sage numbers already issued for them. \u2014 showing ${scope} only.` : 'Purchase requests and the Sage numbers already issued for them.'}
        actions={(
          <>
            <ZoomLink zoomId="requisitions:new" className="inline-block"><Button variant="primary" icon="plus" disabled={unavailable} onClick={() => openEditor()}>New requisition</Button></ZoomLink>
            <Button variant="secondary" icon="copy" disabled={!sageList.loaded} onClick={() => openSageEditor()}>New reference</Button>
          </>
        )}
      />

      <MetricGrid compact>
        <MetricTile compact label="Total" value={stats.total} loading={pending} unavailable={unavailable} />
        <MetricTile compact label="Pending" tone="warning" value={stats.pending} loading={pending} unavailable={unavailable} selected={statusF === 'Pending'} onClick={() => setStatusF(statusF === 'Pending' ? ALL : 'Pending')} />
        <MetricTile compact label="Approved" tone="success" value={stats.approved} loading={pending} unavailable={unavailable} selected={statusF === 'Approved'} onClick={() => setStatusF(statusF === 'Approved' ? ALL : 'Approved')} />
        <MetricTile compact label="Critical" tone="danger" value={stats.critical} loading={pending} unavailable={unavailable} selected={priorityF === 'Critical'} onClick={() => setPriorityF(priorityF === 'Critical' ? ALL : 'Critical')} />
        <MetricTile compact label="Total value" value={formatCurrency(stats.value)} loading={pending} unavailable={unavailable} />
      </MetricGrid>

      <Toolbar
        trailing={filtered.length > 0 && (
          <DownloadButton
            data={filtered}
            columns={EXPORT_COLUMNS}
            filename={exportFilename('Purchase_Requisitions')}
            title="Purchase Requisitions"
            statusColumn="status"
            statusColor={(_v, row) => exportStatusColor(String(row.status))}
          />
        )}
        filtered={hasFilters} onClear={clearFilters}
        activeCount={[sectionF !== ALL, dateFrom !== '', dateTo !== ''].filter(Boolean).length}
        moreFilters={(
          <>
            {!scope && (<FilterField label="Section"><Select aria-label="Filter by section" value={sectionF} onValueChange={setSectionF} options={[{ value: ALL, label: 'All sections' }, ...SECTIONS.map(s => ({ value: s, label: s }))]} /></FilterField>)}
            <FilterField label="From date"><Input type="date" aria-label="From date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></FilterField>
            <FilterField label="To date"><Input type="date" aria-label="To date" value={dateTo} onChange={e => setDateTo(e.target.value)} /></FilterField>
          </>
        )}
      >
        <SearchField value={search} onValueChange={setSearch} placeholder="Search requester, number, asset or item" wrapperClassName="min-w-56 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
        <Segmented<RegisterKindFilter> label="Kind" value={kindF} onValueChange={setKindF} options={[{ value: 'all', label: 'All' }, { value: 'requisition', label: 'Requisitions' }, { value: 'sage', label: 'Sage references' }]} />
        <Select className="w-40" aria-label="Filter by status" value={statusF} onValueChange={setStatusF} options={[{ value: ALL, label: 'All statuses' }, ...STATUSES.map(s => ({ value: s, label: s }))]} />
        <Select className="w-40" aria-label="Filter by priority" value={priorityF} onValueChange={setPriorityF} options={[{ value: ALL, label: 'All priorities' }, ...PRIORITIES.map(p => ({ value: p, label: p }))]} />
      </Toolbar>

      <BulkBar {...bulk.bar} actions={<><DownloadButton size="sm" label="Download selected" data={chosenReqs.map(r => r.req)} columns={EXPORT_COLUMNS} filename={exportFilename('Purchase_Requisitions')} title="Purchase Requisitions" statusColumn="status" statusColor={(_v, row) => exportStatusColor(String(row.status))} /><Button size="sm" variant="danger" icon="delete" pending={deleting} onClick={removeMany}>Delete selected</Button></>} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Requisition views">
          <TabsTrigger value="register" icon="requisition">Register</TabsTrigger>
          <TabsTrigger value="analytics" icon="analytics">Analytics</TabsTrigger>
        </TabsList>
      <DataRegion
        status={status}
        subject="requisitions"
        error={error}
        onRetry={() => refetch()}
        empty={kindF === 'sage' && !hasFilters
          ? <EmptyState icon="copy" title="No Sage references yet" description="Save the first Sage number so it can be found again." action={<Button variant="primary" icon="plus" onClick={() => openSageEditor()}>New reference</Button>} />
          : hasFilters
          ? <EmptyState icon="search" title="No requisitions match" description="Try a different search or filter." action={<Button onClick={clearFilters}>Clear filters</Button>} />
          : scope ? <EmptyState icon="requisition" title={`No ${scope} requisitions yet`} description="Create the first purchase requisition." action={<ZoomLink zoomId="requisitions:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openEditor()}>New requisition</Button></ZoomLink>} /> : <EmptyState icon="requisition" title="No requisitions yet" description="Create the first purchase requisition." action={<ZoomLink zoomId="requisitions:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openEditor()}>New requisition</Button></ZoomLink>} />}
      >
          <TabsContent value="register" className="mt-5 flex flex-col gap-3">
            <p className="font-sans text-caption text-ink-muted">{filtered.length} {filtered.length === 1 ? 'requisition' : 'requisitions'}{filtered.length !== reqs.length ? ` of ${reqs.length}` : ''} · {unified.filter(r => r.kind === 'sage').length} Sage {unified.filter(r => r.kind === 'sage').length === 1 ? 'reference' : 'references'}<UpdatedCaption at={updatedAt} /></p>
            {sageList.error && (
              <Notice tone="warning" title="Sage references could not be loaded">
                {sageList.error} <Button size="sm" icon="refresh" onClick={() => void sageList.refetch()}>Try again</Button>
              </Notice>
            )}
            <DataTable {...bulk.table} rowSelectLabel={r => r.kind === 'requisition' ? `Select requisition ${r.req.requisitionNumber}` : `Select Sage reference ${r.ref.sageNumber}`}
              caption="Requisitions and Sage references"
              stillKey={listCalm}
              rows={rows}
              columns={REGISTER_COLUMNS}
              getRowId={unifiedRowId}
              sort={sort}
              onSortChange={setSort}
              onRowActivate={activateRow}
              rowActions={r => r.kind === 'requisition' ? (
                <RowActions subject={`requisition ${r.req.requisitionNumber}`} onEdit={() => openEditor(r.req)} onDelete={() => remove(r.req)} />
              ) : (
                <span className="flex items-center gap-1">
                  <Button size="sm" variant="secondary" disabled={sageBusyId === r.ref.id} onClick={() => void toggleSageSigned(r.ref)}>{r.ref.signed ? 'Mark not signed' : 'Mark signed'}</Button>
                  <IconButton icon="submitted" variant="ghost" label={`Copy a message for ${r.ref.requesterName}`} onClick={() => void copyText(sageShareMessage(r.ref), 'Message copied. Paste it to the requester.')} />
                  <IconButton icon="edit" variant="ghost" label={`Edit Sage reference ${r.ref.sageNumber}`} onClick={() => openSageEditor(r.ref)} />
                  <IconButton icon="delete" variant="danger" label={`Delete Sage reference ${r.ref.sageNumber}`} onClick={() => void removeSage(r.ref)} />
                </span>
              )}
            />
          </TabsContent>
          <TabsContent value="analytics" className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartPanel title="By status" description="Count and value of the filtered requisitions" summary={`By status: ${byStatus.map(r => `${r.status} ${r.count} worth ${formatCurrency(r.value)}`).join('; ') || 'no data'}.`}>
              {byStatus.length === 0 ? <p className="py-4 font-sans text-body-sm text-ink-muted">No data</p> : (
                <ul className="flex flex-col gap-2">{byStatus.map(r => <li key={r.id} className="flex items-center justify-between gap-3"><StatusTag status={r.status} /><span className="font-sans text-body-sm tabular text-ink">{r.count} · {formatCurrency(r.value)}</span></li>)}</ul>
              )}
            </ChartPanel>
            <ChartPanel title="By priority" summary={`By priority: ${byPriority.map(r => `${r.name} ${r.value}`).join(', ') || 'no data'}.`}><Distribution rows={byPriority} /></ChartPanel>
            <ChartPanel title="Section split" summary={`By section: ${bySection.map(r => `${r.name} ${r.value} worth ${formatCurrency(r.cost)}`).join('; ')}.`}>
              <ul className="flex flex-col gap-2">{bySection.map(r => <li key={r.name} className="flex items-center justify-between gap-3"><SectionBadge section={r.name} /><span className="font-sans text-body-sm tabular text-ink">{r.value} · {formatCurrency(r.cost)}</span></li>)}</ul>
            </ChartPanel>
            <ChartPanel title="Value summary" summary={`Total ${formatCurrency(stats.value)}, average ${formatCurrency(stats.total ? stats.value / stats.total : 0)}, pending ${formatCurrency(sum(filtered.filter(r => r.status === 'Pending')))}, approved ${formatCurrency(sum(filtered.filter(r => r.status === 'Approved')))}.`}>
              <dl className="flex flex-col gap-2 font-sans text-body-sm">
                {[['Total filtered value', stats.value], ['Average per requisition', stats.total ? stats.value / stats.total : 0], ['Pending value', sum(filtered.filter(r => r.status === 'Pending'))], ['Approved value', sum(filtered.filter(r => r.status === 'Approved'))]].map(([label, v]) => (
                  <div key={label as string} className="flex justify-between gap-3"><dt className="text-ink-muted">{label as string}</dt><dd className="tabular text-ink">{formatCurrency(v as number)}</dd></div>
                ))}
              </dl>
            </ChartPanel>
          </TabsContent>
      </DataRegion>
      </Tabs>

      <DetailDialog req={viewing} onClose={() => setViewing(null)} onEdit={openEditor} onDelete={remove} />
      <ReqDialog req={editing} open={dialogOpen} onOpenChange={setDialogOpen} onSaved={() => refetch()} />
      <SageDialog record={sageEditing} open={sageDialogOpen} onOpenChange={setSageDialogOpen} onSaved={() => sageList.refetch()} />
    </div>
  );
}

export default function RequisitionsPage() {
  return <AppShell migrated><RequisitionsContent /></AppShell>;
}
