// app/timesheets/page.tsx — the NEC timesheets: one row for each person on the NEC roster and one cell for each day of the NEC
// cycle, with leave and overtime from the other modules laid over what was entered; opening a person (their name in the roster)
// shows their period as day cards or a quick-view table in a dialog, like an artisan's month. Enter a day, fill across days,
// assign shifts in bulk (with undo), see each person's totals, and download the result as Excel or PDF. Period
// notes live in their own dialog and stay in this browser; the roster itself is exactly the register (NEC, not archived). The payroll rules (the 208 cap,
// overtime buckets, night allowance) are in
// calcTotals and are unchanged.
// Salaried artisans have their own module (artisan-timesheets); this page lists NEC employment types only.
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/app-shell';
import { Button, Dialog, EmptyState, ExportButton, Field, IconButton, Notice, PageHeader, SearchField, Select, Textarea, Toolbar, MoreMenu, LoadingPulse, asString, usePersistentState } from '@/components/ui-system';
import { BulkAssignDialog } from './BulkAssignDialog';
import { calcEmployeeTotals, buildEarlyMorningOtDatesForEmployee, buildModuleOt15ByDateForEmployee } from './calcTotals';
import { countPeriodCompletion } from './completion';
import { DownloadDialog } from './DownloadDialog';
import { normalizeTimesheetEmployeeCode } from './employeeCode';
import { EntryDialog } from './EntryDialog';
import { mergeEffectiveTimesheets } from './mergeEffectiveTimesheets';
import { NecPersonView } from './NecPersonView';
import { NecScanImportPanel } from './necImport/NecScanImportPanel';
import { TimesheetGrid } from './TimesheetGrid';
import { LEAVE_TYPE_TO_STATUS, RETIRED_ROSTER_KEYS, fmtDate, defaultPeriodMonth, fmtPeriod, getDays, getNECPeriod, missingEmploymentType, necRosterIds, notesKeyFor, statusMeta } from './timesheetMeta';
import type { EditCell, Employee, Period } from './types';
import { useTimesheetEditing } from './useTimesheetEditing';
import { useTimesheetsData } from './useTimesheetsData';

/** Per-person notes for one period, kept in this browser, edited inside the Period notes dialog. Mounted with the
 *  period as its key, so a new period starts from its own notes. */
function PeriodNotes({ storageKey, people }: { storageKey: string; people: Employee[] }) {
  const [notes, setNotes] = useState<Record<string, string>>(() => { try { const v = JSON.parse(window.localStorage.getItem(storageKey) || '{}'); return v && typeof v === 'object' ? v as Record<string, string> : {}; } catch { return {}; } });
  const update = (id: string, note: string) => { const next = { ...notes, [id]: note }; setNotes(next); try { window.localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* kept until the page closes */ } };
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {people.map(p => <Field key={p.id} label={p.name} optional><Textarea rows={2} value={notes[p.id] || ''} onChange={e => update(p.id, e.target.value)} placeholder={`Notes for ${p.name.split(' ')[0]}`} /></Field>)}
    </div>
  );
}

