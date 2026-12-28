// app/requisitions/SageReferences.tsx — the Sage references subtab: a small
// lookup register for requisition numbers already issued by Sage X3. Four
// inputs only (requester, items/reason, Sage number, signed marker). The
// signed marker is the clerk's observation, not a signature or a procurement
// status. Existing requisitions are untouched by this tab.
'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button, Checkbox, DataRegion, EmptyState, Field, FormDialog, IconButton, Input, PersonPicker, SearchField, StatusBadge, Textarea, deriveDataStatus, isTransientStatus } from '@/components/ui-system';
import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import { formatDate } from '@/lib/format';
import type { EmployeeLookup } from '@/hooks/useLookups';

export interface SageReference {
  id: string;
  requesterDbId: number;
  requesterEmployeeId: string;
  requesterName: string;
  requesterSection: string;
  itemsText: string;
  sageNumber: string;
  signed: boolean;
  createdAt: string;
  updatedAt: string;
}

const fromBackend = (d: Record<string, unknown>): SageReference => ({
  id: String(d.id),
  requesterDbId: Number(d.requester_employee_db_id ?? 0),
  requesterEmployeeId: String(d.requester_employee_id ?? ''),
  requesterName: String(d.requester_name ?? ''),
  requesterSection: String(d.requester_section ?? ''),
  itemsText: String(d.items_text ?? ''),
  sageNumber: String(d.sage_number ?? ''),
  signed: Boolean(d.signed),
  createdAt: String(d.created_at ?? ''),
  updatedAt: String(d.updated_at ?? ''),
});

async function copyText(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast.success(done); }
  catch { toast.error('Copy did not work in this browser. Select the number and copy it by hand.'); }
}

type SageForm = { person: EmployeeLookup | null; personName: string; itemsText: string; sageNumber: string; signed: boolean };
const emptySageForm = (): SageForm => ({ person: null, personName: '', itemsText: '', sageNumber: '', signed: false });

