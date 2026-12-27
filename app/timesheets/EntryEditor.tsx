// app/timesheets/EntryEditor.tsx — one person's one day, edited in a side panel beside the roster or person view (never a modal
// stacked over another surface): Standard and Off first, then the status, shift times (the hours, night hours and night allowance
// follow the times), standby and notes revealed below. Overtime itself is not typed here: it comes from the Overtime module, and
// stored callout overtime shows read-only and is kept as it is. Opening a derived (unsaved) cell pre-fills this, and saving turns
// it into a real entry. A refused save stays in the panel with its reason and the draft intact; "Save and next" moves straight to
// the person's next missing day when the page offers it.
'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button, Checkbox, Fact, FactList, FactSection, Field, IconButton, Input, Notice, Select, StatusBadge, useConfirm } from '@/components/ui-system';
import { ShiftTimeRange } from '@/components/shared/ShiftTimeRange';
import { TIMESHEET_BULK_SHIFT_PRESETS } from '@/lib/shiftTimePresets';
import { recordShiftTimeUsage } from '@/lib/shiftTimePresetsPersonal';
import { zimHolidayName } from '@/lib/zimHolidays';
import { DOUBLE_TIME_STATUSES, LEAVE_STATUSES, ZERO_HOUR_STATUSES } from './calcTotals';
import { entryProblems, entryTotal, initialForm, settle, toEntry, withStatus, withTimes } from './entryForm';
import { STATUS_KEYS, fmtDate, normalShiftEnd, normalShiftHours, statusMeta } from './timesheetMeta';
import type { Employee, EntryForm, StatusKey, TimesheetEntry } from './types';
import { formatFullDate, formatDayMonth } from '@/lib/format';

const OPTIONS = STATUS_KEYS.map(k => ({ value: k as string, label: statusMeta(k).label }));

const derivedSource = (auto: string) => auto === 'leave' ? 'approved leave' : auto === 'overtime' ? 'the Overtime module' : auto === 'both' ? 'Leaves and Overtime' : 'the public-holiday credit';

