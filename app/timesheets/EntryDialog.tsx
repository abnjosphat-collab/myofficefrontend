// app/timesheets/EntryDialog.tsx — one person's one day: the status, the shift times (the hours, night hours and night allowance follow the
// times), standby and notes. Overtime itself is not typed here: it comes from the Overtime module, and stored callout overtime shows
// read-only and is kept as it is. Opening a derived (unsaved) cell pre-fills this, and saving turns it into a real entry. A refused save
// stays in the dialog with its reason.
'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, Checkbox, Fact, FactList, FactSection, Field, FormDialog, Input, Notice, Select, StatusBadge, useConfirm } from '@/components/ui-system';
import { ShiftTimeRange } from '@/components/shared/ShiftTimeRange';
import { TIMESHEET_BULK_SHIFT_PRESETS } from '@/lib/shiftTimePresets';
import { recordShiftTimeUsage } from '@/lib/shiftTimePresetsPersonal';
import { zimHolidayName } from '@/lib/zimHolidays';
import { DOUBLE_TIME_STATUSES, LEAVE_STATUSES, ZERO_HOUR_STATUSES } from './calcTotals';
import { entryProblems, entryTotal, initialForm, toEntry, withStatus, withTimes } from './entryForm';
import { STATUS_KEYS, fmtDate, statusMeta } from './timesheetMeta';
import type { SaveOutcome } from './useTimesheetEditing';
import type { Employee, EntryForm, StatusKey, TimesheetEntry } from './types';
import { formatFullDate, formatDayMonth } from '@/lib/format';

const OPTIONS = STATUS_KEYS.map(k => ({ value: k as string, label: statusMeta(k).label }));

