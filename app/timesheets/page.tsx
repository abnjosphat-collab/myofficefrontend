// app/timesheets/page.tsx — the NEC timesheets workspace: the crew grid and one person's period are two views of the same page
// (a labelled switch, or a person's name), sharing the period, the search and the day editor beside them. One row for each person
// on the NEC roster and one cell for each day of the NEC cycle, with leave and overtime from the other modules laid over what was
// entered. Enter a day, jump to the next missing day, fill across days, assign shifts in bulk (with undo), see each person's
// totals in their view, and download the result as Excel or PDF. Period notes live in their own dialog and stay in this browser;
// the roster itself is exactly the register (NEC, not archived). The payroll rules (the 208 cap, overtime buckets, night
// allowance) are in calcTotals and are unchanged.
// Salaried artisans have their own register (artisan-timesheets) under the same Timesheets module;
// this page lists NEC employment types only. TimesheetSwitcher moves between the two.
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Button, Dialog, EmptyState, ExportButton, Field, IconButton, Notice, PageHeader, SearchField, Segmented, Select, Textarea, Toolbar, MoreMenu, LoadingPulse, asString, cn, useMediaQuery, usePersistentState } from '@/components/ui-system';
import { formatFullDate } from '@/lib/format';
import { TimesheetSwitcher } from '@/components/shared/TimesheetSwitcher';
import { BulkAssignDialog } from './BulkAssignDialog';
import { calcEmployeeTotals, buildNightExtensionByDate } from './calcTotals';
import { findNextMissingDay } from './completion';
import { DownloadDialog } from './DownloadDialog';
import { normalizeTimesheetEmployeeCode } from './employeeCode';
import { EntryEditor } from './EntryEditor';
import { mergeEffectiveTimesheets } from './mergeEffectiveTimesheets';
import { NecPersonView } from './NecPersonView';
import { NeedsReviewPanel } from './NeedsReviewPanel';
import { buildReviewFindings } from './needsReview';
import { NecScanImportPanel } from './necImport/NecScanImportPanel';
import { TimesheetGrid } from './TimesheetGrid';
import { LEAVE_TYPE_TO_STATUS, RETIRED_ROSTER_KEYS, fmtDate, defaultPeriodMonth, fmtPeriod, getDays, getNECPeriod, missingEmploymentType, necRosterIds, notesKeyFor, statusMeta } from './timesheetMeta';
import type { EditCell, Employee, Period, TimesheetEntry } from './types';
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
  const [showReview, setShowReview] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [bulkOpen, setBulkOpen] = useState<{ anchor: Employee; dates?: string[]; ids?: string[] } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  // One workspace, two views. Until the clerk picks one, narrow screens start on the person list and wide ones on the crew grid.
  const narrow = useMediaQuery('(max-width: 760px)');
  const [view, setView] = useState<'crew' | 'person' | null>(null);
  const resolvedView = view ?? (narrow ? 'person' : 'crew');
  const [personId, setPersonId] = useState<string | null>(null);
  const [cursor, setCursor] = useState<{ employeeId: string; dateStr: string } | null>(null);
  const [missingNote, setMissingNote] = useState<string | null>(null);
  const returnFocusKey = useRef<string | null>(null);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const setGridScrollEl = useCallback((el: HTMLDivElement | null) => { gridScrollRef.current = el; }, []);
  const savedGridScroll = useRef<{ top: number; left: number } | null>(null);
  const todayStr = fmtDate(new Date());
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
  // A mine number held by two register rows is ambiguous (F-6): code-based joins refuse it instead of guessing.
  const employeeIdentity = useMemo(() => {
    const m = new Map<string, string>();
    const ambiguous = new Set<string>();
    allEmployees.forEach(e => {
      if (!e.employeeId) return;
      const code = normalizeTimesheetEmployeeCode(e.employeeId);
      if (!code) return;
      const prev = m.get(code);
      if (prev && prev !== e.id) ambiguous.add(code);
      else m.set(code, e.id);
    });
    return { employeeIdByHuman: m, ambiguousHumanCodes: ambiguous };
  }, [allEmployees]);
  const { employeeIdByHuman, ambiguousHumanCodes } = employeeIdentity;
  // The grid's data: real saved timesheets with approved leave and overtime laid over them. A real entry always wins; the overlay only fills gaps or adds on top.
  // Module records that cannot be matched to Personnel are counted (never named) and surfaced below (F-6).
  const mergeResult = useMemo(() => {
    const unresolvedModuleRecords = { leaves: 0, overtime: 0, standby: 0 };
    const entries = mergeEffectiveTimesheets({
      timesheets, approvedLeaves, approvedOvertime, shiftAssignments, dayStrs: periodDateStrs, rosterIds, employeeIdByHuman, leaveTypeToStatus: LEAVE_TYPE_TO_STATUS, statusLabel: status => statusMeta(status).label,
      ambiguousHumanCodes, unresolvedModuleRecords,
    });
    return { entries, unresolvedModuleRecords };
  }, [timesheets, approvedLeaves, approvedOvertime, shiftAssignments, employeeIdByHuman, ambiguousHumanCodes, rosterIds, periodDateStrs]);
  const effectiveTimesheets = mergeResult.entries;
  const unresolvedModuleRecords = mergeResult.unresolvedModuleRecords;
  const unresolvedTotal = unresolvedModuleRecords.leaves + unresolvedModuleRecords.overtime + unresolvedModuleRecords.standby;
  const unresolvedSignature = `${periodDateStrs[0] ?? ''}:${unresolvedModuleRecords.leaves}/${unresolvedModuleRecords.overtime}/${unresolvedModuleRecords.standby}`;
  const [dismissedUnresolved, setDismissedUnresolved] = usePersistentState('ts_unmatched_module_dismissed_v1', '', asString);

  const getHourTotals = useCallback((empId: string) => {
    const emp = allEmployees.find(e => e.id === empId);
    return calcEmployeeTotals(empId, effectiveTimesheets, {
      periodDates: periodDateStrs, applyRegFloorWithoutAbsent: true,
      nightExtensionByDate: emp ? buildNightExtensionByDate(emp.employeeId, approvedOvertime, emp.id, ambiguousHumanCodes) : undefined,
    });
  }, [effectiveTimesheets, periodDateStrs, allEmployees, approvedOvertime, ambiguousHumanCodes]);

  const entryKeys = useMemo(() => new Set(effectiveTimesheets.map(ts => `${ts.employee_id}:${ts.date}`)), [effectiveTimesheets]);
  const reviewCount = useMemo(() => buildReviewFindings({ employeeIds: rosterEmployees.map(e => e.id), days, saved: timesheets, effective: effectiveTimesheets, todayStr }).length, [rosterEmployees, days, timesheets, effectiveTimesheets, todayStr]);
  const selectedPerson = rosterEmployees.find(e => e.id === personId) ?? rosterEmployees[0] ?? null;

  const switchView = (next: 'crew' | 'person') => {
    if (next === 'person' && resolvedView === 'crew' && gridScrollRef.current) {
      savedGridScroll.current = { top: gridScrollRef.current.scrollTop, left: gridScrollRef.current.scrollLeft };
    }
    setView(next);
    setMissingNote(null);
  };
  // Coming back to the crew grid puts it where the clerk left it.
  useEffect(() => {
    if (resolvedView !== 'crew' || !savedGridScroll.current) return;
    const s = savedGridScroll.current;
    savedGridScroll.current = null;
    const raf = requestAnimationFrame(() => { const el = gridScrollRef.current; if (el) { el.scrollTop = s.top; el.scrollLeft = s.left; } });
    return () => cancelAnimationFrame(raf);
  }, [resolvedView]);

  // Every period change goes through here, so no editor, cursor or stale note carries across periods.
  const changePeriod = (m: Date) => { setCurrentMonth(m); setEditCell(null); setCursor(null); setMissingNote(null); };

  const openEditor = (employee: Employee, date: Date, entry?: TimesheetEntry) => {
    setCursor({ employeeId: employee.id, dateStr: fmtDate(date) });
    returnFocusKey.current = `${employee.id}:${fmtDate(date)}`;
    setEditCell({ employee, date, entry });
  };
  const closeEditor = () => {
    setEditCell(null);
    const focusKey = returnFocusKey.current;
    returnFocusKey.current = null;
    if (focusKey) requestAnimationFrame(() => { document.querySelector<HTMLElement>(`[data-cell-key="${focusKey}"]`)?.focus(); });
  };
  const goNextMissing = () => {
    const target = findNextMissingDay({
      employees: rosterEmployees, days, entryKeys, todayStr, cursor,
      personId: resolvedView === 'person' ? (selectedPerson?.id ?? null) : null,
    });
    if (!target) {
      setMissingNote(resolvedView === 'person' && selectedPerson ? `No missing working days for ${selectedPerson.name.split(' ')[0]} in this period.` : 'No missing working days in this period.');
      return;
    }
    const emp = rosterEmployees[target.employeeIndex];
    const day = days[target.dayIndex];
    setMissingNote(`Next missing: ${emp.name}, ${formatFullDate(day)}.`);
    if (resolvedView === 'crew') {
      requestAnimationFrame(() => {
        const container = gridScrollRef.current;
        const cell = document.querySelector<HTMLElement>(`[data-cell-key="${emp.id}:${target.dateStr}"]`);
        if (container && cell) {
          const cr = container.getBoundingClientRect(); const r = cell.getBoundingClientRect();
          container.scrollBy({ left: r.left - cr.left - (cr.width - r.width) / 2, top: r.top - cr.top - (cr.height - r.height) / 2, behavior: 'smooth' });
        }
      });
    }
    openEditor(emp, day, undefined);
  };
  const saveAndNext = () => {
    if (!editCell) return;
    const emp = editCell.employee;
    const target = findNextMissingDay({
      employees: rosterEmployees, days, entryKeys, todayStr,
      cursor: { employeeId: emp.id, dateStr: fmtDate(editCell.date) }, personId: emp.id,
    });
    if (!target) {
      toast.info(`No more missing working days for ${emp.name.split(' ')[0]}.`);
      closeEditor();
      return;
    }
    openEditor(emp, days[target.dayIndex], undefined);
  };
  const selectedRoll = useMemo(() => {
    const sel = rosterEmployees.filter(e => selectedIds.has(e.id));
    if (sel.length === 0) return null;
    return { count: sel.length, ...sel.reduce((a, e) => { const t = getHourTotals(e.id); return { actual: a.actual + t.actual, reg: a.reg + t.reg, ot15: a.ot15 + t.ot15, ot20: a.ot20 + t.ot20 }; }, { actual: 0, reg: 0, ot15: 0, ot20: 0 }) };
  }, [rosterEmployees, selectedIds, getHourTotals]);

  const edit = useTimesheetEditing({ timesheets, setTimesheets, effectiveTimesheets });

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
  const shiftMonth = (by: number) => changePeriod(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + by, 1));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="NEC timesheets"
        description={`NEC roster, ${fmtPeriod(activePeriod)}.`}
        actions={(
          <>
            <ExportButton label="Download" onPress={() => openDownload(null)} disabled={unavailable} />
            <MoreMenu items={[
              { label: 'Import scans', icon: 'documents' as const, disabled: unavailable, onSelect: () => setShowImport(true) },
              { label: 'Period notes', icon: 'edit' as const, disabled: unavailable || rosterEmployees.length === 0, onSelect: () => setShowNotes(true) },
            ]} />
          </>
        )}
      />
      <div><TimesheetSwitcher active="nec" /></div>

      {loading && <LoadingPulse label="Loading timesheets" />}
      {!loading && refreshing && retrying && <Notice tone="info" title="Waiting for the server">Retrying automatically.</Notice>}
      {!loading && loadError && !initialUnavailable && <Notice tone="danger" title="Could not load timesheets" action={<Button size="sm" icon="refresh" disabled={refreshing} onClick={() => { void load(allEmployees.length > 0); }}>Try again</Button>}>{loadError} The figures shown may be out of date.</Notice>}

      {!loading && initialUnavailable && <EmptyState icon="warning" title="The roster is unavailable" description={`The people could not be loaded (${loadError}), so no grid is shown. Try again.`} action={<Button icon="refresh" onClick={() => { void load(); }}>Try again</Button>} />}

      {!loading && !initialUnavailable && unclassified.length > 0 && dismissedUnclassified !== unclassifiedSignature && (
        <Notice tone="warning" title={`${unclassified.length} ${unclassified.length === 1 ? 'person has' : 'people have'} no employment type`} action={<Button size="sm" variant="ghost" aria-label="Dismiss the employment-type notice" onClick={() => setDismissedUnclassified(unclassifiedSignature)}>Dismiss</Button>}>
          {unclassified.map(p => p.name).join(', ')} {unclassified.length === 1 ? 'is' : 'are'} on no timesheet roster until classified. Set it in Personnel.
        </Notice>
      )}

      {!loading && !initialUnavailable && unresolvedTotal > 0 && dismissedUnresolved !== unresolvedSignature && (
        <Notice tone="warning" title={`${unresolvedTotal} module ${unresolvedTotal === 1 ? 'record' : 'records'} could not be matched to Personnel`} action={<Button size="sm" variant="ghost" aria-label="Dismiss the unmatched-records notice" onClick={() => setDismissedUnresolved(unresolvedSignature)}>Dismiss</Button>}>
          {[
            unresolvedModuleRecords.leaves > 0 && `${unresolvedModuleRecords.leaves} leave`,
            unresolvedModuleRecords.overtime > 0 && `${unresolvedModuleRecords.overtime} overtime`,
            unresolvedModuleRecords.standby > 0 && `${unresolvedModuleRecords.standby} standby`,
          ].filter(Boolean).join(', ')} {unresolvedTotal === 1 ? 'record is' : 'records are'} not shown on this timesheet. The mine number matches nobody in Personnel (or more than one person) — fix it in Personnel, Leaves, Overtime or Shifts.
        </Notice>
      )}

      {!loading && !initialUnavailable && (
        <>
          <Toolbar inline={2} filtered={search !== ''} onClear={() => setSearch('')}>
            <div className="flex flex-wrap items-center gap-1.5">
              <IconButton icon="chevron-left" variant="outline" label="Previous period" onClick={() => shiftMonth(-1)} />
              <div className="min-w-36 text-center"><p className="font-sans text-label font-semibold text-ink">{fmtPeriod(activePeriod)}</p><p className="font-sans text-caption text-ink-muted">{days.length} days, 13th to the 12th</p></div>
              <IconButton icon="chevron-right" variant="outline" label="Next period" onClick={() => shiftMonth(1)} />
              <Select aria-label="Jump to period" className="w-64 max-w-full" value={fmtDate(currentMonth)} onValueChange={v => changePeriod(new Date(`${v}T00:00:00`))}
                options={[-2, -1, 0, 1, 2].map(off => { const m = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + off, 1); return { value: fmtDate(m), label: fmtPeriod(getNECPeriod(m)) }; })} />
              {fmtDate(currentMonth) !== fmtDate(defaultPeriodMonth()) && <Button variant="ghost" onClick={() => changePeriod(defaultPeriodMonth())}>Current period</Button>}
            </div>
            <SearchField value={search} onValueChange={setSearch} placeholder="Search name, position or department" wrapperClassName="min-w-48 max-w-md flex-1" />
            <Select aria-label="Sort by" className="w-44" value={sortBy} onValueChange={v => setSortBy(v === 'dept' ? 'dept' : 'name')} options={[{ value: 'name', label: 'Sort by name' }, { value: 'dept', label: 'Sort by department' }]} />
            <Segmented label="View" value={resolvedView} onValueChange={v => switchView(v === 'person' ? 'person' : 'crew')} options={[{ value: 'crew', label: 'Crew' }, { value: 'person', label: 'Person' }]} />
          </Toolbar>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" disabled={unavailable || rosterEmployees.length === 0} onClick={goNextMissing}>Next missing day</Button>
            <Button variant="secondary" icon="flag" disabled={unavailable || rosterEmployees.length === 0} onClick={() => setShowReview(true)}>Needs review ({reviewCount})</Button>
            <span role="status" aria-live="polite" className="font-sans text-caption text-ink-muted">{missingNote ?? 'Jumps to the next working day with no entry.'}</span>
            <span className="flex-1" />
            <Button variant="primary" icon="calendar" title="Fill or clear shifts for many people and days at once" disabled={unavailable || rosterEmployees.length === 0} onClick={() => setBulkOpen({ anchor: rosterEmployees[0] })}>Bulk assign shifts</Button>
          </div>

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

          <div className={cn('grid grid-cols-1 items-start gap-4', editCell && 'xl:grid-cols-[minmax(0,1fr)_22rem]')}>
            <div className="min-w-0 overflow-x-clip">
              {resolvedView === 'person' ? (
                selectedPerson ? (
                  <div className="flex flex-col gap-3">
                    <Field label="Employee" className="w-64">
                      <Select aria-label="Employee" value={selectedPerson.id} onValueChange={v => { setPersonId(v); setCursor(c => (c && c.employeeId === v ? c : null)); }} options={rosterEmployees.map(e => ({ value: e.id, label: e.name }))} />
                    </Field>
                    <NecPersonView employee={selectedPerson} period={activePeriod} days={days} entries={effectiveTimesheets} approvedLeaves={approvedLeaves} approvedOvertime={approvedOvertime} totals={getHourTotals(selectedPerson.id)} ambiguousHumanCodes={ambiguousHumanCodes} onEditDay={(day, entry) => openEditor(selectedPerson, day, entry)} onDownload={() => openDownload({ scope: 'individual', empId: selectedPerson.id })} />
                  </div>
                ) : <EmptyState icon="employees" title="No employees on this roster" description="Set NEC employment on the Personnel page and they appear here on their own." />
              ) : (
                <TimesheetGrid
                  employees={rosterEmployees} timesheets={effectiveTimesheets} days={days} getHourTotals={getHourTotals}
                  onCellClick={(emp, day, entry) => openEditor(emp, day, entry)} onQuickAdd={edit.quickAdd} onQuickRemove={edit.quickRemove}
                  onBulkAssign={emp => setBulkOpen({ anchor: emp, ids: [emp.id] })} onBulkDay={openBulkForDay} onFillDays={edit.fillDays}
                  onOpenPerson={emp => { setPersonId(emp.id); switchView('person'); }}
                  selectedEmployeeIds={selectedIds} onToggleEmployeeSelect={toggleEmployee} onToggleAllEmployeeSelect={toggleAll}
                  onScrollContainer={setGridScrollEl}
                />
              )}
            </div>
            {editCell && (
              <div className="order-first xl:order-none xl:sticky xl:top-4">
                <EntryEditor
                  key={`${editCell.employee.id}:${fmtDate(editCell.date)}`} employee={editCell.employee} date={editCell.date} entry={editCell.entry}
                  onSave={data => edit.saveEntry(editCell.employee.id, editCell.date, data, editCell.entry ?? null)} onDelete={editCell.entry?.id ? () => edit.deleteEntry(editCell.entry!.id!) : undefined} onClose={closeEditor}
                  onSaveNext={saveAndNext}
                  onBulk={() => { const emp = editCell.employee; const ds = fmtDate(editCell.date); returnFocusKey.current = null; setEditCell(null); setBulkOpen({ anchor: emp, dates: [ds], ids: [emp.id] }); }}
                />
              </div>
            )}
          </div>
        </>
      )}

      {bulkOpen && (
        <BulkAssignDialog
          initialEmployee={bulkOpen.anchor} allEmployees={rosterEmployees} period={activePeriod} timesheets={effectiveTimesheets} prefillDates={bulkOpen.dates} initialSelectedEmployeeIds={bulkOpen.ids}
          onSave={entries => edit.bulkSave(entries)} onClear={edit.bulkClear} onClose={() => setBulkOpen(null)}
        />
      )}
      {showDownload && <DownloadDialog key={downloadPreset ? `preset-${downloadPreset.scope}-${downloadPreset.empId}` : 'default'} employees={rosterEmployees} timesheets={effectiveTimesheets} approvedOvertime={approvedOvertime} getHourTotals={getHourTotals} period={activePeriod} ambiguousHumanCodes={ambiguousHumanCodes} initialScope={downloadPreset?.scope} initialEmpId={downloadPreset?.empId} onClose={() => setShowDownload(false)} />}
      <NeedsReviewPanel open={showReview} onOpenChange={setShowReview} employees={rosterEmployees} days={days} saved={timesheets} effective={effectiveTimesheets} todayStr={todayStr}
        onOpenDay={(employeeId, dateStr) => { const emp = rosterEmployees.find(e => e.id === employeeId); const day = days.find(d => fmtDate(d) === dateStr); if (emp && day) openEditor(emp, day, effectiveTimesheets.find(ts => String(ts.employee_id) === employeeId && ts.date === dateStr)); }}
        onApply={entries => edit.bulkSave(entries)} />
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
