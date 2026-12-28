// app/standby/HolidayCoverPanel.tsx — holiday staffing coverage for one date
// and section: who is scheduled (roster), who is confirmed to work (the
// supervisor's plan marker), who is actually on a saved timesheet that day,
// and who clashes with leave. Confirming coverage is a plan fact only — it
// creates no hours or overtime, and actual attendance is never guessed.
'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button, EmptyState, Field, Input, Notice, Select, StatusBadge } from '@/components/ui-system';
import { api } from '@/lib/apiClient';
import { todayLocal } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import { zimHolidayName } from '@/lib/zimHolidays';
import type { EmployeeLookup } from '@/hooks/useLookups';
import type { LeaveRecord } from '@/app/shifts/types';
import { mergeCoverage, nextHoliday, scheduledForDay, type CoverageConfirmation } from './holidayCoverage';
import type { DutyEntry, DutyRotation, RotationCover, StandbyRotation } from './types';

const fromBackend = (d: Record<string, unknown>): CoverageConfirmation => ({
  id: String(d.id),
  employeeId: String(d.employee_id ?? ''),
  employeeName: String(d.employee_name ?? ''),
  section: String(d.section ?? ''),
  confirmedBy: String(d.confirmed_by ?? ''),
});

export function HolidayCoverage({ rotations, dutyRotations, dutyEntries, covers, leaves, employees }: {
  rotations: StandbyRotation[];
  dutyRotations: DutyRotation[];
  dutyEntries: DutyEntry[];
  covers: RotationCover[];
  leaves: LeaveRecord[];
  employees: EmployeeLookup[];
}) {
  const today = todayLocal();
  const [date, setDate] = useState(() => nextHoliday(today)?.date ?? today);
  const [section, setSection] = useState('all');
  const [confirmations, setConfirmations] = useState<CoverageConfirmation[]>([]);
  const [confirmationsError, setConfirmationsError] = useState<string | null>(null);
  const [actualIds, setActualIds] = useState<string[] | null>(null);
  const [actualError, setActualError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const holidayName = zimHolidayName(date) ?? undefined;

  const sectionOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const s of [
      ...rotations.map(r => r.section),
      ...dutyRotations.map(r => r.department),
      ...employees.map(e => (e.section as string) || (e.department as string)),
    ]) {
      const label = (s ?? '').trim();
      if (label) seen.add(label);
    }
    return [{ value: 'all', label: 'All sections' }, ...[...seen].sort().map(s => ({ value: s, label: s }))];
  }, [rotations, dutyRotations, employees]);

  const loadConfirmations = async () => {
    try {
      const params = new URLSearchParams({ coverage_date: date });
      if (section !== 'all') params.set('section', section);
      const data = await api.get<Record<string, unknown>[]>(`/api/holiday-coverage?${params}`);
      setConfirmations((Array.isArray(data) ? data : []).map(fromBackend));
      setConfirmationsError(null);
    } catch (e) {
      setConfirmationsError(e instanceof Error ? e.message : 'Confirmations could not be loaded.');
    }
  };

  useEffect(() => { void loadConfirmations(); }, [date, section]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    setActualIds(null); setActualError(null);
    api.get<{ employee_id?: string }[]>(`/api/timesheets?start_date=${date}&end_date=${date}`)
      .then(rows => { if (live) setActualIds((Array.isArray(rows) ? rows : []).map(r => String(r.employee_id ?? ''))); })
      .catch(e => { if (live) setActualError(e instanceof Error ? e.message : 'Actual attendance could not be loaded.'); });
    return () => { live = false; };
  }, [date]);

  const rows = useMemo(() => mergeCoverage(
    scheduledForDay({ rotations, dutyRotations, dutyEntries, covers, date, section: section === 'all' ? null : section }),
    { leaves, confirmations, actualEmployeeIds: actualIds ?? [], date },
  ), [rotations, dutyRotations, dutyEntries, covers, date, section, leaves, confirmations, actualIds]);

  const confirm = async (employeeId: string, employeeName: string) => {
    setBusyId(employeeId);
    try {
      await api.post('/api/holiday-coverage', { coverage_date: date, employee_id: employeeId, employee_name: employeeName, section: section === 'all' ? '' : section });
      toast.success(`${employeeName} confirmed for ${formatDate(date)}.`);
      await loadConfirmations();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Coverage could not be confirmed.'); }
    finally { setBusyId(null); }
  };

  const unconfirm = async (confirmation: CoverageConfirmation) => {
    setBusyId(confirmation.employeeId);
    try {
      await api.delete(`/api/holiday-coverage/${confirmation.id}`);
      toast.success('Confirmation removed.');
      await loadConfirmations();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Confirmation could not be removed.'); }
    finally { setBusyId(null); }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Date" className="w-44"><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <Field label="Section" className="w-52"><Select aria-label="Section" value={section} onValueChange={setSection} options={sectionOptions} /></Field>
        {holidayName && <span className="pb-2 font-sans text-body-sm text-ink-muted">{holidayName} · {formatDate(date)}</span>}
      </div>
      <p className="font-sans text-caption text-ink-muted">Confirming records the staffing plan only — it creates no hours or overtime. Actual attendance comes from saved timesheets.</p>
      {confirmationsError && <Notice tone="danger" title="Confirmations could not be loaded" action={<Button size="sm" onClick={() => void loadConfirmations()}>Try again</Button>}>{confirmationsError}</Notice>}
      {actualError && <Notice tone="warning" title="Actual attendance could not be loaded">Scheduled and confirmed facts still show; actual attendance is unknown for this date. {actualError}</Notice>}
      {rows.length === 0 ? (
        <EmptyState icon="shield" title="Nobody scheduled" description={`No standby or duty cover is rostered for ${formatDate(date)}${section !== 'all' ? ` in ${section}` : ''}.`} />
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
          {rows.map(row => (
            <li key={`${row.kind}|${row.employeeId}`} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-sans text-body font-medium text-ink">{row.employeeName}</p>
                <p className="font-sans text-caption text-ink-muted">{row.detail}</p>
              </div>
              {row.leave && <span title={row.leave.reason}><StatusBadge tone="warning">On leave — {row.leave.leave_type}</StatusBadge></span>}
              {row.confirmation
                ? <><StatusBadge tone="success">Confirmed to work</StatusBadge><Button size="sm" variant="ghost" disabled={busyId === row.employeeId} onClick={() => void unconfirm(row.confirmation!)}>Undo</Button></>
                : <Button size="sm" variant="secondary" disabled={busyId === row.employeeId || !!confirmationsError} onClick={() => void confirm(row.employeeId, row.employeeName)}>Confirm cover</Button>}
              {actualIds ? (row.actual ? <StatusBadge tone="info">Actual: on timesheet</StatusBadge> : <span className="font-sans text-caption text-ink-muted">No timesheet entry</span>) : <span className="font-sans text-caption text-ink-muted">Actual: loading…</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
