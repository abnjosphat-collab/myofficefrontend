// app/timesheets/BulkAssignDialog.tsx — enter or clear shifts for many people and many days at once. The people and days picked on
// the grid (or here) carry in as chips and calendar selections; the scope summary names, before committing, how many targets are
// already entered, how many come from Leave/Overtime, and how many are empty. Apply writes entries; Clear is a separate, quieter
// action behind a confirmation that names the entered days it will delete (derived days are kept). Every write can be undone.
'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button, Checkbox, Combobox, Dialog, Field, IconButton, Notice, Select, StatusBadge, cn } from '@/components/ui-system';
import { ShiftTimeRange } from '@/components/shared/ShiftTimeRange';
import { TIMESHEET_BULK_SHIFT_PRESETS } from '@/lib/shiftTimePresets';
import { recordShiftTimeUsage } from '@/lib/shiftTimePresetsPersonal';
import { LEAVE_STATUSES, ZERO_HOUR_STATUSES } from './calcTotals';
import { buildBulkEntries, bulkScopeSummary, datesInRange, estimatedHours, missingOnDays, normalShiftBreakdown, perDay, weekDates, weekdayDates, type BulkSettings } from './bulkAssign';
import { STATUS_KEYS, fmtDate, fmtPeriod, getDays, normalShiftHours, statusMeta } from './timesheetMeta';
import type { Employee, Period, StatusKey, TimesheetEntry } from './types';
import { formatFullDate } from '@/lib/format';

