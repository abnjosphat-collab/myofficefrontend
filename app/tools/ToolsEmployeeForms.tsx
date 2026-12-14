'use client';

import { useState, type FormEvent } from 'react';
import { Button, Checkbox, Field, Icon, Input, useRefusedSubmit } from '@/components/ui-system';
import { TRADE_SECTIONS, type Employee } from './prototype';
import { Footer, SuggestField } from './ToolsForms';

export function EmployeeNumberForm({ employee, onSave, onCancel }: { employee: Employee; onSave: (employeeNumber: string | null) => void | Promise<void>; onCancel: () => void }) {
  const [number, setNumber] = useState(employee.employeeNumber ?? '');
  const [unknown, setUnknown] = useState(employee.employeeNumber == null);
  const [error, setError] = useState<string | undefined>(undefined);
  const { formRef, refused } = useRefusedSubmit();
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    // Checked here, not by the browser (the form is noValidate): a quiet message under the field instead of the browser's bubble.
    if (!unknown && !number.trim()) { setError('Enter the employee ID or number.'); refused(); return; }
    setSaving(true);
    try {
      await onSave(unknown ? null : number.trim());
    } finally {
      setSaving(false);
    }
  }
  return (
    <form ref={formRef} className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <p className="flex items-center gap-2 font-sans text-body-sm text-ink-muted"><Icon name="user" size="sm" /><span><strong className="text-ink">{employee.name}</strong> · {employee.department}</span></p>
      <Field label="Employee ID / number" required={!unknown} error={error}>
        <Input aria-label="Employee ID or number" value={number} disabled={unknown} onChange={event => { setNumber(event.target.value); setError(undefined); }} placeholder="EMP-001" />
      </Field>
      <Checkbox label="No mine number yet" checked={unknown} onChange={event => { setUnknown(event.target.checked); setError(undefined); }} />
      <Footer><Button type="button" onClick={onCancel}>Cancel</Button><Button type="submit" variant="primary" pending={saving}>{saving ? 'Saving…' : 'Save number'}</Button></Footer>
    </form>
  );
}

/** Set (or clear) the trade section that grants this person eligibility by section. */
export function EmployeeSectionForm({ employee, onSave, onCancel }: { employee: Employee; onSave: (section: string | null) => void | Promise<void>; onCancel: () => void }) {
  const [section, setSection] = useState(employee.section ?? '');
  const [unknown, setUnknown] = useState(employee.section == null);
  const [error, setError] = useState<string | undefined>(undefined);
  const { formRef, refused } = useRefusedSubmit();
  const [saving, setSaving] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!unknown && !section.trim()) { setError('Enter the trade section.'); refused(); return; }
    setSaving(true);
    try {
      await onSave(unknown ? null : section.trim());
    } finally {
      setSaving(false);
    }
  }
  return (
    <form ref={formRef} className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <p className="flex items-center gap-2 font-sans text-body-sm text-ink-muted"><Icon name="user" size="sm" /><span><strong className="text-ink">{employee.name}</strong> · {employee.department}</span></p>
      <SuggestField label="Trade section" required={!unknown} error={error} options={TRADE_SECTIONS} value={section} disabled={unknown} onChange={value => { setSection(value); setError(undefined); }} historyKey="tools.section" />
      <Checkbox label="No trade section" checked={unknown} onChange={event => { setUnknown(event.target.checked); setError(undefined); }} />
      <Footer><Button type="button" onClick={onCancel}>Cancel</Button><Button type="submit" variant="primary" pending={saving}>{saving ? 'Saving…' : 'Save section'}</Button></Footer>
    </form>
  );
}
