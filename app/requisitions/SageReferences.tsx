// app/requisitions/SageReferences.tsx — the Sage reference dialog and feed behind the unified
// lookup register for requisition numbers already issued by Sage X3. Four
// inputs only (requester, items/reason, Sage number, signed marker). The
// signed marker is the clerk's observation, not a signature or a procurement
// status. Listed beside requisitions in the one unified register.
'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Checkbox, Field, FormDialog, Input, PersonPicker, Textarea } from '@/components/ui-system';
import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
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

export async function copyText(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast.success(done); }
  catch { toast.error('Copy did not work in this browser. Select the number and copy it by hand.'); }
}

type SageForm = { person: EmployeeLookup | null; personName: string; itemsText: string; sageNumber: string; signed: boolean };
const emptySageForm = (): SageForm => ({ person: null, personName: '', itemsText: '', sageNumber: '', signed: false });

export function SageDialog({ record, open, onOpenChange, onSaved }: { record?: SageReference; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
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



/** The WhatsApp-ready message for a Sage reference, shared by the register row's share action. */
export function sageShareMessage(r: SageReference): string {
  return `Hi ${r.requesterName}, your Sage requisition number for ${r.itemsText} is ${r.sageNumber}. ${r.signed ? 'It has been signed.' : 'It is not signed yet.'}`;
}

/** The Sage references feed for the unified Requisitions register. */
export function useSageReferences() {
  return useApiList<Record<string, unknown>, SageReference>('/api/requisitions/sage-references', fromBackend);
}