const STATUS_OPTIONS = STATUS_KEYS.map(k => ({ value: k as string, label: statusMeta(k).label }));
const WEEK = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function BulkAssignDialog({ initialEmployee, allEmployees, period, timesheets, prefillDates, initialSelectedEmployeeIds, onSave, onClear, onClose }: {
  initialEmployee: Employee; allEmployees: Employee[]; period: Period; timesheets: TimesheetEntry[]; prefillDates?: string[]; initialSelectedEmployeeIds?: string[];
  onSave: (entries: Omit<TimesheetEntry, 'id'>[]) => Promise<void>; onClear: (targets: { employee_id: number; date: string }[]) => Promise<void>; onClose: () => void;
}) {
  const days = useMemo(() => getDays(period), [period]);
  const [empIds, setEmpIds] = useState<Set<string>>(() => new Set(initialSelectedEmployeeIds?.length ? initialSelectedEmployeeIds : [initialEmployee.id]));
  const [dates, setDates] = useState<Set<string>>(() => new Set(prefillDates ?? []));
  const [anchor, setAnchor] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusKey>('work');
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('17:00');
  const [byRole, setByRole] = useState(false);
  const [skipWeekends, setSkipWeekends] = useState(false);
  const [standby, setStandby] = useState(false);
  const [addValue, setAddValue] = useState('');
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [busy, setBusy] = useState<'apply' | 'clear' | null>(null);
  const [applied, setApplied] = useState<{ days: number; people: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const settings: BulkSettings = { status, startTime, endTime, useNormalShift: byRole, standby };
  const leaveOrZero = LEAVE_STATUSES.has(status) || ZERO_HOUR_STATUSES.has(status);
  const day = perDay(settings);
  const ids = [...empIds];
  const entriesCount = dates.size * empIds.size;
  const total = estimatedHours(settings, ids, allEmployees, dates.size);
  const breakdown = useMemo(() => normalShiftBreakdown(empIds, allEmployees), [empIds, allEmployees]);
  const scope = useMemo(() => bulkScopeSummary(empIds, dates, timesheets), [empIds, dates, timesheets]);
  const rangeWords = scope.first && scope.last
    ? (scope.first === scope.last ? formatFullDate(new Date(`${scope.first}T00:00:00`)) : `${formatFullDate(new Date(`${scope.first}T00:00:00`))} – ${formatFullDate(new Date(`${scope.last}T00:00:00`))}`)
    : 'no days';
  const preview = useMemo(() => {
    if (!anchor || !hover) return new Set<string>();
    const [a, b] = anchor < hover ? [anchor, hover] : [hover, anchor];
    return new Set(days.map(fmtDate).filter(ds => ds >= a && ds <= b));
  }, [anchor, hover, days]);

  const toggleEmp = (id: string) => setEmpIds(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const addDates = (list: string[]) => setDates(s => { const n = new Set(s); list.forEach(x => n.add(x)); return n; });
  const clickDay = (ds: string) => {
    const d = days.find(x => fmtDate(x) === ds);
    if (!d || (skipWeekends && (d.getDay() === 0 || d.getDay() === 6))) return;
    if (!anchor) { setAnchor(ds); setDates(s => { const n = new Set(s); if (n.has(ds)) n.delete(ds); else n.add(ds); return n; }); return; }
    const [a, b] = anchor < ds ? [anchor, ds] : [ds, anchor];
    addDates(datesInRange(days, a, b, skipWeekends)); setAnchor(null); setHover(null);
  };
  const missing = () => {
    if (dates.size === 0) { toast.error('Pick at least one day on the calendar first.'); return; }
    const who = missingOnDays(allEmployees, timesheets, [...dates]);
    setEmpIds(new Set(who.map(e => e.id)));
    if (who.length === 0) toast.info('Everyone already has an entry on the selected days.'); else toast.success(`Selected ${who.length} without an entry on those days.`);
  };

  const apply = async () => {
    setError(null); setBusy('apply');
    try {
      await onSave(buildBulkEntries({ employeeIds: ids, dates: [...dates], settings, employees: allEmployees }));
      if (!byRole && !leaveOrZero) recordShiftTimeUsage(startTime, endTime);
      setApplied({ days: dates.size, people: empIds.size }); setDates(new Set()); setAnchor(null); setConfirmingClear(false);
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const clear = async () => {
    setError(null); setBusy('clear');
    try { await onClear(ids.flatMap(eid => [...dates].map(ds => ({ employee_id: parseInt(eid), date: ds })))); setDates(new Set()); setAnchor(null); setConfirmingClear(false); }
    catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };

  const today = fmtDate(new Date());
  const available = allEmployees.filter(e => !empIds.has(e.id)).map(e => ({ value: e.id, label: e.name, description: e.position }));
  const scopeParts = [
    scope.existing > 0 ? `${scope.existing} already entered (replaced)` : null,
    scope.derived > 0 ? `${scope.derived} from Leave/Overtime (a manual entry covers them)` : null,
    scope.empty > 0 ? `${scope.empty} empty (created)` : null,
  ].filter(Boolean).join(' · ');

  return (
    <Dialog
      open onOpenChange={o => { if (!o && !busy) onClose(); }} size="xl" title="Bulk assign or clear shifts" description={`${fmtPeriod(period)}. Pick people and days, read the scope, then Apply.`}
      footer={(
        <>
          {entriesCount > 0 && <span className="mr-auto font-sans text-caption text-ink-muted">{entriesCount} {plural(entriesCount, 'entry', 'entries')} = {empIds.size} {plural(empIds.size, 'person', 'people')} × {dates.size} {plural(dates.size, 'day', 'days')}</span>}
          <Button variant="ghost" onClick={onClose} disabled={!!busy}>Done</Button>
          <Button variant="danger" icon="delete" disabled={!!busy || scope.deletable === 0} onClick={() => setConfirmingClear(true)}>{scope.deletable > 0 ? `Clear ${scope.deletable} entered…` : 'Clear…'}</Button>
          <Button variant="primary" pending={busy === 'apply'} disabled={!!busy || entriesCount === 0} onClick={apply}>{entriesCount > 0 ? `Apply ${entriesCount} ${plural(entriesCount, 'entry', 'entries')}` : 'Apply'}</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        {applied && <Notice tone="info" icon="success" title={`Applied ${applied.days} ${plural(applied.days, 'day', 'days')} for ${applied.people} ${plural(applied.people, 'person', 'people')}`}>Select more days to continue.</Notice>}
        {error && <Notice tone="danger" title="That did not work">{error}</Notice>}
        {confirmingClear && entriesCount > 0 && (
          <Notice tone="warning" title={`Clear ${scope.deletable} entered ${plural(scope.deletable, 'day', 'days')}?`} action={(
            <span className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmingClear(false)}>Keep them</Button>
              <Button size="sm" variant="danger" pending={busy === 'clear'} disabled={!!busy} onClick={clear}>Clear {scope.deletable} entries</Button>
            </span>
          )}>
            Deletes the entered days for {empIds.size} {plural(empIds.size, 'person', 'people')} on {rangeWords}. Days that only come from Leave/Overtime ({scope.derived}) are kept.
          </Notice>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <section aria-label="People" className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-sans text-label font-semibold text-ink">People ({empIds.size} selected)</h3>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" onClick={missing}>Missing on selected days</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEmpIds(empIds.size === allEmployees.length ? new Set([initialEmployee.id]) : new Set(allEmployees.map(e => e.id)))}>{empIds.size === allEmployees.length ? 'Deselect all' : 'Select all'}</Button>
                </div>
              </div>
              {empIds.size > 0 ? (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Selected people">
                  {allEmployees.filter(e => empIds.has(e.id)).map(e => (
                    <span key={e.id} className="inline-flex items-center gap-1 rounded-full bg-action py-1 pl-3 pr-1 font-sans text-caption font-medium text-action-ink">
                      {e.name}{byRole && <span className="opacity-80">{normalShiftHours(e.position)}h</span>}
                      <IconButton icon="close" size="sm" variant="ghost" label={`Remove ${e.name}`} onClick={() => toggleEmp(e.id)} />
                    </span>
                  ))}
                </div>
              ) : <p className="font-sans text-caption text-ink-muted">No people selected yet. Add someone below.</p>}
              <Combobox aria-label="Add a person" value={addValue} onValueChange={v => { if (v) { toggleEmp(v); setAddValue(''); } else setAddValue(v); }} options={available} placeholder="Add a person…" />
            </section>

            <section aria-label="What to enter" className="flex flex-col gap-3">
              <h3 className="font-sans text-label font-semibold text-ink">What to enter</h3>
              <Field label="Status" className="max-w-xs"><Select aria-label="Status" value={status} onValueChange={v => setStatus(v as StatusKey)} options={STATUS_OPTIONS} /></Field>
              {!leaveOrZero && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap gap-2" role="group" aria-label="How are the hours set?">
                    <Button aria-pressed={byRole} aria-label="Standard shift for each person's role" variant={byRole ? 'primary' : 'secondary'} onClick={() => setByRole(true)}>Standard shift by role</Button>
                    <Button aria-pressed={!byRole} aria-label="Same times for everyone" variant={!byRole ? 'primary' : 'secondary'} onClick={() => setByRole(false)}>Same times</Button>
                  </div>
                  {byRole
                    ? <p className="font-sans text-caption text-ink-muted">{breakdown.length === 0 ? 'Select people above to see their normal hours.' : <>Starts at 07:00. <span className="font-medium text-ink">{breakdown.map(([h, n]) => `${n} ${plural(n, 'person', 'people')} × ${h} h`).join(', ')}</span></>}</p>
                    : (
                      <div className="rounded-control bg-surface-subtle p-3">
                        <ShiftTimeRange start={startTime} end={endTime} builtin={TIMESHEET_BULK_SHIFT_PRESETS} onChange={(s, e) => { setStartTime(s); setEndTime(e); }}
                          trailing={<div className="flex flex-col justify-end pb-1"><span className="font-sans text-caption text-ink-muted">Per person per day</span><span className="font-sans text-title font-semibold tabular text-ink">{day.hours.toFixed(1)}h</span>{day.night > 0 && <span className="font-sans text-caption text-ink-muted">{day.night.toFixed(1)}h night</span>}</div>} />
                      </div>
                    )}
                </div>
              )}
              {leaveOrZero && <p className="font-sans text-body-sm text-ink-muted">{LEAVE_STATUSES.has(status) ? `Leave is credited 8 hours on the standard shift (${statusMeta(status).label}).` : `${statusMeta(status).label} days are written with no hours.`}</p>}
              <Checkbox label="Standby (a flat 8 hours of overtime for the period)" checked={standby} onChange={e => setStandby(e.target.checked)} />
            </section>
          </div>

          <section aria-label="Days" className="flex min-w-0 flex-col gap-3">
            <h3 className="font-sans text-label font-semibold text-ink">Days</h3>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick picks">
              <Button size="sm" variant="secondary" onClick={() => { setSkipWeekends(true); setDates(new Set(weekdayDates(days))); }}>Weekdays</Button>
              {[0, 1, 2, 3].map(w => <Button key={w} size="sm" variant="secondary" onClick={() => { addDates(weekDates(days, w, skipWeekends)); setAnchor(null); }}>Week {w + 1}</Button>)}
              <Button size="sm" variant="secondary" onClick={() => setDates(new Set(days.filter(d => !skipWeekends || (d.getDay() !== 0 && d.getDay() !== 6)).map(fmtDate)))}>All</Button>
              <Button size="sm" variant="ghost" icon="close" onClick={() => { setDates(new Set()); setAnchor(null); }}>Clear days</Button>
            </div>
            <Checkbox label="Skip weekends" checked={skipWeekends} onChange={e => setSkipWeekends(e.target.checked)} />
            <p className="font-sans text-caption text-ink-muted" role="status">{anchor ? <>First day chosen. <strong className="text-ink">Click a second day</strong> to fill the range, or <button type="button" className="focus-ring underline" onClick={() => { setAnchor(null); setHover(null); }}>cancel</button>.</> : 'Click a day to choose it; click a second day to fill everything between.'}</p>
            <div className="grid grid-cols-7 gap-1" role="group" aria-label="Calendar">
              {WEEK.map(w => <div key={w} className="py-1 text-center font-sans text-caption font-semibold text-ink-muted">{w}</div>)}
              {Array.from({ length: days[0].getDay() }).map((_, i) => <div key={`b${i}`} />)}
              {days.map(d => {
                const ds = fmtDate(d); const wk = d.getDay() === 0 || d.getDay() === 6; const off = skipWeekends && wk; const sel = dates.has(ds); const isAnchor = anchor === ds; const inPreview = preview.has(ds) && !sel;
                const has = ids.some(eid => timesheets.some(ts => String(ts.employee_id) === String(eid) && ts.date === ds));
                return (
                  <button key={ds} type="button" disabled={off} aria-pressed={sel} aria-label={`${formatFullDate(d)}${has ? ', has an entry' : ''}${isAnchor ? ', range start' : ''}`}
                    onClick={() => clickDay(ds)} onMouseEnter={() => anchor && setHover(ds)} onMouseLeave={() => anchor && setHover(null)}
                    className={cn('focus-ring relative h-9 rounded-control font-sans text-body-sm font-medium tabular transition-colors disabled:cursor-not-allowed disabled:opacity-30',
                      isAnchor ? 'bg-action text-action-ink ring-2 ring-focus' : sel ? 'bg-action text-action-ink' : inPreview ? 'bg-action-soft text-ink' : wk ? 'bg-surface-muted text-ink-muted hover:bg-surface-subtle' : 'bg-surface-subtle text-ink hover:bg-surface-muted', ds === today && 'ring-1 ring-ink-muted')}>
                    {d.getDate()}
                    {has && !sel && <span aria-hidden className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-success" />}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 font-sans text-caption text-ink-muted">
              <span>Dark: chosen. Light: range preview. Dot: already has an entry for someone selected.</span>
              {entriesCount > 0 && total > 0 && <StatusBadge tone="neutral">{total.toFixed(0)}h</StatusBadge>}
            </div>
          </section>
        </div>

        <section aria-label="Scope" className="rounded-control border border-line bg-surface-subtle px-3 py-2.5" role="status">
          {scope.total === 0
            ? <p className="font-sans text-body-sm text-ink-muted">No entries in scope yet — pick people and days.</p>
            : (
              <>
                <p className="font-sans text-body-sm text-ink"><strong>{scope.total} entries</strong> · {empIds.size} {plural(empIds.size, 'person', 'people')} · {rangeWords}</p>
                {scopeParts && <p className="font-sans text-caption text-ink-muted">{scopeParts}</p>}
              </>
            )}
        </section>
      </div>
    </Dialog>
  );
}