export function EntryEditor({ employee, date, entry, onSave, onDelete, onClose, onBulk, onSaveNext }: {
  employee: Employee; date: Date; entry?: TimesheetEntry;
  onSave: (data: Omit<TimesheetEntry, 'id'>) => Promise<void>;
  onDelete?: () => Promise<void>;
  onClose: () => void;
  onBulk?: () => void;
  /** When given, a "Save and next" action appears: after a successful save the page moves to this person's next missing day. */
  onSaveNext?: () => void;
}) {
  const confirm = useConfirm();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const holiday = zimHolidayName(fmtDate(date));
  const [form, setForm] = useState<EntryForm>(() => initialForm(entry, date, holiday));
  const [touched, setTouched] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<EntryForm>) => setForm(f => ({ ...f, ...patch }));
  const dt = DOUBLE_TIME_STATUSES.has(form.status);
  const problems = entryProblems(form);
  const timeError = touched && problems.find(p => /times/.test(p));
  // Stored callout values pass through untouched; they show read-only below only when there is something to show.
  const calloutHours = parseFloat(form.callout_overtime_hours) || 0;
  const calloutCount = parseInt(form.callout_count, 10) || 0;
  const hasCallouts = calloutHours > 0 || calloutCount > 0;
  // The two everyday choices first: this role's standard shift, and Off. The Status select below still covers the rest.
  const stdHours = normalShiftHours(employee.position);
  const stdEnd = normalShiftEnd(stdHours);
  const isStandard = !LEAVE_STATUSES.has(form.status) && !ZERO_HOUR_STATUSES.has(form.status) && form.start_time === '07:00' && form.end_time === stdEnd;
  const applyStandard = () => { setSaveError(null); setForm(f => settle({ ...f, status: DOUBLE_TIME_STATUSES.has(f.status) ? f.status : 'work', start_time: '07:00', end_time: stdEnd })); };
  const applyOff = () => { setSaveError(null); setForm(f => withStatus(f, 'off')); };

  useEffect(() => { headingRef.current?.focus(); }, []);

  const submit = async (next: boolean) => {
    setTouched(true);
    setSaveError(null);
    if (problems.length > 0) { setSaveError(problems[0]); return; }
    setBusy(true);
    try {
      if (!LEAVE_STATUSES.has(form.status) && !ZERO_HOUR_STATUSES.has(form.status) && form.start_time && form.end_time) recordShiftTimeUsage(form.start_time, form.end_time);
      await onSave(toEntry(form, parseInt(employee.id), date));
    } catch (e) {
      setSaveError((e as Error).message || 'The entry could not be saved.');
      setBusy(false);
      return;
    }
    setBusy(false);
    toast.success('Entry saved.');
    if (next && onSaveNext) onSaveNext(); else onClose();
  };
  const remove = async () => {
    if (!onDelete) return;
    if (!await confirm({ title: 'Delete this entry?', message: `${employee.name}, ${formatDayMonth(date, true)}. This cannot be undone.`, confirmLabel: 'Delete', destructive: true })) return;
    try { await onDelete(); toast.success('Entry deleted.'); onClose(); }
    catch (e) { setSaveError(`The entry was not deleted: ${(e as Error).message}`); }
  };

  const detailsOpen = form.standby_allowance || !!form.notes.trim();

  return (
    <section aria-label="Timesheet entry" className="max-h-[85dvh] overflow-y-auto rounded-card border border-line bg-surface p-4 shadow-card">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 ref={headingRef} tabIndex={-1} className="font-sans text-title font-semibold text-ink outline-none">{formatFullDate(date)}</h2>
          <p className="font-sans text-body-sm text-ink-muted">{employee.name} · {employee.position}</p>
        </div>
        <IconButton icon="close" variant="ghost" label="Close day editor" onClick={onClose} disabled={busy} />
      </div>

      <div className="flex flex-col gap-4">
        {holiday && <Notice tone="info" icon="calendar" title={`Zimbabwe public holiday: ${holiday}`}>{form.status === 'holiday_paid' ? 'Not worked, so 8 regular hours are credited. Enter shift times, or choose PPH, if they worked it.' : 'Worked on the holiday: the normal shift hours stay in Normal, and every hour worked also counts at 2.0×.'}</Notice>}
        {entry?._auto && <Notice tone="info" title="Derived day">{`This day comes from ${derivedSource(entry._auto)} and is not saved yet. Saving makes it the timesheet entry for the day.`}</Notice>}
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Quick entry">
          <Button type="button" variant={isStandard ? 'primary' : 'secondary'} aria-pressed={isStandard} aria-label={`Standard shift, 07:00 to ${stdEnd}`} onClick={applyStandard} disabled={busy}>
            <span className="flex flex-col items-start"><span className="font-medium">Standard shift</span><span className="text-caption opacity-80">07:00–{stdEnd} · {stdHours}h</span></span>
          </Button>
          <Button type="button" variant={form.status === 'off' ? 'primary' : 'secondary'} aria-pressed={form.status === 'off'} aria-label="Off, no hours" onClick={applyOff} disabled={busy}>
            <span className="flex flex-col items-start"><span className="font-medium">Off</span><span className="text-caption opacity-80">0 hours</span></span>
          </Button>
        </div>
        <Field label="Status">
          <Select aria-label="Status" value={form.status} onValueChange={v => setForm(f => withStatus(f, v as StatusKey))} options={OPTIONS} disabled={busy} />
        </Field>
        {LEAVE_STATUSES.has(form.status) && <p className="font-sans text-body-sm text-ink-muted">8 hours are credited for {statusMeta(form.status).label}.</p>}
        {dt && <p className="font-sans text-body-sm text-ink-muted">{form.status === 'holiday' ? <>The normal shift hours stay in Normal, and every hour worked also counts as <strong className="text-ink">2.0× (double time)</strong>. Enter the actual shift times.</> : <>All hours worked count as <strong className="text-ink">2.0× (double time)</strong>. Enter the actual shift times.</>}</p>}
        {ZERO_HOUR_STATUSES.has(form.status) && <p className="font-sans text-body-sm text-ink-muted">0 hours recorded: {statusMeta(form.status).label} days are not credited.</p>}

        {!ZERO_HOUR_STATUSES.has(form.status) && form.status !== 'holiday_paid' && (
          <section aria-label="Shift" className="flex flex-col gap-3 rounded-card border border-line bg-surface-subtle p-4">
            <h3 className="font-sans text-label font-semibold text-ink">{dt ? 'Shift (all hours at double time)' : 'Shift'}</h3>
            <ShiftTimeRange start={form.start_time} end={form.end_time} builtin={TIMESHEET_BULK_SHIFT_PRESETS} onChange={(s, e) => setForm(f => withTimes(f, s, e))} startError={timeError || undefined} />
            {form.nightshift_hours > 0 && <p className="font-sans text-caption text-ink-muted">{form.nightshift_hours.toFixed(2)}h between 18:00 and 06:00 count as night allowance. Overtime from the Overtime module that extends this shift adds its night-window hours too; callout hours are kept separately.</p>}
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

        <details open={detailsOpen || undefined} className="rounded-control border border-line px-4 py-3">
          <summary className="focus-ring cursor-pointer font-sans text-label font-semibold text-ink">Standby and notes</summary>
          <div className="mt-3 flex flex-col gap-3">
            <Checkbox label="Standby allowance" description="Adds a flat 8 hours once for this standby period, whatever its length." checked={form.standby_allowance} onChange={e => set({ standby_allowance: e.target.checked })} disabled={busy} />
            <Field label="Notes" optional><Input value={form.notes} onChange={e => set({ notes: e.target.value })} placeholder="Optional" disabled={busy} /></Field>
          </div>
        </details>

        {onBulk && <p className="font-sans text-body-sm text-ink-muted">Filling many days like this one? <button type="button" className="focus-ring font-medium text-action underline" onClick={onBulk} disabled={busy}>Assign shifts in bulk instead</button></p>}
        {saveError && <Notice tone="danger" title="Could not save">{saveError}</Notice>}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {onDelete && <Button variant="danger-quiet" icon="delete" onClick={remove} disabled={busy}>Delete entry</Button>}
          <span className="flex-1" />
          {onSaveNext && <Button variant="secondary" onClick={() => { void submit(true); }} pending={busy} disabled={busy}>Save and next</Button>}
          <Button variant="primary" onClick={() => { void submit(false); }} pending={busy} disabled={busy}>Save entry</Button>
        </div>
      </div>
    </section>
  );
}
