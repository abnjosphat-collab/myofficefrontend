'use client';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';
import { ApprovalGate } from '@/components/shared/ApprovalGate';
import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import { Button, Checkbox, DataRegion, DataTable, EmptyState, Fact, FactList, Field, FormDialog, Input, PageHeader, PersonNameInput, Progress, Segmented, SearchField, Select, StatusBadge, Textarea, Toolbar, deriveDataStatus, isTransientStatus, useConfirm, type Column, type Tone, BulkBar, useBulkSelection, rowId } from '@/components/ui-system';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { exportFilename } from '@/lib/exportUtils';
import { formatDate } from '@/lib/format';
import type { JobCard, JCStatus, JCType, Priority } from './types';
import { EXPORT_TONE_HEX, priorityTone, statusTone } from '@/lib/status';

const PRIORITY: Record<Priority, { tone: Tone; label: string }> = {
  critical: { tone: priorityTone('critical'), label: 'Critical' }, high: { tone: priorityTone('high'), label: 'High' }, medium: { tone: priorityTone('medium'), label: 'Medium' }, low: { tone: priorityTone('low'), label: 'Low' },
};
const STATUS: Record<JCStatus, { tone: Tone; label: string }> = {
  open: { tone: statusTone('open'), label: 'Open' }, in_progress: { tone: statusTone('in_progress'), label: 'In progress' }, on_hold: { tone: statusTone('on_hold'), label: 'On hold' },
  completed: { tone: statusTone('completed'), label: 'Completed' }, cancelled: { tone: statusTone('cancelled'), label: 'Cancelled' },
};
// Legacy or malformed values must still render a labelled badge, never a blank one.
const priorityMeta = (p: string) => PRIORITY[p as Priority] ?? { tone: 'neutral' as Tone, label: p || 'Unknown' };
const statusMeta = (s: string) => STATUS[s as JCStatus] ?? { tone: 'neutral' as Tone, label: s || 'Unknown' };
const PriorityBadge = ({ value }: { value: string }) => <StatusBadge tone={priorityMeta(value).tone}>{priorityMeta(value).label}</StatusBadge>;
const StatusTag = ({ value }: { value: string }) => <StatusBadge tone={statusMeta(value).tone}>{statusMeta(value).label}</StatusBadge>;
const taskProgress = (jc: JobCard) => { const tasks = jc.tasks ?? []; return tasks.length ? Math.round((tasks.filter(x => x.done).length / tasks.length) * 100) : 0; };

const exportColumns: DLColumn[] = [
  { key: 'job_no', label: 'Job #', width: 14 },
  { key: 'title', label: 'Title', width: 26 },
  { key: 'equipment_name', label: 'Equipment', width: 22 },
  { key: 'type', label: 'Type', width: 14 },
  { key: 'priority', label: 'Priority', width: 12 },
  { key: 'status', label: 'Status', width: 14, format: v => statusMeta(v as string).label },
  { key: 'section', label: 'Section', width: 16 },
  { key: 'assigned_to', label: 'Assigned To', width: 18 },
  { key: 'supervisor', label: 'Supervisor', width: 18 },
  { key: 'scheduled_date', label: 'Scheduled Date', width: 16, format: v => (v ? formatDate(v as string) : '') },
  { key: 'labour_hours', label: 'Labour Hrs', width: 12 },
  { key: 'notes', label: 'Notes', width: 26 },
];