function SageDialog({ record, open, onOpenChange, onSaved }: { record?: SageReference; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<SageForm>(emptySageForm);
  const [touched, setTouched] = useState(false);
  const [dupName, setDupName] = useState<string | null>(null);
  const set = (p: Partial<SageForm>) => setForm(f => ({ ...f, ...p }));

  const openForm = () => {
    setTouched(false); setDupName(null);
    setForm(record ? {
      person: null, personName: record.requesterName, itemsText: record.itemsText, sageNumber: record.sageNumber, signed: record.signed,
    } : emptySageForm());
  };

  const checkDuplicate = async (value: string) => {
    const number = value.trim();
    if (!number) { setDupName(null); return; }
    try {
      const res = await api.get<{ exists: boolean; id?: number; requester_name?: string }>(`/api/requisitions/sage-references/check?sage_number=${encodeURIComponent(number)}`);
      setDupName(res.exists && String(res.id) !== record?.id ? (res.requester_name || 'someone else') : null);
    } catch { setDupName(null); /* the server still refuses a duplicate on save */ }
  };

  const submit = async () => {
    setTouched(true);
    const dbId = form.person ? Number(form.person.id) : record?.requesterDbId;
    if (!dbId || !form.itemsText.trim() || !form.sageNumber.trim() || dupName) return false;
    const body = { requester_employee_db_id: dbId, items_text: form.itemsText.trim(), sage_number: form.sageNumber.trim(), signed: form.signed };
    if (record) await api.patch(`/api/requisitions/sage-references/${record.id}`, { ...body, expected_updated_at: record.updatedAt || undefined });
    else await api.post('/api/requisitions/sage-references', body);
    toast.success(record ? 'Sage reference updated.' : 'Sage reference saved.');
    onSaved();
  };

  return (
    <FormDialog open={open} onOpenChange={o => { if (o) openForm(); onOpenChange(o); }} title={record ? `Edit Sage reference ${record.sageNumber}` : 'New Sage reference'} description="The number Sage already issued, who asked, and what it is for." submitLabel={record ? 'Save changes' : 'Save reference'} onSubmit={submit}>
      <div className="flex flex-col gap-4">
        <Field label="Requester" required error={touched && !form.person && !record ? 'Pick the requester from Personnel.' : undefined}>
          <PersonPicker label="Requester" name={form.personName} placeholder="Type a name or employee number"
            onPick={p => set({ person: p, personName: p ? `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || String(p.name ?? '') : '' })} />
        </Field>
        <Field label="Items or reason" required error={touched && !form.itemsText.trim() ? 'Enter the items or the reason.' : undefined}>
          <Textarea rows={2} value={form.itemsText} onChange={e => set({ itemsText: e.target.value })} placeholder="For example, cable glands and lugs for the winder panel" />
        </Field>
        <Field label="Sage requisition number" required error={(touched && !form.sageNumber.trim() ? 'Paste the number Sage issued.' : undefined) || (dupName ? `Already recorded for ${dupName}. Find it in the list instead.` : undefined)}>
          <Input value={form.sageNumber} onChange={e => set({ sageNumber: e.target.value })} onBlur={e => void checkDuplicate(e.target.value)} placeholder="Paste the exact Sage number" autoComplete="off" />
        </Field>
        <Checkbox label="Signed" description="The clerk has seen it signed. This is an observation only, not the signature itself." checked={form.signed} onChange={e => set({ signed: e.target.checked })} />
      </div>
    </FormDialog>
  );
}

export function SageReferences() {
  const list = useApiList<Record<string, unknown>, SageReference>('/api/requisitions/sage-references', fromBackend);
  const [search, setSearch] = useState('');
  const [signedOnly, setSignedOnly] = useState<'all' | 'signed' | 'not'>('all');
  const [editing, setEditing] = useState<SageReference | undefined>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return list.items.filter(r => (signedOnly === 'all' || (signedOnly === 'signed') === r.signed)
      && (!q || r.requesterName.toLowerCase().includes(q) || r.requesterEmployeeId.toLowerCase().includes(q) || r.sageNumber.toLowerCase().includes(q) || r.itemsText.toLowerCase().includes(q)));
  }, [list.items, search, signedOnly]);

  const status = deriveDataStatus({ loaded: list.loaded, loading: list.loading, error: list.error, errorStatus: list.errorStatus, count: filtered.length, transient: isTransientStatus(list.errorStatus) });

  const toggleSigned = async (r: SageReference) => {
    setBusyId(r.id);
    try {
      await api.patch(`/api/requisitions/sage-references/${r.id}`, { signed: !r.signed, expected_updated_at: r.updatedAt || undefined });
      toast.success(r.signed ? 'Marked as not signed.' : 'Marked as signed.');
      await list.refetch();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'The signed marker could not be saved.'); }
    finally { setBusyId(null); }
  };

  const share = (r: SageReference) => copyText(
    `Hi ${r.requesterName}, your Sage requisition number for ${r.itemsText} is ${r.sageNumber}. ${r.signed ? 'It has been signed.' : 'It is not signed yet.'}`,
    'Message copied. Paste it to the requester.',
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchField value={search} onValueChange={setSearch} placeholder="Search requester, number, Sage number or items" wrapperClassName="min-w-56 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
        <div className="flex gap-1" role="group" aria-label="Signed filter">
          {([['all', 'All'], ['not', 'Not signed'], ['signed', 'Signed']] as const).map(([v, label]) => (
            <Button key={v} size="sm" variant={signedOnly === v ? 'primary' : 'secondary'} aria-pressed={signedOnly === v} onClick={() => setSignedOnly(v)}>{label}</Button>
          ))}
        </div>
        <span className="flex-1" />
        <Button variant="primary" icon="plus" onClick={() => { setEditing(undefined); setDialogOpen(true); }}>New reference</Button>
      </div>
      <DataRegion status={status} subject="Sage references" error={list.error} onRetry={() => list.refetch()}
        empty={<EmptyState icon="search" title={search || signedOnly !== 'all' ? 'No Sage references match' : 'No Sage references yet'} description={search || signedOnly !== 'all' ? 'Try a different search.' : 'Save the first Sage number so it can be found again.'} action={<Button variant="primary" icon="plus" onClick={() => { setEditing(undefined); setDialogOpen(true); }}>New reference</Button>} />}>
        <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
          {filtered.map(r => (
            <li key={r.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-sans text-body font-medium text-ink">{r.requesterName}{r.requesterEmployeeId && <span className="ml-2 text-ink-muted tabular">{r.requesterEmployeeId}</span>}</p>
                <p className="truncate font-sans text-body-sm text-ink-muted" title={r.itemsText}>{r.itemsText}</p>
                <p className="font-sans text-caption text-ink-muted">{formatDate(r.createdAt.slice(0, 10))}{r.requesterSection ? ` · ${r.requesterSection}` : ''}</p>
              </div>
              <button type="button" className="focus-ring shrink-0 rounded-control bg-surface-subtle px-3 py-2 text-left font-sans text-body font-semibold tabular text-ink" title="Copy the Sage number" onClick={() => void copyText(r.sageNumber, 'Sage number copied.')}>{r.sageNumber}</button>
              <StatusBadge tone={r.signed ? 'success' : 'warning'}>{r.signed ? 'Signed' : 'Not signed'}</StatusBadge>
              <div className="flex shrink-0 items-center gap-1">
                <Button size="sm" variant="secondary" disabled={busyId === r.id} onClick={() => void toggleSigned(r)}>{r.signed ? 'Mark not signed' : 'Mark signed'}</Button>
                <IconButton icon="submitted" variant="ghost" label={`Copy a message for ${r.requesterName}`} onClick={() => void share(r)} />
                <IconButton icon="edit" variant="ghost" label={`Edit Sage reference ${r.sageNumber}`} onClick={() => { setEditing(r); setDialogOpen(true); }} />
              </div>
            </li>
          ))}
        </ul>
      </DataRegion>
      <SageDialog record={editing} open={dialogOpen} onOpenChange={setDialogOpen} onSaved={() => list.refetch()} />
    </div>
  );
}
