// app/visitor-passes/page.tsx — visitor gate passes (Annoyances). The paper
// pass becomes a register entry: prepare a draft, issue it for signatures
// (printed here, marked as a local layout until the site approves its official
// gate-pass template), file the signed copy in Documents matched by the pass
// reference printed on the paper, then close the pass. Issued and filed
// passes are preserved; a revision is a new linked pass.
'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button, DataRegion, EmptyState, Field, FormDialog, Input, LoadingPulse, Notice, PageHeader, PersonPicker, SearchField, StatusBadge, Textarea, deriveDataStatus, isTransientStatus } from '@/components/ui-system';
import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import { formatDate } from '@/lib/format';
import { todayLocal } from '@/lib/dates';
import { printTable } from '@/app/documents/viewer/printing';
import type { EmployeeLookup } from '@/hooks/useLookups';

type PassStatus = 'draft' | 'issued' | 'signed_filed' | 'closed';
interface VisitorPass {
  id: string; passRef: string; visitorName: string; visitorCompany: string;
  hostDbId: number; hostName: string; hostEmployeeId: string; hostSection: string;
  purpose: string; visitDate: string; timeIn: string; timeOut: string;
  status: PassStatus; signedCopyRef: string; revisionOf: string | null; updatedAt: string;
}

const fromBackend = (d: Record<string, unknown>): VisitorPass => ({
  id: String(d.id), passRef: String(d.pass_ref ?? ''), visitorName: String(d.visitor_name ?? ''),
  visitorCompany: String(d.visitor_company ?? ''), hostDbId: Number(d.host_employee_db_id ?? 0),
  hostName: String(d.host_name ?? ''), hostEmployeeId: String(d.host_employee_id ?? ''), hostSection: String(d.host_section ?? ''),
  purpose: String(d.purpose ?? ''), visitDate: String(d.visit_date ?? ''), timeIn: String(d.time_in ?? ''),
  timeOut: String(d.time_out ?? ''), status: (d.status as PassStatus) ?? 'draft',
  signedCopyRef: String(d.signed_copy_ref ?? ''), revisionOf: d.revision_of == null ? null : String(d.revision_of),
  updatedAt: String(d.updated_at ?? ''),
});

const STATUS_LABEL: Record<PassStatus, string> = { draft: 'Draft', issued: 'Issued — awaiting signatures', signed_filed: 'Signed copy filed', closed: 'Closed' };

type PassForm = { visitorName: string; visitorCompany: string; host: EmployeeLookup | null; hostName: string; purpose: string; visitDate: string; timeIn: string; timeOut: string };
const emptyForm = (): PassForm => ({ visitorName: '', visitorCompany: '', host: null, hostName: '', purpose: '', visitDate: todayLocal(), timeIn: '', timeOut: '' });

