// app/overtime/BulkOvertimeForm.tsx — the same overtime for a crew: one date, times, type and reason, and one pending request per
// person. One reconciling submit: the server saves only the missing valid requests and reports matching existing ones as
// already saved, so a whole-crew submit (or a repeat) never duplicates anyone. Saved and already-saved people leave the
// list; needs-review, refused and unconfirmed people stay, with one short line each under a compact summary.
'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Checkbox, Field, FormDialog, Input, Notice, PeopleChecklist, Segmented, Select, Textarea } from '@/components/ui-system';
import { RecentChoices, rememberChoice } from '@/components/shared/RecentChoices';
import { ShiftTimeRange } from '@/components/shared/ShiftTimeRange';
import { useEmployees } from '@/hooks/useLookups';
import { normalizeDesignation } from '@/lib/employeeCatalog';
import { primaryContactPhone } from '@/lib/phone';
import { recordShiftTimeUsage } from '@/lib/shiftTimePresetsPersonal';
import { FUTURE_OVERTIME_MESSAGE, calcHours, futureOvertimeError, isFutureOvertimeDate } from './calcOvertime';
import { type PickedPerson } from './EmployeePicks';
import { REASON_HISTORY_KEY, blankForm } from './OvertimeForm';
import { bulkOutcomeSummary, countDuplicates } from './overtimeLogic';
import { PAYOUT_LABELS, PLANNING_LABELS, TYPE_LABELS } from './overtimeMeta';
import { SELECTABLE_OT_TYPES, overtimeCostCentreOptions, type OTForm, type OTRecord, type OTType, type PayoutMethod, type PlanningStatus } from './types';
import { createBulkOT } from './useOvertimeData';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';

interface ResultLine { key: string; text: string; existingId?: number }
interface BulkResult { summary: string; tone: 'info' | 'warning'; lines: ResultLine[] }

type Shared = Omit<OTForm, 'employee_name' | 'employee_id' | 'employee_db_id' | 'position' | 'department' | 'contact_number'>;
const sharedOf = (): Shared => {
  const f: Partial<OTForm> = blankForm();
  for (const k of ['employee_name', 'employee_id', 'position', 'department', 'contact_number'] as const) delete f[k];
  return f as Shared;
};
const PLANNING = (Object.keys(PLANNING_LABELS) as PlanningStatus[]).map(value => ({ value, label: PLANNING_LABELS[value] }));
const PAYOUT = (Object.keys(PAYOUT_LABELS) as PayoutMethod[]).map(value => ({ value, label: PAYOUT_LABELS[value] }));