function TimesheetsContent() {
  const [currentMonth, setCurrentMonth] = useState(() => defaultPeriodMonth());
  const activePeriod: Period = useMemo(() => getNECPeriod(currentMonth), [currentMonth]);
  const days = useMemo(() => getDays(activePeriod), [activePeriod]);
  const periodDateStrs = useMemo(() => days.map(fmtDate), [days]);

  const { allEmployees, timesheets, setTimesheets, approvedLeaves, approvedOvertime, shiftAssignments, loading, refreshing, retrying, loadError, refresh: load } = useTimesheetsData(activePeriod);

  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'dept'>('name');
  const [editCell, setEditCell] = useState<EditCell | null>(null);
  const [showDownload, setShowDownload] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [bulkOpen, setBulkOpen] = useState<{ anchor: Employee; dates?: string[]; ids?: string[] } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [personDetail, setPersonDetail] = useState<Employee | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [downloadPreset, setDownloadPreset] = useState<{ scope: 'combined' | 'individual'; empId: string } | null>(null);

  // The roster is the register, nothing else: NEC employment, not archived.
  const rosterIds = useMemo(() => necRosterIds(allEmployees), [allEmployees]);
  // One-time cleanup of the retired per-browser roster exceptions (2026-10-21): anyone who added or hid people by hand
  // had those choices silently dropped, so the keys go too instead of lingering.
  useEffect(() => { try { RETIRED_ROSTER_KEYS.forEach(k => window.localStorage.removeItem(k)); } catch { /* storage unavailable */ } }, []);
  const unclassified = useMemo(() => missingEmploymentType(allEmployees), [allEmployees]);
  const unclassifiedSignature = useMemo(() => unclassified.map(p => p.id).sort().join(','), [unclassified]);
  const [dismissedUnclassified, setDismissedUnclassified] = usePersistentState('ts_blank_type_dismissed_v1', '', asString);

  const rosterEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEmployees.filter(e => rosterIds.includes(e.id) && (!q || e.name.toLowerCase().includes(q) || e.position.toLowerCase().includes(q) || e.department.toLowerCase().includes(q)))
      .sort((a, b) => (sortBy === 'dept' ? a.department.localeCompare(b.department) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name)));
  }, [allEmployees, rosterIds, search, sortBy]);
  const openDownload = (preset: { scope: 'combined' | 'individual'; empId: string } | null) => { setDownloadPreset(preset); setShowDownload(true); };

  // Leaves and overtime store the human employee number; timesheets use the database id. This is the join between them.
  const employeeIdByHuman = useMemo(() => { const m = new Map<string, string>(); allEmployees.forEach(e => { if (e.employeeId) m.set(normalizeTimesheetEmployeeCode(e.employeeId), e.id); }); return m; }, [allEmployees]);
  // The grid's data: real saved timesheets with approved leave and overtime laid over them. A real entry always wins; the overlay only fills gaps or adds on top.
  const effectiveTimesheets = useMemo(() => mergeEffectiveTimesheets({
    timesheets, approvedLeaves, approvedOvertime, shiftAssignments, dayStrs: periodDateStrs, rosterIds, employeeIdByHuman, leaveTypeToStatus: LEAVE_TYPE_TO_STATUS, statusLabel: status => statusMeta(status).label,
  }), [timesheets, approvedLeaves, approvedOvertime, shiftAssignments, employeeIdByHuman, rosterIds, periodDateStrs]);

  const getHourTotals = useCallback((empId: string) => {
    const emp = allEmployees.find(e => e.id === empId);
    return calcEmployeeTotals(empId, effectiveTimesheets, {
      periodDates: periodDateStrs, applyRegFloorWithoutAbsent: true,
      moduleOt15ByDate: emp ? buildModuleOt15ByDateForEmployee(emp.employeeId, approvedOvertime, emp.id) : undefined,
      earlyMorningOtDates: emp ? buildEarlyMorningOtDatesForEmployee(emp.employeeId, approvedOvertime, emp.id) : undefined,
    });
  }, [effectiveTimesheets, periodDateStrs, allEmployees, approvedOvertime]);

  const summary = useMemo(() => {
    const tot = rosterEmployees.reduce((a, e) => { const t = getHourTotals(e.id); return { actual: a.actual + t.actual, reg: a.reg + t.reg, ot15: a.ot15 + t.ot15, ot20: a.ot20 + t.ot20, night: a.night + t.nightAllowanceBonus, standby: a.standby + t.standbyBonus }; }, { actual: 0, reg: 0, ot15: 0, ot20: 0, night: 0, standby: 0 });
    return { ...tot, ...countPeriodCompletion(rosterIds, days, effectiveTimesheets) };
  }, [getHourTotals, rosterEmployees, rosterIds, days, effectiveTimesheets]);
  const selectedRoll = useMemo(() => {
    const sel = rosterEmployees.filter(e => selectedIds.has(e.id));
    if (sel.length === 0) return null;
    return { count: sel.length, ...sel.reduce((a, e) => { const t = getHourTotals(e.id); return { actual: a.actual + t.actual, reg: a.reg + t.reg, ot15: a.ot15 + t.ot15, ot20: a.ot20 + t.ot20 }; }, { actual: 0, reg: 0, ot15: 0, ot20: 0 }) };
  }, [rosterEmployees, selectedIds, getHourTotals]);

  const edit = useTimesheetEditing({ timesheets, setTimesheets, effectiveTimesheets });
  const payable = summary.reg + summary.ot15 + summary.ot20 + summary.night + summary.standby;

  const toggleEmployee = useCallback((id: string) => setSelectedIds(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);
  const toggleAll = useCallback(() => setSelectedIds(prev => (rosterEmployees.length > 0 && rosterEmployees.every(e => prev.has(e.id)) ? new Set() : new Set(rosterEmployees.map(e => e.id)))), [rosterEmployees]);
  const openBulkForDay = (day: Date) => {
    if (rosterEmployees.length === 0) return;
    const ds = fmtDate(day);
    const missing = rosterEmployees.filter(emp => !effectiveTimesheets.some(ts => String(ts.employee_id) === String(emp.id) && ts.date === ds));
    setBulkOpen({ anchor: rosterEmployees[0], dates: [ds], ids: (missing.length > 0 ? missing : rosterEmployees).map(e => e.id) });
  };

  const initialUnavailable = Boolean(loadError) && allEmployees.length === 0;
  const unavailable = loading || initialUnavailable;
  const shiftMonth = (by: number) => setCurrentMonth(d => new Date(d.getFullYear(), d.getMonth() + by, 1));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Time & Attendance' }, { label: 'NEC timesheets' }]}
        title="NEC timesheets"
        description={`NEC roster, ${fmtPeriod(activePeriod)}.`}
        actions={(
          <>
            <MoreMenu items={[
              { label: 'Import scans', icon: 'documents' as const, disabled: unavailable, onSelect: () => setShowImport(true) },
            ]} />
            <Button variant="primary" icon="calendar" title="Fill or clear shifts for many people and days at once" disabled={unavailable || rosterEmployees.length === 0} onClick={() => setBulkOpen({ anchor: rosterEmployees[0] })}>Bulk assign shifts</Button>
          </>
        )}
      />

      {loading && <LoadingPulse label="Loading timesheets" />}
      {!loading && refreshing && retrying && <Notice tone="info" title="Waiting for the server">Retrying automatically.</Notice>}
      {!loading && loadError && !initialUnavailable && <Notice tone="danger" title="Could not load timesheets" action={<Button size="sm" icon="refresh" disabled={refreshing} onClick={() => { void load(allEmployees.length > 0); }}>Try again</Button>}>{loadError} The figures shown may be out of date.</Notice>}

      {!loading && initialUnavailable && <EmptyState icon="warning" title="The roster is unavailable" description={`The people could not be loaded (${loadError}), so no grid is shown. Try again.`} action={<Button icon="refresh" onClick={() => { void load(); }}>Try again</Button>} />}

      {!loading && !initialUnavailable && unclassified.length > 0 && dismissedUnclassified !== unclassifiedSignature && (
        <Notice tone="warning" title={`${unclassified.length} ${unclassified.length === 1 ? 'person has' : 'people have'} no employment type`} action={<Button size="sm" variant="ghost" aria-label="Dismiss the employment-type notice" onClick={() => setDismissedUnclassified(unclassifiedSignature)}>Dismiss</Button>}>
          {unclassified.map(p => p.name).join(', ')} {unclassified.length === 1 ? 'is' : 'are'} on no timesheet roster until classified. Set it in Personnel.
        </Notice>
      )}

      {!loading && !initialUnavailable && (
        <>
          <Toolbar filtered={search !== ''} trailing={(
            <>
              <Button variant="ghost" icon="edit" onClick={() => setShowNotes(true)} disabled={unavailable || rosterEmployees.length === 0}>Period notes</Button>
              <ExportButton label="Download" onPress={() => openDownload(null)} disabled={unavailable} />
            </>
          )}>
            <div className="flex items-center gap-1.5">
              <IconButton icon="chevron-left" variant="outline" label="Previous period" onClick={() => shiftMonth(-1)} />
              <div className="min-w-36 text-center"><p className="font-sans text-label font-semibold text-ink">{fmtPeriod(activePeriod)}</p><p className="font-sans text-caption text-ink-muted">{days.length} days, 13th to the 12th</p></div>
              <IconButton icon="chevron-right" variant="outline" label="Next period" onClick={() => shiftMonth(1)} />
              <Button variant="ghost" onClick={() => setCurrentMonth(defaultPeriodMonth())}>Current period</Button>
            </div>
            <SearchField value={search} onValueChange={setSearch} placeholder="Search name, position or department" wrapperClassName="min-w-48 max-w-md flex-1" />
            <Select aria-label="Sort by" className="w-44" value={sortBy} onValueChange={v => setSortBy(v === 'dept' ? 'dept' : 'name')} options={[{ value: 'name', label: 'Sort by name' }, { value: 'dept', label: 'Sort by department' }]} />
            {search !== '' && <Button variant="ghost" icon="close" onClick={() => setSearch('')}>Clear search</Button>}
            <span className="flex-1" />
            <p className="font-sans text-caption text-ink-muted tabular" role="status">Payable <strong className="text-ink">{payable.toFixed(1)}h</strong> · {summary.filled} of {summary.possible} days filled</p>
          </Toolbar>

      {selectedIds.size > 0 && (
        <section aria-label="Selected employees" className="flex flex-col gap-2 rounded-control border border-line bg-action-soft px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-sans text-body-sm text-ink"><strong>{selectedIds.size}</strong> {selectedIds.size === 1 ? 'employee' : 'employees'} selected</span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" icon="calendar" onClick={() => { const ids = rosterEmployees.filter(e => selectedIds.has(e.id)).map(e => e.id); const anchor = rosterEmployees.find(e => e.id === ids[0]) ?? rosterEmployees[0]; if (anchor && ids.length > 0) setBulkOpen({ anchor, ids }); }}>Assign or clear shifts</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>Clear selection</Button>
            </div>
          </div>
          {selectedRoll && <p className="font-sans text-body-sm text-ink-muted tabular">Period totals for the selected: Actual <strong className="text-ink">{selectedRoll.actual.toFixed(1)}</strong>, Reg <strong className="text-ink">{selectedRoll.reg.toFixed(1)}</strong>, 1.5× <strong className="text-ink">{selectedRoll.ot15.toFixed(1)}</strong>, 2.0× <strong className="text-ink">{selectedRoll.ot20.toFixed(1)}</strong></p>}
        </section>
      )}

            <TimesheetGrid
              employees={rosterEmployees} timesheets={effectiveTimesheets} days={days} getHourTotals={getHourTotals}
              onCellClick={(emp, day, entry) => setEditCell({ employee: emp, date: day, entry })} onQuickAdd={edit.quickAdd} onQuickRemove={edit.quickRemove}
              onBulkAssign={emp => setBulkOpen({ anchor: emp, ids: [emp.id] })} onBulkDay={openBulkForDay} onFillDays={edit.fillDays} onOpenPerson={emp => setPersonDetail(emp)}
              selectedEmployeeIds={selectedIds} onToggleEmployeeSelect={toggleEmployee} onToggleAllEmployeeSelect={toggleAll}
            />
        </>
      )}

      {editCell && (
        <EntryDialog
          key={`${editCell.employee.id}:${fmtDate(editCell.date)}`} employee={editCell.employee} date={editCell.date} entry={editCell.entry}
          onSave={data => edit.saveEntry(editCell.employee.id, editCell.date, data)} onDelete={editCell.entry?.id ? () => edit.deleteEntry(editCell.entry!.id!) : undefined} onClose={() => setEditCell(null)}
          onBulk={() => { const emp = editCell.employee; const ds = fmtDate(editCell.date); setEditCell(null); setBulkOpen({ anchor: emp, dates: [ds], ids: [emp.id] }); }}
        />
      )}
      {bulkOpen && (
        <BulkAssignDialog
          initialEmployee={bulkOpen.anchor} allEmployees={rosterEmployees} period={activePeriod} timesheets={effectiveTimesheets} prefillDates={bulkOpen.dates} initialSelectedEmployeeIds={bulkOpen.ids}
          onSave={entries => edit.bulkSave(entries)} onClear={edit.bulkClear} onClose={() => setBulkOpen(null)}
        />
      )}
      {showDownload && <DownloadDialog key={downloadPreset ? `preset-${downloadPreset.scope}-${downloadPreset.empId}` : 'default'} employees={rosterEmployees} timesheets={effectiveTimesheets} approvedOvertime={approvedOvertime} getHourTotals={getHourTotals} period={activePeriod} initialScope={downloadPreset?.scope} initialEmpId={downloadPreset?.empId} onClose={() => setShowDownload(false)} />}
      <Dialog open={!!personDetail} onOpenChange={o => { if (!o) setPersonDetail(null); }} size="xl" zoomId={personDetail ? `nec:person:${personDetail.id}` : undefined} title={personDetail?.name ?? 'Person'} description={personDetail ? `${fmtPeriod(activePeriod)} · ${personDetail.position}` : undefined}>
        {personDetail && <NecPersonView employee={personDetail} period={activePeriod} days={days} entries={effectiveTimesheets} approvedLeaves={approvedLeaves} approvedOvertime={approvedOvertime} totals={getHourTotals(personDetail.id)} onEditDay={(day, entry) => setEditCell({ employee: personDetail, date: day, entry })} onDownload={() => openDownload({ scope: 'individual', empId: personDetail.id })} />}
      </Dialog>
      <Dialog open={showNotes} onOpenChange={o => { if (!o) setShowNotes(false); }} size="lg" title="Period notes" description="Context for each person in this period. Kept in this browser only.">
        <PeriodNotes key={notesKeyFor(activePeriod)} storageKey={notesKeyFor(activePeriod)} people={rosterEmployees} />
      </Dialog>
      {showImport && <NecScanImportPanel open period={activePeriod} onClose={() => setShowImport(false)} onApplied={() => { void load(true); setShowImport(false); }} />}
    </div>
  );
}

export default function TimesheetsPage() {
  return <AppShell migrated><TimesheetsContent /></AppShell>;
}
