// app/leave-plans/page.tsx — Leave Plans (Experimental B4): who is away, planned
// ahead. One month at a time; plans, roster entries and approved leave shown alike
// (source labelled). Approvals stay in Leaves — this screen only plans and shows.
'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import {
  Button, DataRegion, EmptyState, Field, FormDialog, IconButton, Input, MetricGrid, MetricTile,
  MotionList, MotionListItem, PageHeader, Select, StatusBadge, Textarea, Toolbar, UpdatedCaption,
  deriveDataStatus, isTransientStatus, useConfirm,
} from '@/components/ui-system';
import { todayLocal } from '@/lib/dates';
import { getZimHolidays } from '@/lib/zimHolidays';
import { formatDate } from '@/lib/format';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';
import { entryBar, monthBounds, shiftMonth, type MonthBounds } from './calcLeavePlans';
import { createPlan, deletePlan, getEmployeeOptions, updatePlan, useMonthEntries } from './useLeavePlansData';
import type { EmployeeOption, MonthEntry, PlanSource } from './types';

const ALL = '__all__';
const LEAVE_TYPES = ['Annual leave', 'Sick leave', 'Special leave', 'Training', 'Other'];
const SOURCE_LABELS: Record<PlanSource, string> = { approved: 'Approved leave', plan: 'Planned', roster: 'From roster' };
const SOURCE_TONES: Record<PlanSource, 'success' | 'warning' | 'info'> = { approved: 'success', plan: 'warning', roster: 'info' };
const BAR_CLASSES: Record<PlanSource, string> = { approved: 'bg-success', plan: 'bg-warning', roster: 'bg-info' };

interface PlanFormState {
  employee_id: string; employee_name: string; department: string;
  date_from: string; date_to: string; leave_type: string; relieving_officer: string; note: string;
}
const emptyForm = (bounds: MonthBounds): PlanFormState => ({
  employee_id: '', employee_name: '', department: '', date_from: bounds.from, date_to: bounds.from,
  leave_type: 'Annual leave', relieving_officer: '', note: '',
});

// ─── Add/edit plan ────────────────────────────────────────────────────────────

