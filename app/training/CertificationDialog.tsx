// app/training/CertificationDialog.tsx — add/edit certification form.
// Register matches freeze the official designation/section/department onto the
// record at save time; hand-typed contractor rows are saved as written.
'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { FileField } from '@/components/shared/FileField';
import { Checkbox, Field, FormDialog, Input, PersonNameInput, Select, Textarea } from '@/components/ui-system';
import { useEmployees } from '@/hooks/useLookups';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';
import { GRADES, normalizeEmployeeId, windowError } from './calcTrainingBulk';
import { StatusTag, daysUntilExpiry } from './certificationStatus';
import type { Certification, FormState } from './types';
import { createCertification, updateCertification } from './useTrainingData';

const EMPTY_FORM: FormState = { employee_name: '', employee_id: '', department: '', designation: '', section: '', certification_name: '', provider: '', start_date: '', completion_date: '', expiry_date: '', no_expiry: false, required_refresher: '', grade: '', details: '', trainers: '', venue: '', certificate_file: null };

export function CertificationDialog({ cert, open, onOpenChange, onSaved }: { cert: Certification | null; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [touched, setTouched] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  useResetOnOpen(dialogKey(open, cert?.id), () => {
    setTouched(false);
    setAdvanced(false);
    setForm(cert ? { employee_name: cert.employee_name, employee_id: cert.employee_id, department: cert.department ?? '', designation: cert.snapshot_designation ?? '', section: cert.snapshot_section ?? '', certification_name: cert.certification_name, provider: cert.provider ?? '', start_date: cert.start_date ?? '', completion_date: cert.completion_date ?? cert.training_date ?? '', expiry_date: cert.expiry_date ?? '', no_expiry: cert.expiry_date == null, required_refresher: cert.required_refresher ?? '', grade: cert.grade ?? '', details: cert.details ?? '', trainers: cert.trainers ?? '', venue: cert.venue ?? '', certificate_file: null } : EMPTY_FORM);
  });
  const set = (patch: Partial<FormState>) => setForm(current => ({ ...current, ...patch }));
  const missing = (value: string, message: string) => (touched && !value.trim() ? message : undefined);
  // The live register row for whatever ID is typed or picked — exact personnel-number
  // match only, so hand-typed contractor rows never borrow someone else's details.
  const employees = useEmployees();
  const match = employees.find(e => normalizeEmployeeId(e.employee_id) === normalizeEmployeeId(form.employee_id));
  const trade = String(match?.designation ?? match?.position ?? form.designation ?? '');
  const section = String(match?.section ?? form.section ?? '');
  const nationalId = match?.id_number != null ? String(match.id_number) : '';
  const registerDept = String(match?.department ?? '');
  const days = form.no_expiry ? null : form.expiry_date ? daysUntilExpiry(form.expiry_date) : null;
  const previewStatus = form.no_expiry ? 'Valid' : days === null ? null : days < 0 ? 'Expired' : days <= 90 ? 'Due Soon' : 'Valid';
  // The completion date is the duplicate guard's key, falling back to the
  // start date (and, for legacy rows, the old training date) when unset.
  const keyDate = form.completion_date || form.start_date;
  const windowErr = windowError(form.start_date, form.completion_date);
  const expiryOrderError = !form.no_expiry && !!keyDate && !!form.expiry_date && form.expiry_date < keyDate;
  const dateOrderError = expiryOrderError || !!windowErr;

  const submit = async () => {
    setTouched(true);
    if (!form.employee_name.trim() || !form.employee_id.trim() || !form.certification_name.trim() || (!form.no_expiry && !form.expiry_date) || dateOrderError) return false;
    const fd = new FormData();
    fd.append('employee_name', form.employee_name);
    fd.append('employee_id', form.employee_id);
    fd.append('department', match ? registerDept : form.department);
    fd.append('certification_name', form.certification_name);
    fd.append('provider', form.provider);
    if (form.start_date) fd.append('start_date', form.start_date);
    if (form.completion_date) fd.append('completion_date', form.completion_date);
    if (keyDate) fd.append('training_date', keyDate);
    if (form.grade) fd.append('grade', form.grade);
    if (form.details.trim()) fd.append('details', form.details.trim());
    if (form.trainers.trim()) fd.append('trainers', form.trainers.trim());
    if (form.venue.trim()) fd.append('venue', form.venue.trim());
    if (!form.no_expiry && form.expiry_date) fd.append('expiry_date', form.expiry_date);
    if (cert && form.no_expiry) fd.append('no_expiry', 'true');
    fd.append('required_refresher', form.required_refresher);
    if (form.certificate_file) fd.append('certificate_file', form.certificate_file);
    if (cert) await updateCertification(cert.id, fd); else await createCertification(fd);
    toast.success(`${form.certification_name} was saved for ${form.employee_name}.`);
    onSaved();
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={cert ? 'Edit certification' : 'Add certification'} description="Employee name, employee ID, certification and expiry date are required." submitLabel={cert ? 'Save changes' : 'Save certification'} onSubmit={submit} size="lg" zoomId={cert ? undefined : 'training:new'}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Employee name" required error={missing(form.employee_name, 'Enter the employee name.')}><PersonNameInput value={form.employee_name} onChange={v => set({ employee_name: v, designation: '', section: '' })} onPick={e => set({ employee_name: [e.first_name, e.last_name].filter(Boolean).join(' ') || String((e.full_name ?? e.name) ?? ''), employee_id: String(e.employee_id ?? ''), ...(e.department ? { department: String(e.department) } : {}), designation: String(e.designation ?? e.position ?? ''), section: String(e.section ?? '') })} /></Field>
        <Field label="Employee ID" required error={missing(form.employee_id, 'Enter the employee ID.')}><Input value={form.employee_id} onChange={e => set({ employee_id: e.target.value, designation: '', section: '' })} placeholder="For example, E001" /></Field>
        {match ? (
          <div className="rounded-control border border-line-subtle bg-surface-subtle p-3 sm:col-span-2" aria-live="polite">
            <p className="font-sans text-body-sm text-ink">
              {[trade, section, registerDept].filter(v => v.trim()).join(' · ')}{nationalId ? ` · ID ${nationalId}` : ''}
            </p>
            <p className="font-sans text-caption text-ink-muted">From the employee register — these official values are frozen onto this record when saved. Later register changes will not alter it.</p>
          </div>
        ) : (
          <p className="font-sans text-body-sm text-ink-muted sm:col-span-2">No register match yet — pick a name above, or this is saved as written.</p>
        )}
        {!match && (
          <Field label="Department" optional><Input value={form.department} onChange={e => set({ department: e.target.value })} /></Field>
        )}
        <Field label="Certification name" required error={missing(form.certification_name, 'Enter the certification name.')}><Input value={form.certification_name} onChange={e => set({ certification_name: e.target.value })} placeholder="For example, First aid and CPR" /></Field>
        <Field label="Provider" optional><Input value={form.provider} onChange={e => set({ provider: e.target.value })} placeholder="For example, TechEdge" /></Field>
        <Field label="Start date" optional error={windowErr}><Input type="date" value={form.start_date} onChange={e => set({ start_date: e.target.value })} /></Field>
        <Field label="Completion date" optional error={windowErr ?? (expiryOrderError ? 'The expiry date is before the completion date.' : undefined)}><Input type="date" value={form.completion_date} onChange={e => set({ completion_date: e.target.value })} /></Field>
        <Field label="Result" optional><Select value={form.grade} onValueChange={v => set({ grade: v })} options={[{ value: '', label: 'Not recorded' }, ...GRADES.map(g => ({ value: g, label: g }))]} /></Field>
        <Field label="Trainers" optional><Input value={form.trainers} onChange={e => set({ trainers: e.target.value })} placeholder="For example, T. Nkomo, S. Dube" /></Field>
        <Field label="Venue" optional><Input value={form.venue} onChange={e => set({ venue: e.target.value })} placeholder="For example, TechEdge Training Centre" /></Field>
        <Field label="Training details" optional className="sm:col-span-2" description="The specific skills covered, in addition to the certification name."><Textarea value={form.details} onChange={e => set({ details: e.target.value })} rows={3} placeholder="For example, Winder brake testing, rope inspection and emergency procedures" /></Field>
        <div className="sm:col-span-2">
          <Checkbox label="Does not expire" description="Some trainings have no expiry date." checked={form.no_expiry} onChange={e => set({ no_expiry: e.target.checked })} />
        </div>
        {!form.no_expiry && (
          <Field label="Expiry date" required error={touched && !form.expiry_date ? 'Choose the expiry date.' : undefined}><Input type="date" value={form.expiry_date} onChange={e => set({ expiry_date: e.target.value })} /></Field>
        )}
        <div className="flex flex-col gap-4 sm:col-span-2">
          <Field label="Certificate document" optional description={cert?.certificate_url && !form.certificate_file ? 'A file is already attached. Choosing a new one replaces it.' : 'The individual certificate for this person (PDF or image). A group attendance sheet is not a certificate.'}>
            <FileField variant="field" accept=".pdf,.jpg,.jpeg,.png" onFiles={files => set({ certificate_file: files?.[0] ?? null })} />
          </Field>
          <Checkbox label="Refresher" description="A required refresher for this certification." checked={advanced} onChange={e => setAdvanced(e.target.checked)} />
        </div>
        {advanced && (
            <Field label="Required refresher" optional className="sm:col-span-2"><Input value={form.required_refresher} onChange={e => set({ required_refresher: e.target.value })} placeholder="For example, BLS refresher" /></Field>
        )}
        {form.no_expiry ? (
          <div className="flex flex-wrap items-center gap-3 rounded-control border border-line-subtle bg-surface-subtle p-3 sm:col-span-2">
            <span className="font-sans text-body-sm text-ink-muted">Status once saved:</span>
            <StatusTag status="Valid" />
            <span className="font-sans text-body-sm text-ink-muted">Does not expire</span>
          </div>
        ) : previewStatus && days !== null && (
          <div className="flex flex-wrap items-center gap-3 rounded-control border border-line-subtle bg-surface-subtle p-3 sm:col-span-2">
            <span className="font-sans text-body-sm text-ink-muted">Status once saved:</span>
            <StatusTag status={previewStatus} />
            <span className="font-sans text-body-sm text-ink-muted">{days < 0 ? `${Math.abs(days)} days overdue` : `${days} days remaining`}</span>
          </div>
        )}
      </div>
    </FormDialog>
  );
}