const COLUMNS: Column<JobCard>[] = [
  { id: 'job_no', header: 'Job card', sortable: false, sticky: true, cell: jc => <span className="font-mono text-caption">{jc.job_no}</span> },
  { id: 'title', header: 'Title', cell: jc => <span className="font-medium">{jc.title}<span className="block text-caption font-normal text-ink-muted">{[jc.equipment_name, jc.section].filter(Boolean).join(' · ')}</span></span> },
  { id: 'priority', header: 'Priority', cell: jc => <PriorityBadge value={jc.priority} /> },
  { id: 'status', header: 'Status', cell: jc => <StatusTag value={jc.status} /> },
  { id: 'assigned_to', header: 'Assigned to', hideBelow: 'lg', cell: jc => jc.assigned_to },
  { id: 'progress', header: 'Tasks', hideBelow: 'md', width: '9rem', cell: jc => ((jc.tasks ?? []).length ? <Progress value={taskProgress(jc)} label={`${jc.job_no} tasks done`} /> : <span className="text-ink-muted">No tasks</span>) },
  { id: 'scheduled_date', header: 'Scheduled', hideBelow: 'md', cell: jc => <span className="tabular whitespace-nowrap">{jc.scheduled_date ? formatDate(jc.scheduled_date) : 'Not set'}</span> },
];

