// app/ppe/PPECorrectionDialog.tsx — fix a mistaken issue date (or take out a mistaken earlier issue) through a
// correction event: the history itself is never rewritten in place, the server records the before/after values
// with the supervisor and reason. Offered for the current holding and for each earlier issue in a record's
// history; the caller only shows it to managers, and the server refuses anyone below that.
'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Checkbox, Field, FormDialog, Input, Textarea } from '@/components/ui-system';
import { fmtDate } from '@/components/shared/utils';
import { todayLocal } from '@/lib/dates';
import { useResetOnOpen } from '@/lib/useResetOnOpen';
import { typeName } from './ppeMeta';
import type { PPEIssueHistoryEntry, PPERecord } from './types';
import type { PPECorrectionRequest } from './usePPEData';

export type PPECorrectionTarget =
  | { kind: 'current' }
  | { kind: 'history'; index: number; entry: PPEIssueHistoryEntry };

const dayMs = 86_400_000;
// UTC throughout: a local-midnight parse formatted back through toISOString would land a day early east of Greenwich.
const utcDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const shiftDate = (iso: string, days: number) => {
  const base = utcDay(iso);
  if (Number.isNaN(base)) return iso;
  const d = new Date(base + days * dayMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

export function PPECorrectionDialog({ record, target, onOpenChange, onCorrect }: {
  record: PPERecord | null;
  target: PPECorrectionTarget | null;
  onOpenChange: (open: boolean) => void;
  onCorrect: (req: PPECorrectionRequest) => Promise<void>;
}) {
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [supervisor, setSupervisor] = useState('');
  const [note, setNote] = useState('');
  const [remove, setRemove] = useState(false);
  const [touched, setTouched] = useState(false);
  const [touchedExpiry, setTouchedExpiry] = useState(false);

  const seeded = target?.kind === 'history' ? target.entry : record;
  const seededIssue = seeded?.issue_date ?? '';
  const seededExpiry = seeded?.expiry_date ?? '';
  const key = record && target ? `${record.id}-${target.kind}-${target.kind === 'history' ? target.index : 'current'}` : null;
  useResetOnOpen(key, () => {
    setTouched(false);
    setTouchedExpiry(false);
    setRemove(false);
    setSupervisor('');
    setNote('');
    setIssueDate(seededIssue || todayLocal());
    setExpiryDate(seededExpiry || '');
  });

  const shown = !!record && !!target;
  const isHistory = target?.kind === 'history';
  // Until the expiry is typed over, it follows the corrected issue date by the same number of days.
  const issueDays = seededIssue && issueDate ? Math.round((utcDay(issueDate) - utcDay(seededIssue)) / dayMs) : 0;
  const shownExpiry = touchedExpiry || !seededExpiry || !issueDays ? expiryDate : shiftDate(seededExpiry, issueDays);

  const err = (message: string | undefined) => (touched ? message : undefined);
  const problems = {
    issueDate: !remove && !issueDate ? 'Choose the correct issue date.' : undefined,
    supervisor: !supervisor.trim() ? 'Name the supervisor this correction was agreed with.' : undefined,
    note: !note.trim() ? 'Say why the date is being corrected.' : undefined,
  };

  const submit = async () => {
    setTouched(true);
    if (!record || !target || Object.values(problems).some(Boolean)) return false;
    await onCorrect({
      record,
      target: isHistory ? 'history' : 'current',
      ...(target.kind === 'history' ? { historyIndex: target.index } : {}),
      ...(remove ? { action: 'remove' as const } : {}),
      ...(!remove ? { issueDate, expiryDate: shownExpiry || undefined } : {}),
      supervisor,
      note,
    });
    toast.success(remove ? 'Earlier issue removed. The correction stays in the log.' : 'Issue date corrected. The change stays in the log.');
    onOpenChange(false);
  };

  return (
    <FormDialog open={shown} onOpenChange={onOpenChange} size="md"
      title={remove ? 'Remove earlier issue' : 'Correct issue date'}
      description={record ? `${record.employee_name}, ${record.item_name || typeName(record.ppe_type)} — currently issued ${seededIssue ? fmtDate(seededIssue) : 'on an unknown date'}. The correction is kept in the log with its reason.` : undefined}
      submitLabel={remove ? 'Remove earlier issue' : 'Save correction'} onSubmit={submit}>
      <div className="flex flex-col gap-4">
        {!remove && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Correct issue date" required error={err(problems.issueDate)}>
              <Input type="date" value={issueDate} onChange={e => setIssueDate(e.target.value)} />
            </Field>
            <Field label="Expiry date" optional description="Follows the corrected issue date unless you type over it.">
              <Input type="date" value={shownExpiry} onChange={e => { setTouchedExpiry(true); setExpiryDate(e.target.value); }} />
            </Field>
          </div>
        )}
        {isHistory && (
          <Checkbox label="Remove this earlier issue entirely" description="For an issue recorded by mistake. It leaves the card, and the log keeps what was removed and why." checked={remove} onChange={e => setRemove(e.target.checked)} />
        )}
        <Field label="Supervisor" required error={err(problems.supervisor)}>
          <Input value={supervisor} onChange={e => setSupervisor(e.target.value)} placeholder="Who agreed this correction" autoComplete="off" />
        </Field>
        <Field label="Reason" required error={err(problems.note)}>
          <Textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Why the date is being corrected, for the log" />
        </Field>
      </div>
    </FormDialog>
  );
}