function PassDialog({ record, open, onOpenChange, onSaved }: { record?: VisitorPass; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<PassForm>(emptyForm);
  const [touched, setTouched] = useState(false);
  const set = (p: Partial<PassForm>) => setForm(f => ({ ...f, ...p }));
  const openForm = () => {
    setTouched(false);
    setForm(record ? {
      visitorName: record.visitorName, visitorCompany: record.visitorCompany, host: null, hostName: record.hostName,
      purpose: record.purpose, visitDate: record.visitDate.slice(0, 10), timeIn: record.timeIn, timeOut: record.timeOut,
    } : emptyForm());
  };
  const submit = async () => {
    setTouched(true);
    const hostId = form.host ? Number(form.host.id) : record?.hostDbId;
    if (!form.visitorName.trim() || !hostId || !form.visitDate) return false;
    if (record) {
      await api.patch(`/api/visitor-passes/${record.id}`, {
        visitor_name: form.visitorName.trim(), visitor_company: form.visitorCompany.trim(), host_employee_db_id: hostId,
        purpose: form.purpose.trim(), visit_date: form.visitDate, time_in: form.timeIn.trim(), time_out: form.timeOut.trim(),
        expected_updated_at: record.updatedAt || undefined,
      });
      toast.success('Gate pass updated.');
    } else {
      await api.post('/api/visitor-passes', {
        visitor_name: form.visitorName.trim(), visitor_company: form.visitorCompany.trim(), host_employee_db_id: hostId,
        purpose: form.purpose.trim(), visit_date: form.visitDate, time_in: form.timeIn.trim(), time_out: form.timeOut.trim(),
      });
      toast.success('Draft gate pass prepared.');
    }
    onSaved();
  };
  return (
    <FormDialog open={open} onOpenChange={o => { if (o) openForm(); onOpenChange(o); }} title={record ? `Edit pass ${record.passRef}` : 'New gate pass'} description="Prepare the pass, issue it for signatures, then file the signed copy in Documents." submitLabel={record ? 'Save changes' : 'Prepare pass'} onSubmit={submit}>
      <div className="flex flex-col gap-4">
        <Field label="Visitor name" required error={touched && !form.visitorName.trim() ? 'Enter the visitor name.' : undefined}><Input value={form.visitorName} onChange={e => set({ visitorName: e.target.value })} /></Field>
        <Field label="Company"><Input value={form.visitorCompany} onChange={e => set({ visitorCompany: e.target.value })} placeholder="Optional" /></Field>
        <Field label="Host (your employee)" required error={touched && !form.host && !record ? 'Pick the host from Personnel.' : undefined}>
          <PersonPicker label="Host" name={form.hostName} placeholder="Type the host name or employee number" onPick={p => set({ host: p, hostName: p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || String(p.name ?? '') : '' })} />
        </Field>
        <Field label="Purpose"><Textarea rows={2} value={form.purpose} onChange={e => set({ purpose: e.target.value })} /></Field>
        <div className="flex flex-wrap gap-2">
          <Field label="Visit date" required><Input type="date" value={form.visitDate} onChange={e => set({ visitDate: e.target.value })} /></Field>
          <Field label="Time in"><Input type="time" value={form.timeIn} onChange={e => set({ timeIn: e.target.value })} /></Field>
          <Field label="Time out"><Input type="time" value={form.timeOut} onChange={e => set({ timeOut: e.target.value })} /></Field>
        </div>
      </div>
    </FormDialog>
  );
}

export default function VisitorPassesPage() {
  const list = useApiList<Record<string, unknown>, VisitorPass>('/api/visitor-passes', fromBackend);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | PassStatus>('all');
  const [editing, setEditing] = useState<VisitorPass | undefined>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filingFor, setFilingFor] = useState<VisitorPass | null>(null);
  const [copyRef, setCopyRef] = useState('');

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.items.filter(p => (filter === 'all' || p.status === filter) && (!q || `${p.passRef} ${p.visitorName} ${p.visitorCompany} ${p.hostName}`.toLowerCase().includes(q)));
  }, [list.items, search, filter]);
  const status = deriveDataStatus({ loaded: list.loaded, loading: list.loading, error: list.error, errorStatus: list.errorStatus, count: items.length, transient: isTransientStatus(list.errorStatus) });

  const act = async (p: VisitorPass, patch: Record<string, unknown>, ok: string) => {
    setBusyId(p.id);
    try { await api.patch(`/api/visitor-passes/${p.id}`, { ...patch, expected_updated_at: p.updatedAt || undefined }); toast.success(ok); await list.refetch(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'That could not be saved.'); }
    finally { setBusyId(null); }
  };

  const printPass = (p: VisitorPass) => void printTable([
    ['Visitor gate pass', p.passRef],
    ['Visitor', p.visitorName], ['Company', p.visitorCompany || '—'],
    ['Host', `${p.hostName}${p.hostEmployeeId ? ` (${p.hostEmployeeId})` : ''}`], ['Host section', p.hostSection || '—'],
    ['Purpose', p.purpose || '—'], ['Visit date', formatDate(p.visitDate)], ['Time in', p.timeIn || '—'], ['Time out', p.timeOut || '—'],
    ['Visitor signature', '________________________'], ['Host signature', '________________________'], ['Security / gate signature', '________________________'],
  ], `Visitor gate pass ${p.passRef}`, 'Local layout — use the approved site gate-pass template when it is issued. Return the signed copy for filing in Documents.');

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Visitor gate passes" description="Prepare a pass, issue it for signatures, then file the signed copy. Issued passes are preserved; changes are a new revision." actions={<Button variant="primary" icon="plus" onClick={() => { setEditing(undefined); setDialogOpen(true); }}>New gate pass</Button>} />
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={search} onValueChange={setSearch} placeholder="Search reference, visitor, company or host" wrapperClassName="min-w-56 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
        <div className="flex gap-1" role="group" aria-label="Status filter">
          <Button size="sm" variant={filter === 'all' ? 'primary' : 'secondary'} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All</Button>
          {(['draft', 'issued', 'signed_filed', 'closed'] as const).map(s => (
            <Button key={s} size="sm" variant={filter === s ? 'primary' : 'secondary'} aria-pressed={filter === s} onClick={() => setFilter(s)}>{STATUS_LABEL[s].split(' —')[0]}</Button>
          ))}
        </div>
      </div>
      {list.loading && !list.loaded ? <LoadingPulse label="Loading gate passes" /> : (
        <DataRegion status={status} subject="gate passes" error={list.error} onRetry={() => list.refetch()}
          empty={<EmptyState icon="user" title="No gate passes" description="Prepare the first pass above." action={<Button variant="primary" icon="plus" onClick={() => { setEditing(undefined); setDialogOpen(true); }}>New gate pass</Button>} />}>
          <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
            {items.map(p => (
              <li key={p.id} className="flex flex-col gap-2 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-sans text-body font-semibold tabular text-ink">{p.passRef}</span>
                  <span className="font-sans text-body text-ink">{p.visitorName}{p.visitorCompany ? ` · ${p.visitorCompany}` : ''}</span>
                  <StatusBadge tone={p.status === 'signed_filed' ? 'success' : p.status === 'issued' ? 'warning' : 'neutral'}>{STATUS_LABEL[p.status]}</StatusBadge>
                  {p.revisionOf && <StatusBadge tone="info">Revision</StatusBadge>}
                </div>
                <p className="font-sans text-caption text-ink-muted">Host {p.hostName}{p.hostEmployeeId ? ` (${p.hostEmployeeId})` : ''}{p.hostSection ? ` · ${p.hostSection}` : ''} · {formatDate(p.visitDate)}{p.timeIn ? ` · in ${p.timeIn}` : ''}{p.timeOut ? ` · out ${p.timeOut}` : ''}{p.purpose ? ` · ${p.purpose}` : ''}{p.signedCopyRef ? ` · Signed copy: ${p.signedCopyRef}` : ''}</p>
                <div className="flex flex-wrap gap-1">
                  {p.status === 'draft' && <Button size="sm" variant="primary" disabled={busyId !== null} onClick={() => void act(p, { status: 'issued' }, 'Pass issued. Print it for signatures.')}>Issue for signatures</Button>}
                  <Button size="sm" variant="secondary" icon="print" onClick={() => printPass(p)}>Print pass</Button>
                  {p.status === 'issued' && <Button size="sm" variant="secondary" onClick={() => { setFilingFor(p); setCopyRef(p.signedCopyRef); }}>File signed copy</Button>}
                  {p.status === 'signed_filed' && <Button size="sm" variant="primary" disabled={busyId !== null} pending={busyId === p.id} onClick={() => void act(p, { status: 'closed' }, 'Gate pass closed.')}>Close pass</Button>}
                  {p.status === 'draft' && <Button size="sm" variant="ghost" icon="edit" onClick={() => { setEditing(p); setDialogOpen(true); }}>Edit</Button>}
                  {p.status !== 'draft' && (
                    <Button size="sm" variant="secondary" disabled={busyId !== null} onClick={() => {
                      setBusyId(p.id);
                      void api.post('/api/visitor-passes', { visitor_name: p.visitorName, visitor_company: p.visitorCompany, host_employee_db_id: p.hostDbId, purpose: p.purpose, visit_date: p.visitDate.slice(0, 10), time_in: p.timeIn, time_out: p.timeOut, revision_of: Number(p.id) })
                        .then(() => { toast.success('Revision prepared as a new draft.'); return list.refetch(); })
                        .catch((e: unknown) => toast.error(e instanceof Error ? e.message : 'The revision could not be prepared.'))
                        .finally(() => setBusyId(null));
                    }}>New revision</Button>
                  )}
                </div>
                {filingFor?.id === p.id && (
                  <div className="flex flex-col gap-2">
                    <Notice tone="info" title="File the scan first">Upload the signed pass in Documents (name it with the pass reference {p.passRef}), then record its file name here.</Notice>
                    <div className="flex flex-wrap items-end gap-2">
                      <Field label="Signed copy file name"><Input value={copyRef} onChange={e => setCopyRef(e.target.value)} placeholder={`For example, ${p.passRef} signed.pdf`} /></Field>
                      <Button size="sm" variant="primary" disabled={!copyRef.trim() || busyId !== null} onClick={() => { void act(p, { status: 'signed_filed', signed_copy_ref: copyRef.trim() }, 'Signed copy filed.'); setFilingFor(null); }}>File it</Button>
                      <Button size="sm" variant="ghost" onClick={() => setFilingFor(null)}>Cancel</Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </DataRegion>
      )}
      <PassDialog record={editing} open={dialogOpen} onOpenChange={setDialogOpen} onSaved={() => list.refetch()} />
    </div>
  );
}