export function EntryDialog({ employee, date, entry, onSave, onDelete, onClose, onBulk, onUseServerVersion }: {
  employee: Employee; date: Date; entry?: TimesheetEntry; onSave: (data: Omit<TimesheetEntry, 'id'>) => Promise<SaveOutcome | void>; onDelete?: () => Promise<void>; onClose: () => void; onBulk?: () => void;
  /** Apply the server's conflicting row to the grid; the dialog reloads its form from the same row. */
  onUseServerVersion?: (row: TimesheetEntry) => void;
}) {
  const confirm = useConfirm();
  const holiday = zimHolidayName(fmtDate(date));
  const [form, setForm] = useState<EntryForm>(() => initialForm(entry, date, holiday));
  const [touched, setTouched] = useState(false);
  const [conflictRow, setConflictRow] = useState<TimesheetEntry | null>(null);
  const [conflictBare, setConflictBare] = useState(false);
  const [unknownOutcome, setUnknownOutcome] = useState(false);
  const clearOutcome = () => { setConflictRow(null); setConflictBare(false); setUnknownOutcome(false); };
  // Typing again after a conflict/unknown outcome means the input changed: the stale
  // comparison no longer describes it, so it clears and a fresh save re-evaluates.
  useEffect(clearOutcome, [form]);
  const set = (patch: Partial<EntryForm>) => setForm(f => ({ ...f, ...patch }));
  const dt = DOUBLE_TIME_STATUSES.has(form.status);
  const problems = entryProblems(form);
  const timeError = touched && problems.find(p => /times/.test(p));
  // Stored callout values pass through untouched; they show read-only below only when there is something to show.
  const calloutHours = parseFloat(form.callout_overtime_hours) || 0;
  const calloutCount = parseInt(form.callout_count, 10) || 0;
  const hasCallouts = calloutHours > 0 || calloutCount > 0;

  const submit = async () => {
    setTouched(true);
    if (problems.length > 0) return false;
    if (!LEAVE_STATUSES.has(form.status) && !ZERO_HOUR_STATUSES.has(form.status) && form.start_time && form.end_time) recordShiftTimeUsage(form.start_time, form.end_time);
    clearOutcome();
    const outcome: SaveOutcome | void = await onSave(toEntry(form, parseInt(employee.id), date));
    if (!outcome || outcome.status === 'saved') { toast.success('Entry saved.'); return; }
    if (outcome.status === 'conflict') {
      setConflictRow(outcome.current ?? null);
      setConflictBare(!outcome.current);
      return false;
    }
    setUnknownOutcome(true);
    return false;
  };
  const useTheirs = () => {
    const row = conflictRow;
    if (!row) return;
    onUseServerVersion?.(row);
    setForm(initialForm({ ...row }, date, holiday));
    clearOutcome();
    toast.success('Loaded their version — review before saving.');
  };
  const remove = async () => {
    if (!onDelete) return;
    if (!await confirm({ title: 'Delete this entry?', message: `${employee.name}, ${formatDayMonth(date, true)}. This cannot be undone.`, confirmLabel: 'Delete', destructive: true })) return;
    try { await onDelete(); toast.success('Entry deleted.'); onClose(); }
    catch (e) { toast.error(`The entry was not deleted: ${(e as Error).message}`); }
  };

  return (
    <FormDialog
      open onOpenChange={o => { if (!o) onClose(); }} size="md" title="Timesheet entry" description={`${employee.name}, ${formatFullDate(date)}`} submitLabel="Save entry" onSubmit={submit}
      secondaryAction={onDelete ? <Button variant="danger-quiet" icon="delete" onClick={remove}>Delete entry</Button> : undefined}
    >
      <div className="flex flex-col gap-4">
        {(conflictRow || conflictBare) && (
          <Notice tone="warning" title="Someone else changed this day">
            {conflictRow ? (
              <span>
                <span>Your input is kept. Their saved version: {statusMeta(conflictRow.status as StatusKey).label}, {(conflictRow.regular_hours || 0).toFixed(2)}h{(conflictRow.start_time || conflictRow.end_time) ? ` ${conflictRow.start_time || '—'}–${conflictRow.end_time || '—'}` : ''}. Yours: {statusMeta(form.status).label}, {form.regular_hours.toFixed(2)}h{(form.start_time || form.end_time) ? ` ${form.start_time || '—'}–${form.end_time || '—'}` : ''}. </span>
                <span className="mt-2 flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={useTheirs}>Use their version</Button>
                  <Button variant="ghost" onClick={() => { setConflictRow(null); setConflictBare(false); }}>Keep editing mine</Button>
                </span>
              </span>
            ) : (
              'Your input is kept. Reload the grid to see their version, then save again if yours should win.'
            )}
          </Notice>
        )}
        {unknownOutcome && (
          <Notice tone="warning" title="Could not confirm the save">
            <span>The save may or may not have gone through — nothing was written twice. Your input is kept. Check the grid, then try saving again. </span>
            <span className="mt-2 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => { void submit(); }}>Try saving again</Button>
            </span>
          </Notice>
        )}
        {holiday && <Notice tone="info" icon="calendar" title={`Zimbabwe public holiday: ${holiday}`}>{form.status === 'holiday_paid' ? 'Not worked, so 8 regular hours are credited. Enter shift times, or choose PPH, if they worked it.' : 'Worked on the holiday: all hours count at 2.0×.'}</Notice>}
        <Field label="Status">
          <Select aria-label="Status" value={form.status} onValueChange={v => setForm(f => withStatus(f, v as StatusKey))} options={OPTIONS} />
        </Field>
        {LEAVE_STATUSES.has(form.status) && <p className="font-sans text-body-sm text-ink-muted">8 hours are credited for {statusMeta(form.status).label}.</p>}
        {dt && <p className="font-sans text-body-sm text-ink-muted">All hours worked count as <strong className="text-ink">2.0× (double time)</strong>. Enter the actual shift times.</p>}
        {ZERO_HOUR_STATUSES.has(form.status) && <p className="font-sans text-body-sm text-ink-muted">0 hours recorded: {statusMeta(form.status).label} days are not credited.</p>}

        {!ZERO_HOUR_STATUSES.has(form.status) && form.status !== 'holiday_paid' && (
          <section aria-label="Shift" className="flex flex-col gap-3 rounded-card border border-line bg-surface-subtle p-4">
            <h3 className="font-sans text-label font-semibold text-ink">{dt ? 'Shift (all hours at double time)' : 'Shift'}</h3>
            <ShiftTimeRange start={form.start_time} end={form.end_time} builtin={TIMESHEET_BULK_SHIFT_PRESETS} onChange={(s, e) => setForm(f => withTimes(f, s, e))} startError={timeError || undefined} />
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-control bg-surface p-3 text-center"><p className="font-sans text-caption text-ink-muted">{dt ? 'Hours at 2.0×' : 'Regular hours'}</p><p className="font-sans text-title font-semibold tabular text-ink">{form.regular_hours.toFixed(2)}h</p></div>
              <div className="rounded-control bg-surface p-3 text-center"><p className="font-sans text-caption text-ink-muted">Night hours</p><p className="font-sans text-title font-semibold tabular text-ink">{form.nightshift_hours.toFixed(2)}h</p></div>
            </div>
            {form.nightshift_hours > 0 && <p className="font-sans text-caption text-ink-muted">{form.nightshift_hours.toFixed(2)}h between 18:00 and 06:00 count as night allowance. Callout hours are kept separately.</p>}
          </section>
        )}

        <p className="font-sans text-caption text-ink-muted">Overtime is not entered here. Log it in the Overtime module and it is picked up automatically.</p>
        <div className="flex items-center justify-between rounded-control bg-surface-subtle px-4 py-3"><span className="font-sans text-label font-semibold text-ink">Total hours</span><StatusBadge tone="brand">{entryTotal(form).toFixed(2)}h</StatusBadge></div>

        {hasCallouts && (
          <FactSection title="Callout overtime">
            <FactList>
              <Fact label="Callout hours">{`${calloutHours.toFixed(2)}h`}</Fact>
              <Fact label="Number of callouts">{calloutCount}</Fact>
            </FactList>
            <p className="font-sans text-caption text-ink-muted">Callouts are no longer entered here; these are kept from the stored record.</p>
          </FactSection>
        )}
        <Checkbox label="Standby allowance" description="Adds a flat 8 hours once for this standby period, whatever its length." checked={form.standby_allowance} onChange={e => set({ standby_allowance: e.target.checked })} />
        <Field label="Notes" optional><Input value={form.notes} onChange={e => set({ notes: e.target.value })} placeholder="Optional" /></Field>
        {onBulk && <p className="font-sans text-body-sm text-ink-muted">Filling many days like this one? <button type="button" className="font-medium text-action underline" onClick={onBulk}>Assign shifts in bulk instead</button></p>}
      </div>
    </FormDialog>
  );
}