export function JobCardDetail({ jc, onClose, onSave, onDelete }: { jc: JobCard; onClose: () => void; onSave: (j: JobCard) => Promise<void>; onDelete?: (j: JobCard) => Promise<void> }) {
  const confirm = useConfirm();
  // tasks / parts_used guards: legacy or malformed records may lack the arrays.
  const [data, setData] = useState<JobCard>({ ...jc, tasks: (jc.tasks ?? []).map(x => ({ ...x })), parts_used: jc.parts_used ?? [] });
  const [signOffOpen, setSignOffOpen] = useState(false);
  const progress = data.tasks.length ? Math.round((data.tasks.filter(x => x.done).length / data.tasks.length) * 100) : 0;
  const allDone = data.tasks.length > 0 && data.tasks.every(x => x.done);
  const toggleTask = (id: string) => setData(prev => ({ ...prev, tasks: prev.tasks.map(x => (x.id === id ? { ...x, done: !x.done } : x)) }));
  const [deleting, setDeleting] = useState(false);
  const remove = async () => {
    if (!onDelete || deleting) return;
    if (!await confirm({ title: `Delete ${data.job_no}?`, message: 'The job card is deleted. This cannot be undone.', confirmLabel: 'Delete', destructive: true })) return;
    setDeleting(true);
    try { await onDelete(data); toast.success(`${data.job_no} was deleted.`); onClose(); }
    catch (e) { toast.error(`The job card was not deleted: ${(e as Error).message}`); }
    finally { setDeleting(false); }
  };

  return (
    <>
      <FormDialog
        // The sign-off gate is a separate modal; step aside while it is open so only one trap is active.
        open={!signOffOpen}
        onOpenChange={open => { if (!open) onClose(); }}
        title={data.title}
        description={`${data.job_no} · ${[data.equipment_name, data.section].filter(Boolean).join(' · ')}`}
        size="lg"
        submitLabel="Save changes"
        onSubmit={async () => { await onSave(data); toast.success(`${data.job_no} was saved.`); }}
        secondaryAction={allDone && data.status !== 'completed' ? <Button icon="check" onClick={() => setSignOffOpen(true)}>Supervisor sign-off</Button> : undefined}
      >
        <div className="flex flex-wrap items-center gap-2"><PriorityBadge value={data.priority} /><StatusTag value={data.status} /></div>
        <FactList columns={3} aria-label="Assignment">
          <Fact label="Assigned to">{data.assigned_to}</Fact>
          <Fact label="Supervisor">{data.supervisor}</Fact>
          <Fact label="Scheduled">{data.scheduled_date ? formatDate(data.scheduled_date) : ''}</Fact>
          <Fact label="Labour hours">{`${data.labour_hours ?? 0} h`}</Fact>
        </FactList>
        {data.description && <p className="font-sans text-body text-ink-muted">{data.description}</p>}

        <section aria-labelledby="jc-tasks">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 id="jc-tasks" className="font-display text-title font-semibold text-ink">Tasks</h3>
            {data.tasks.length > 0 && <Progress value={progress} label="Tasks done" className="w-40" />}
          </div>
          {data.tasks.length === 0 ? <p className="font-sans text-body-sm text-ink-muted">This job card has no tasks.</p> : (
            <ul className="flex flex-col gap-1.5">
              {data.tasks.map((task, index) => (
                <li key={task.id} className="rounded-control border border-line-subtle bg-surface px-3 py-2">
                  <Checkbox checked={task.done} onChange={() => toggleTask(task.id)} label={<span className={task.done ? 'text-ink-muted line-through' : ''}>{index + 1}. {task.description}</span>} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {data.parts_used.length > 0 && (
          <section aria-labelledby="jc-parts">
            <h3 id="jc-parts" className="mb-2 font-display text-title font-semibold text-ink">Parts used</h3>
            <ul className="flex flex-col gap-1.5">
              {data.parts_used.map(part => (
                <li key={part.id} className="flex items-center gap-3 rounded-control border border-line-subtle bg-surface-subtle px-3 py-2 font-sans text-body-sm">
                  <span className="w-24 shrink-0 font-mono text-caption text-ink-muted">{part.part_no}</span>
                  <span className="min-w-0 flex-1 text-ink">{part.description}</span>
                  <span className="tabular text-ink-muted">×{part.qty}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Status">
            <Select aria-label="Job card status" value={data.status} onValueChange={status => setData(prev => ({ ...prev, status: status as JCStatus }))} options={(Object.keys(STATUS) as JCStatus[]).map(s => ({ value: s, label: STATUS[s].label }))} />
          </Field>
          <Field label="Labour hours">
            <Input type="number" step="0.5" min="0" inputMode="decimal" value={data.labour_hours ?? 0} onChange={event => setData(prev => ({ ...prev, labour_hours: Number(event.target.value) }))} />
          </Field>
        </div>
        {data.notes !== undefined && (
          <Field label="Notes" optional><Textarea rows={3} value={data.notes} onChange={event => setData(prev => ({ ...prev, notes: event.target.value }))} /></Field>
        )}
        {onDelete ? (
          <div className="flex justify-start border-t border-line-subtle pt-4">
            <Button variant="danger" pending={deleting} onClick={() => void remove()}>Delete job card</Button>
          </div>
        ) : null}
      </FormDialog>
      {signOffOpen && (
        <ApprovalGate
          title="Supervisor sign-off"
          description={`${data.job_no} — ${data.title}`}
          actionLabel="Sign and close job card"
          requiredRole="manager"
          variant="sign"
          onConfirm={async sig => {
            await onSave({ ...data, status: 'completed' as const, sign_off_by: sig.signerName } as JobCard);
            toast.success(`${data.job_no} was signed off and closed.`);
            onClose();
          }}
          onCancel={() => setSignOffOpen(false)}
        />
      )}
    </>
  );
}

type Filter = JCStatus | 'all';

const JOB_TYPES: { value: JCType; label: string }[] = [
  { value: 'corrective', label: 'Corrective' }, { value: 'preventive', label: 'Preventive' },
  { value: 'predictive', label: 'Predictive' }, { value: 'shutdown', label: 'Shutdown' }, { value: 'project', label: 'Project' },
];

/** Next JC-### number after the highest one already on the register. */
const nextJobNo = (records: JobCard[]) => {
  const max = records.reduce((m, r) => {
    const n = Number(/^JC-(\d+)$/.exec(r.job_no || '')?.[1]);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  return `JC-${String(max + 1).padStart(3, '0')}`;
};

const EMPTY_CREATE = { title: '', equipment_name: '', type: 'corrective' as JCType, priority: 'medium' as Priority, section: '', assigned_to: '', supervisor: '', scheduled_date: '', description: '', notes: '' };

function NewJobCardDialog({ open, jobNo, onOpenChange, onCreate }: { open: boolean; jobNo: string; onOpenChange: (open: boolean) => void; onCreate: (form: typeof EMPTY_CREATE) => Promise<void> }) {
  const [form, setForm] = useState(EMPTY_CREATE);
  const [touched, setTouched] = useState(false);
  const set = (patch: Partial<typeof EMPTY_CREATE>) => setForm(current => ({ ...current, ...patch }));

  const submit = async () => {
    setTouched(true);
    if (!form.title.trim()) return false;
    await onCreate(form);
    setForm(EMPTY_CREATE);
    setTouched(false);
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title="New job card" description={`${jobNo} · a title is required; everything else can be filled in later.`} submitLabel="Create job card" onSubmit={submit}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Title" required className="sm:col-span-2" error={touched && !form.title.trim() ? 'Enter the job title.' : undefined}>
          <Input value={form.title} onChange={event => set({ title: event.target.value })} placeholder="For example, Replace conveyor belt" />
        </Field>
        <Field label="Equipment"><Input value={form.equipment_name} onChange={event => set({ equipment_name: event.target.value })} /></Field>
        <Field label="Section"><Input value={form.section} onChange={event => set({ section: event.target.value })} /></Field>
        <Field label="Type">
          <Select aria-label="Job card type" value={form.type} onValueChange={type => set({ type: type as JCType })} options={JOB_TYPES} />
        </Field>
        <Field label="Priority">
          <Select aria-label="Job card priority" value={form.priority} onValueChange={priority => set({ priority: priority as Priority })} options={(Object.keys(PRIORITY) as Priority[]).map(p => ({ value: p, label: PRIORITY[p].label }))} />
        </Field>
        <Field label="Assigned to" optional><PersonNameInput value={form.assigned_to} onChange={v => set({ assigned_to: v })} placeholder="Type to search employees" /></Field>
        <Field label="Supervisor" optional><PersonNameInput value={form.supervisor} onChange={v => set({ supervisor: v })} placeholder="Type to search employees" /></Field>
        <Field label="Scheduled date" optional><Input type="date" value={form.scheduled_date} onChange={event => set({ scheduled_date: event.target.value })} /></Field>
        <Field label="Description" optional className="sm:col-span-2">
          <Textarea rows={3} value={form.description} onChange={event => set({ description: event.target.value })} />
        </Field>
        <Field label="Notes" optional className="sm:col-span-2">
          <Textarea rows={2} value={form.notes} onChange={event => set({ notes: event.target.value })} />
        </Field>
      </div>
    </FormDialog>
  );
}

function JobCardsContent() {
  const { scope } = useAuth();
  const list = useApiList<JobCard>('/api/job-cards');
  const records = list.items;
  const { loading, error, errorStatus, loaded } = list;
  const refetch = () => { void list.refetch(); };
  const create = async (body: Partial<JobCard>) => {
    const created = await api.post<JobCard>('/api/job-cards', body);
    list.commitItems(prev => [created, ...prev]);
  };
  const update = async (id: JobCard['id'], body: Partial<JobCard>) => {
    const updated = await api.patch<JobCard>(`/api/job-cards/${id}`, body);
    list.commitItems(prev => prev.map(item => (item.id === id ? updated : item)));
  };
  const removeCard = async (jc: JobCard) => {
    await api.delete(`/api/job-cards/${jc.id}`);
    list.commitItems(prev => prev.filter(item => item.id !== jc.id));
  };
  const [selected, setSelected] = useState<JobCard | null>(null);
  const [adding, setAdding] = useState(false);

  const createCard = async (form: typeof EMPTY_CREATE) => {
    const jobNo = nextJobNo(records);
    await create({ ...form, job_no: jobNo, status: 'open', tasks: [], parts_used: [], labour_hours: 0 });
    toast.success(`${jobNo} was created.`);
    await list.refetch();
  };
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const listCalm = JSON.stringify([search, filter]);

  // A failed request must never read as "no job cards": the list hook reports
  // loaded/error/errorStatus itself, and DataRegion derives the honest state.

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: records.length, open: 0, in_progress: 0, on_hold: 0, completed: 0, cancelled: 0 };
    records.forEach(r => { if (r.status in c) c[r.status] += 1; });
    return c;
  }, [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter(c => (filter === 'all' || c.status === filter)
      && (!q || c.title?.toLowerCase().includes(q) || c.equipment_name?.toLowerCase().includes(q) || c.job_no?.toLowerCase().includes(q)));
  }, [records, filter, search]);

  const status = deriveDataStatus({ loaded, loading, error, errorStatus, count: filtered.length, transient: isTransientStatus(errorStatus) });
  const options = (['all', 'open', 'in_progress', 'on_hold', 'completed'] as const).map(s => ({ value: s, label: `${s === 'all' ? 'All' : STATUS[s].label} (${counts[s]})` }));

  const bulk = useBulkSelection(records, filtered, rowId);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Operations and maintenance' }, { label: 'Job cards' }]}
        title="Job cards"
        description={scope ? `Work order and job card management. \u2014 showing ${scope} only.` : 'Work order and job card management.'}
        actions={<Button variant="primary" icon="plus" onClick={() => setAdding(true)}>New job card</Button>}
      />

      <Toolbar
        trailing={filtered.length > 0 && (
          <DownloadButton
            data={filtered as unknown as Record<string, unknown>[]}
            columns={exportColumns}
            filename={exportFilename('Job_Cards')}
            title="Job Cards"
            statusColumn="status"
            statusColor={(_v, row) => EXPORT_TONE_HEX[statusMeta(row.status as string).tone]}
          />
        )}
      >
        <SearchField value={search} onValueChange={setSearch} placeholder="Search job number, title or equipment" wrapperClassName="min-w-56 max-w-md flex-1" />
        <Segmented label="Status" value={filter} onValueChange={setFilter} options={options} />
      </Toolbar>

      <BulkBar {...bulk.bar} actions={<><DownloadButton size="sm" label="Download selected" data={bulk.chosen as unknown as Record<string, unknown>[]} columns={exportColumns} filename={exportFilename('Job_Cards')} title="Job Cards" statusColumn="status" statusColor={(_v, row) => EXPORT_TONE_HEX[statusMeta(row.status as string).tone]} /></>} />
      <DataRegion
        status={status}
        subject="job cards"
        error={error}
        onRetry={() => refetch()}
        empty={filter !== 'all' || search
          ? <EmptyState icon="search" title="No job cards match" description="Try a different search or status." action={<Button onClick={() => { setFilter('all'); setSearch(''); }}>Clear filters</Button>} />
          : scope ? <EmptyState icon="task" title={`No ${scope} job cards yet`} description="Create the first job card to start the register." action={<Button variant="primary" icon="plus" onClick={() => setAdding(true)}>New job card</Button>} /> : <EmptyState icon="task" title="No job cards yet" description="Create the first job card to start the register." action={<Button variant="primary" icon="plus" onClick={() => setAdding(true)}>New job card</Button>} />}
      >
        <DataTable {...bulk.table} rowSelectLabel={r => `Select job card ${r.id}`} stillKey={listCalm} caption="Job cards" rows={filtered} columns={COLUMNS} getRowId={jc => String(jc.id)} onRowActivate={setSelected} rowActions={jc => <Button size="sm" variant="ghost" onClick={() => setSelected(jc)} aria-label={`View job card ${jc.job_no}: ${jc.title}`}>View</Button>} />
      </DataRegion>

      {selected && <JobCardDetail key={selected.id} jc={selected} onClose={() => setSelected(null)} onSave={async updated => { await update(updated.id, { ...updated, expected_updated_at: selected?.updated_at }); await list.refetch(); }} onDelete={removeCard} />}
      {adding && <NewJobCardDialog open={adding} jobNo={nextJobNo(records)} onOpenChange={setAdding} onCreate={createCard} />}
    </div>
  );
}

export default function JobCardsPage() {
  return <AppShell migrated><JobCardsContent /></AppShell>;
}