export function BulkOvertimeForm({ open, initial, records, onOpenChange, onCreated }: {
  open: boolean; initial: PickedPerson[]; records: OTRecord[]; onOpenChange: (open: boolean) => void; onCreated: (saved: OTRecord[], unconfirmed: boolean) => void;
}) {
  const employees = useEmployees();
  const [people, setPeople] = useState<PickedPerson[]>([]);
  const [form, setForm] = useState<Shared>(sharedOf);
  const [useHours, setUseHours] = useState(false);
  const [touched, setTouched] = useState(false);
  const [result, setResult] = useState<BulkResult | null>(null);
  useResetOnOpen(dialogKey(open, undefined), () => { setForm(sharedOf()); setUseHours(false); setTouched(false); setResult(null); setPeople(initial); });
  const set = (patch: Partial<Shared>) => setForm(f => ({ ...f, ...patch }));
  const hours = useHours ? parseFloat(form.hours) || 0 : calcHours(form.start_time, form.end_time);
  const dupes = useMemo(() => (useHours ? 0 : countDuplicates(records, people.map(p => p.employee_id), form.date, form.start_time, form.end_time)), [records, people, form.date, form.start_time, form.end_time, useHours]);
  const metaOf = (p: PickedPerson) => {
    const e = p.employee_id.startsWith('row:')
      ? employees.find(x => !x.employee_id && String(x.id) === p.employee_id.slice(4))
      : employees.find(x => x.employee_id === p.employee_id);
    return { position: normalizeDesignation(e?.designation as string) || (e?.designation as string) || '', department: (e?.department as string) || '', contact_number: primaryContactPhone(e?.phone as string) || '' };
  };
  const noPosition = people.filter(p => !metaOf(p).position);
  const future = futureOvertimeError(form, useHours);
  const futureOnDate = !!future && (useHours || isFutureOvertimeDate(form.date));
  const bad = people.length === 0 || !(hours > 0) || noPosition.length > 0 || !!future;

  const submit = async () => {
    setTouched(true);
    setResult(null);
    if (bad) return false;
    if (!useHours) recordShiftTimeUsage(form.start_time, form.end_time);
    const submitted = people;
    const payloadPeople = submitted.map(p => {
      const numberless = p.employee_id.startsWith('row:');
      return {
        ref: p.employee_id, ...metaOf(p), employee_name: p.name,
        employee_id: numberless ? '' : p.employee_id,
        ...(numberless ? { employee_db_id: Number(p.employee_id.slice(4)) } : {}),
      };
    });
    let res;
    try {
      res = await createBulkOT({
        date: form.date, overtime_type: form.overtime_type,
        planning_status: form.planning_status || null, payout_method: form.payout_method || null,
        cost_centre: form.cost_centre, reason: form.reason || null, notes: form.notes || null,
        ...(useHours ? { hours: parseFloat(form.hours) || 0 } : { start_time: form.start_time, end_time: form.end_time }),
        people: payloadPeople,
      });
    } catch {
      // The whole batch is unconfirmed: a lost response may follow commits. Keep
      // everyone selected; the next submit reconciles against the server instead
      // of replaying blindly, and the parent refreshes its list either way.
      onCreated([], true);
      setResult({
        summary: `${submitted.length} could not confirm`,
        tone: 'warning',
        lines: [{ key: 'all', text: 'The save could not be confirmed. Some requests may already be saved — check the overtime list, then submit again to reconcile.' }],
      });
      return false;
    }
    if (form.reason.trim()) rememberChoice(REASON_HISTORY_KEY, form.reason);
    const byRef = new Map(res.outcomes.map(o => [o.ref, o]));
    const confirmed: OTRecord[] = [];
    const outstanding: PickedPerson[] = [];
    const lines: ResultLine[] = [];
    for (const p of submitted) {
      const o = byRef.get(p.employee_id);
      if (!o) {
        outstanding.push(p);
        lines.push({ key: p.employee_id, text: `${p.name} — could not confirm (no outcome came back). Check the overtime list before retrying.` });
      } else if (o.outcome === 'saved') {
        if (o.record) confirmed.push(o.record);
      } else if (o.outcome === 'already_saved') {
        if (o.record) confirmed.push(o.record);
      } else {
        outstanding.push(p);
        if (o.outcome === 'needs_review') {
          lines.push({ key: p.employee_id, text: `${p.name} — needs review: ${o.reason ?? 'This overlaps an existing request.'}`, existingId: o.existing?.id });
        } else if (o.outcome === 'failed') {
          lines.push({ key: p.employee_id, text: `${p.name} — not saved: ${o.reason ?? 'The server refused this request.'}` });
        } else {
          lines.push({ key: p.employee_id, text: `${p.name} — could not confirm: ${o.reason ?? 'Check the overtime list before retrying.'}` });
        }
      }
    }
    const summary = bulkOutcomeSummary(res.counts);
    if (confirmed.length || res.counts.uncertain) onCreated(confirmed, res.counts.uncertain > 0);
    if (!outstanding.length) {
      toast.success(summary);
      return undefined;
    }
    setPeople(outstanding);
    setResult({
      summary,
      tone: res.counts.failed || res.counts.uncertain ? 'warning' : 'info',
      lines,
    });
    return false;
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} size="lg" title="Overtime for several people" description="One request per person, all with these details." zoomId="overtime:new-bulk" submitLabel={people.length > 0 ? `Submit ${people.length} ${people.length === 1 ? 'request' : 'requests'}` : 'Submit'} onSubmit={submit}>
      <div className="flex flex-col gap-5">
        {result && (
          <Notice tone={result.tone} title={result.summary}>
            {result.lines.map(line => (
              <span key={line.key} className="block">
                {line.text}
                {line.existingId != null && <> <a className="font-medium underline" href={`/overtime?open=${line.existingId}`} target="_blank" rel="noreferrer">Open request #{line.existingId}</a></>}
              </span>
            ))}
          </Notice>
        )}
        <PeopleChecklist autocomplete keepFocusOnPick includeWithoutMineNumber label="Employees" value={people} onChange={setPeople} hint={touched && people.length === 0 ? undefined : 'Type a name and press Tab to add, or tick everyone who worked the same overtime. Filtering only changes what is shown — ticks stay selected.'} />
        {touched && people.length === 0 && <p role="alert" className="-mt-3 font-sans text-caption font-medium text-danger">Add at least one employee.</p>}
        {touched && noPosition.length > 0 && <Notice tone="danger" title="No position on record">The server needs a position for every request. Use New request for {noPosition.map(p => p.name).join(', ')}.</Notice>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Date" required error={touched && futureOnDate ? FUTURE_OVERTIME_MESSAGE : undefined}><Input type="date" value={form.date} onChange={e => set({ date: e.target.value })} /></Field>
          <Field label="Overtime type" required><Select aria-label="Overtime type" value={form.overtime_type} onValueChange={v => set({ overtime_type: v as OTType, ...(v === 'holiday' ? { start_time: '07:00', end_time: '17:00' } : {}) })} options={SELECTABLE_OT_TYPES.map(t => ({ value: t, label: TYPE_LABELS[t] }))} /></Field>
          <Field label="Cost centre" required><Select aria-label="Cost centre" value={form.cost_centre} onValueChange={v => set({ cost_centre: v })} options={overtimeCostCentreOptions(form.cost_centre).map(c => ({ value: c, label: c }))} /></Field>
          <div className="flex flex-col gap-1.5"><span className="font-sans text-label font-medium text-ink">Planned or unplanned</span><Segmented label="Planned or unplanned" value={form.planning_status ?? ('' as PlanningStatus)} onValueChange={v => set({ planning_status: v })} options={PLANNING} /></div>
          <div className="flex flex-col gap-1.5"><span className="font-sans text-label font-medium text-ink">Payout</span><Segmented label="Payout" value={form.payout_method ?? ('' as PayoutMethod)} onValueChange={v => set({ payout_method: v })} options={PAYOUT} /></div>
        </div>
        <div className="flex flex-col gap-3">
          <Checkbox label="Just enter the hours" description="The same hours for everyone." checked={useHours} onChange={e => setUseHours(e.target.checked)} />
          {useHours
            ? <Field label="Hours" required error={touched && !(hours > 0) ? 'Enter the hours worked, more than 0 and up to 24.' : undefined} className="max-w-xs"><Input type="number" min={0.5} max={24} step={0.5} value={form.hours} onChange={e => set({ hours: e.target.value })} placeholder="3.5" /></Field>
            : <ShiftTimeRange start={form.start_time} end={form.end_time} onChange={(start_time, end_time) => set({ start_time, end_time })} endError={touched && !(hours > 0) ? 'The start and end times give no duration.' : touched && future && !futureOnDate ? FUTURE_OVERTIME_MESSAGE : undefined} trailing={<Field label="Duration"><p className="flex h-9 items-center font-sans text-body font-semibold text-ink tabular">{hours > 0 ? `${hours.toFixed(1)} hours` : 'Not set'}</p></Field>} />}
          {dupes > 0 && <Notice tone="warning" title="Some of these people may already have overtime at this time">{dupes} of {people.length} may already have a request overlapping these times, going by the list loaded here. The server checks on submit: exact matches come back as already saved, clashes come back for review, and the rest are saved.</Notice>}
        </div>
        <div className="flex flex-col gap-2">
          <Field label="Reason" optional><Textarea rows={2} value={form.reason} onChange={e => set({ reason: e.target.value })} placeholder="The same reason for everyone" /></Field>
          <RecentChoices historyKey={REASON_HISTORY_KEY} limit={8} onPick={v => set({ reason: v })} />
        </div>
        <Field label="Notes" optional><Input value={form.notes} onChange={e => set({ notes: e.target.value })} /></Field>
      </div>
    </FormDialog>
  );
}