function PlanDialog({ entry, bounds, open, onOpenChange, onSaved }: {
  entry: MonthEntry | null; bounds: MonthBounds; open: boolean;
  onOpenChange: (open: boolean) => void; onSaved: () => void;
}) {
  const [form, setForm] = useState<PlanFormState>(emptyForm(bounds));
  const [touched, setTouched] = useState(false);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [employeesError, setEmployeesError] = useState<string | null>(null);
  const [employeesRetry, setEmployeesRetry] = useState(0);
  useResetOnOpen(dialogKey(open, entry?.id ?? 'new'), () => {
    setTouched(false);
    setForm(entry ? {
      employee_id: entry.employee_id, employee_name: entry.employee_name, department: entry.department || '',
      date_from: entry.date_from, date_to: entry.date_to, leave_type: entry.leave_type,
      relieving_officer: entry.relieving_officer || '', note: entry.note || '',
    } : emptyForm(bounds));
  });
  useEffect(() => {
    if (!open) return;
    getEmployeeOptions()
      .then(rows => { setEmployees(rows); setEmployeesError(null); })
      .catch(e => { setEmployees([]); setEmployeesError((e as Error).message); });
  }, [open, employeesRetry]);
  const set = <K extends keyof PlanFormState>(k: K, v: PlanFormState[K]) => setForm(p => ({ ...p, [k]: v }));
  const pickEmployee = (id: string) => {
    const e = employees.find(x => x.employee_id === id);
    setForm(p => ({ ...p, employee_id: id, employee_name: e?.name ?? p.employee_name, department: e?.department ?? p.department }));
  };
  const rangeBad = !!form.date_from && !!form.date_to && form.date_to < form.date_from;

  const submit = async () => {
    setTouched(true);
    if (!form.employee_id || !form.date_from || !form.date_to || rangeBad) return false;
    const payload = {
      employee_id: form.employee_id, employee_name: form.employee_name,
      department: form.department.trim() || null,
      date_from: form.date_from, date_to: form.date_to, leave_type: form.leave_type,
      relieving_officer: form.relieving_officer.trim() || null, note: form.note.trim() || null,
      source: 'plan',
    };
    if (entry?.id) await updatePlan(entry.id, payload); else await createPlan(payload);
    toast.success(entry ? 'Plan updated.' : 'Leave planned.');
    onSaved();
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={entry ? 'Edit plan' : 'Plan leave'}
      description="A forward plan only — the leave itself is still requested and approved in Leaves."
      submitLabel={entry ? 'Save changes' : 'Add plan'} onSubmit={submit}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Employee" required error={employeesError ? `Could not load employees (${employeesError}).` : touched && !form.employee_id ? 'Choose the employee.' : undefined}>
            <Select aria-label="Employee" value={form.employee_id || ALL} onValueChange={v => pickEmployee(v === ALL ? '' : v)}
              options={[{ value: ALL, label: entry ? entry.employee_name : 'Choose an employee' },
                ...employees.filter(e => e.employee_id !== form.employee_id).map(e => ({ value: e.employee_id, label: e.name }))]} />
            {employeesError ? <button type="button" onClick={() => setEmployeesRetry(n => n + 1)} className="focus-ring mt-1 font-sans text-body-sm font-medium text-ink underline underline-offset-2">Try again</button> : null}
          </Field>
        </div>
        <Field label="Department" optional><Input value={form.department} onChange={e => set('department', e.target.value)} placeholder="Engineering" /></Field>
        <Field label="Leave type"><Select aria-label="Leave type" value={form.leave_type} onValueChange={v => set('leave_type', v)} options={LEAVE_TYPES.map(t => ({ value: t, label: t }))} /></Field>
        <Field label="From" required><Input type="date" value={form.date_from} onChange={e => set('date_from', e.target.value)} /></Field>
        <Field label="To" required error={rangeBad ? 'The end date is before the start date.' : undefined}>
          <Input type="date" value={form.date_to} onChange={e => set('date_to', e.target.value)} />
        </Field>
        <Field label="Relieving officer" optional><Input value={form.relieving_officer} onChange={e => set('relieving_officer', e.target.value)} placeholder="Who covers" /></Field>
        <div className="sm:col-span-2"><Field label="Note" optional><Textarea rows={2} value={form.note} onChange={e => set('note', e.target.value)} /></Field></div>
      </div>
    </FormDialog>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function LeavePlansContent() {
  const confirm = useConfirm();
  const today = todayLocal();
  const now = new Date();
  const [bounds, setBounds] = useState<MonthBounds>(() => monthBounds(now.getFullYear(), now.getMonth()));
  const [deptFilter, setDeptFilter] = useState(ALL);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<MonthEntry | null>(null);
  const month = useMonthEntries(bounds.from, bounds.to);

  const departments = useMemo(
    () => [...new Set(month.entries.map(e => e.department).filter(Boolean) as string[])].sort(),
    [month.entries],
  );
  const visible = useMemo(
    () => month.entries.filter(e => deptFilter === ALL || e.department === deptFilter || !e.department),
    [month.entries, deptFilter],
  );
  const byEmployee = useMemo(() => {
    const map = new Map<string, MonthEntry[]>();
    for (const e of visible) map.set(e.employee_id, [...(map.get(e.employee_id) ?? []), e]);
    return [...map.entries()].sort((a, b) => a[1][0].employee_name.localeCompare(b[1][0].employee_name));
  }, [visible]);
  const stats = useMemo(() => ({
    people: new Set(month.entries.map(e => e.employee_id)).size,
    planned: month.entries.filter(e => e.source === 'plan').length,
    approved: month.entries.filter(e => e.source === 'approved').length,
    departments: new Set(month.entries.map(e => e.department).filter(Boolean)).size,
  }), [month.entries]);

  const status = deriveDataStatus({
    loaded: month.loaded, loading: month.loading, error: month.error,
    errorStatus: month.errorStatus, count: visible.length, transient: isTransientStatus(month.errorStatus),
  });
  const pending = month.loading && !month.loaded;
  const unavailable = !month.loaded && !month.loading;
  const ruler = [1, 8, 15, 22, bounds.days];

  const remove = async (e: MonthEntry) => {
    if (!e.id) return;
    if (!await confirm({ title: `Remove this plan for ${e.employee_name}?`, message: 'The planned leave entry is deleted. This cannot be undone.', confirmLabel: 'Remove', destructive: true })) return;
    try { await deletePlan(e.id); toast.success('Plan removed.'); await month.refetch(); }
    catch (err) { toast.error((err as Error).message); }
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Leave Plans"
        description="Who is away, planned ahead — so cover and shifts can be arranged."
        actions={<Button variant="primary" icon="plus" onClick={() => { setEditing(null); setDialogOpen(true); }}>Add plan</Button>}
      />

      <MetricGrid compact>
        <MetricTile compact label="People away" value={stats.people} loading={pending} unavailable={unavailable} />
        <MetricTile compact label="Planned" value={stats.planned} tone="warning" loading={pending} unavailable={unavailable} />
        <MetricTile compact label="Approved leave" value={stats.approved} tone="success" loading={pending} unavailable={unavailable} />
        <MetricTile compact label="Departments" value={stats.departments} loading={pending} unavailable={unavailable} />
      </MetricGrid>

      <Toolbar filtered={deptFilter !== ALL}>
        <Button variant="secondary" size="sm" onClick={() => setBounds(b => shiftMonth(b, -1))} aria-label="Previous month">←</Button>
        <span className="font-display text-section font-semibold text-ink" aria-live="polite">{bounds.label}</span>
        <Button variant="secondary" size="sm" onClick={() => setBounds(b => shiftMonth(b, 1))} aria-label="Next month">→</Button>
        <Button variant="ghost" size="sm" onClick={() => setBounds(monthBounds(now.getFullYear(), now.getMonth()))}>This month</Button>
        {departments.length > 0 && (
          <Select className="w-52" aria-label="Filter by department" value={deptFilter} onValueChange={setDeptFilter}
            options={[{ value: ALL, label: 'All departments' }, ...departments.map(d => ({ value: d, label: d }))]} />
        )}
        <span className="flex-1" />
        <span className="font-sans text-caption text-ink-muted">Today is {formatDate(today)}</span>
      </Toolbar>

      <DataRegion
        status={status}
        subject="leave plans"
        error={month.error}
        onRetry={() => month.refetch()}
        empty={<EmptyState icon="calendar" title="No leave planned" description={`Nobody is away in ${bounds.label} yet. Add a plan ahead of the request.`}
          action={<Button variant="primary" icon="plus" onClick={() => { setEditing(null); setDialogOpen(true); }}>Add plan</Button>} />}
      >
        <p className="font-sans text-caption text-ink-muted">
          {visible.length} {visible.length === 1 ? 'entry' : 'entries'} in {bounds.label}
          {visible.length !== month.entries.length ? ` of ${month.entries.length}` : ''}
          <UpdatedCaption at={month.updatedAt} />
        </p>
        <div className="flex flex-col gap-3">
          <div className="hidden sm:flex" aria-hidden="true">
            <span className="w-60 shrink-0" />
            <span className="relative h-5 flex-1 font-sans text-caption text-ink-muted">
              {ruler.map(d => (
                <span key={d} className="absolute tabular" style={{ left: `${((d - 1) / bounds.days) * 100}%` }}>{d}</span>
              ))}
            </span>
            <span className="w-10 shrink-0" />
          </div>
          <MotionList calmKey={`${bounds.from}-${deptFilter}`} className="flex flex-col gap-3">
            {byEmployee.map(([employeeId, entries]) => (
              <MotionListItem key={employeeId}>
                <div className="rounded-control border border-line-subtle bg-surface p-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <div className="w-full shrink-0 sm:w-60">
                      <p className="font-sans text-body font-medium text-ink">{entries[0].employee_name}</p>
                      <p className="font-sans text-caption text-ink-muted">
                        {entries[0].department || 'Department not set'} · {employeeId}
                      </p>
                    </div>
                    <div className="relative min-h-9 flex-1">
                      {entries.map((e, i) => {
                        const bar = entryBar(e, bounds);
                        return (
                          <div key={`${e.source}-${e.id ?? e.leave_id}`} title={`${e.leave_type}: ${formatDate(e.date_from)} to ${formatDate(e.date_to)}`}
                            className={`absolute flex h-6 items-center overflow-hidden rounded-full px-2 ${BAR_CLASSES[e.source]}`}
                            style={{ left: `${bar.leftPct}%`, width: `${Math.max(bar.widthPct, 3)}%`, top: `${i * 30}px` }}>
                            {bar.widthPct > 16 && <span className="truncate font-sans text-caption font-medium text-white">{e.leave_type}</span>}
                          </div>
                        );
                      })}
                    </div>
                    <span className="hidden w-10 shrink-0 sm:block" />
                  </div>
                  <ul className="mt-3 flex flex-col gap-1.5">
                    {entries.map(e => (
                      <li key={`${e.source}-${e.id ?? e.leave_id}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-body-sm text-ink">
                        <StatusBadge tone={SOURCE_TONES[e.source]}>{SOURCE_LABELS[e.source]}</StatusBadge>
                        {(() => { const y = Number(e.date_from.slice(0, 4)); const hol = [...getZimHolidays(y), ...getZimHolidays(y + 1)].find(h => h.date >= e.date_from && h.date <= e.date_to); return hol ? <span title={`${hol.name} on ${formatDate(hol.date)} — check cover for that day`}><StatusBadge tone="warning">Includes {hol.name}</StatusBadge></span> : null; })()}
                        <span>
                          {e.leave_type} · {formatDate(e.date_from)} to {formatDate(e.date_to)}
                          {e.relieving_officer ? ` · relieving: ${e.relieving_officer}` : ''}
                          {e.note ? ` · ${e.note}` : ''}
                        </span>
                        <span className="flex-1" />
                        {e.source !== 'approved' && e.id ? (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => { setEditing(e); setDialogOpen(true); }}>Edit</Button>
                            <IconButton icon="delete" variant="danger" size="sm" label={`Remove plan for ${e.employee_name}`} onClick={() => remove(e)} />
                          </>
                        ) : (
                          <span className="text-caption text-ink-muted">Managed in Leaves</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </MotionListItem>
            ))}
          </MotionList>
        </div>
      </DataRegion>

      <PlanDialog entry={editing} bounds={bounds} open={dialogOpen}
        onOpenChange={o => { setDialogOpen(o); if (!o) setEditing(null); }}
        onSaved={async () => { setDialogOpen(false); setEditing(null); await month.refetch(); }} />
    </div>
  );
}

export default function LeavePlansPage() {
  return <AppShell migrated><LeavePlansContent /></AppShell>;
}
