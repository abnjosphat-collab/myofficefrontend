// app/overtime/page.tsx — overtime: record requests (singly or for a crew), review and approve them with a signature, look back over
// the pattern of overtime, and roll a week up per person.
'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Button, useConfirm, DataRegion, DataTable, EmptyState, IconButton, Input, Menu, MenuContent, MenuItem, MenuTrigger, MotionList, MotionListItem, Notice, PageHeader, Pagination, RecordCard, PersonAvatar, SearchField, Select, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger, Toolbar, UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE, deriveDataStatus, isTransientStatus, lookupName, pageSlice, sortRows, useViewPreference, type Column, type SortState, FilterField, LoadingPulse, ZoomLink } from '@/components/ui-system';
import { ApprovalGate, type SignatureResult } from '@/components/shared/ApprovalGate';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { fmtDate } from '@/components/shared/utils';
import { useEmployees } from '@/hooks/useLookups';
import { exportFilename } from '@/lib/exportUtils';
import { toLocalISODate } from '@/lib/dates';
import { overtimeCostCentre, recordsForEngineeringCostCentreExport } from './calcOvertime';
import { BulkOvertimeForm } from './BulkOvertimeForm';
import { EmployeePicks, type PickedPerson } from './EmployeePicks';
import { MonthlyOvertimeDownload } from './MonthlyOvertimeDownload';
import { InsightsView } from './insights/InsightsView';
import { OTBulkEditDialog } from './OTBulkEditDialog';
import { OvertimeDetail } from './OvertimeDetail';
import { BudgetView } from './BudgetView';
import { SummariesView } from './SummariesView';
import { OvertimeForm } from './OvertimeForm';
import { NO_FILTERS, filterRecords, isFiltered, monthOptions, normalizeWeeklyName, recordHours, similarRecords, summarise, summarisePerson, timeSpan, type OTFilters } from './overtimeLogic';
import { TYPE_LABELS, payoutMeta, planningMeta, statusMeta, typeMeta } from './overtimeMeta';
import { OT_TYPES, STATUSES, type OTRecord } from './types';
import { WeeklySummary } from './WeeklySummary';
import { TakeLieuLeaveDialog } from './TakeLieuLeaveDialog';
import { bulkUpdateOTStatus, createOT, deleteOT, fetchOTById, fetchTakenLieuLeave, updateOT, useOvertime, type TakeLieuLeaveResult, type TakenLieuLeave } from './useOvertimeData';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { summariseNames, useBulkDelete } from '@/lib/useBulkDelete';
import { RegisterFlag, RegisterNotice, useRegisterCheck } from '@/components/shared/RegisterCheck';
import { TotalsStrip } from '@/components/shared/timesheet/TotalsStrip';
import { useAuth } from '@/lib/auth-context';
import { deepSignDecision } from '@/lib/deepSign';
import { useRecordDeepLink } from '@/lib/useRecordDeepLink';
import { isUnconfirmedMutation, UnconfirmedMutationError } from '@/lib/mutationOutcome';
import { mergeConfirmedOT } from './useOvertimeData';
import { readStatusParam } from '@/lib/useDeepLink';
import { normalizeTimesheetEmployeeCode } from '../timesheets/employeeCode';

const EXPORT_COLUMNS: DLColumn[] = [
  { key: 'employee_name', label: 'Employee', width: 20 }, { key: 'employee_id', label: 'ID', width: 20 }, { key: 'position', label: 'Position', width: 20 },
  { key: 'cost_centre', label: 'Cost Centre', width: 24, format: (_v, row) => overtimeCostCentre(row as unknown as OTRecord) },
  { key: 'overtime_type', label: 'Type', width: 20, format: v => TYPE_LABELS[v as keyof typeof TYPE_LABELS] ?? String(v) },
  { key: 'date', label: 'Date', width: 20, format: v => fmtDate(v as string) }, { key: 'start_time', label: 'Start', width: 20 }, { key: 'end_time', label: 'End', width: 20 },
  { key: 'reason', label: 'Reason', width: 20 }, { key: 'status', label: 'Status', width: 20 },
];
const ALL = 'all';
const TYPE_OPTIONS = [{ value: ALL, label: 'All types' }, ...OT_TYPES.map(t => ({ value: t, label: TYPE_LABELS[t] }))];
const ORDER = [{ value: 'desc', label: 'Newest first' }, { value: 'asc', label: 'Oldest first' }];
const SIZES = [{ value: '25', label: '25 per page' }, { value: '50', label: '50 per page' }, { value: '100', label: '100 per page' }];

function PersonStatsStrip({ name, range, summary: s }: { name: string; range: string; summary: import('./overtimeLogic').PersonOvertimeSummary }) {
  const foot = [`${range} · any status`, s.excluded > 0 ? `excludes ${s.excluded} rejected or cancelled` : '', s.unmarked > 0 ? `${s.unmarked} unmarked counted as unplanned` : ''].filter(Boolean).join(' · ');
  const countHours = (count: number, hours: number) => `${count} · ${hours.toFixed(1)}h`;
  return (
    <TotalsStrip
      label={`Quick stats for ${name}`}
      title={name}
      figures={[
        { value: String(s.instances), label: s.instances === 1 ? 'Instance' : 'Instances', dim: s.instances === 0 },
        { value: `${s.hours.toFixed(1)}h`, label: 'Total hours', hero: true },
        { value: countHours(s.planned.count, s.planned.hours), label: 'Planned', dim: s.planned.count === 0 },
        { value: countHours(s.unplanned.count, s.unplanned.hours), label: 'Unplanned', dim: s.unplanned.count === 0 },
        { value: String(s.pending), label: 'Pending', dim: s.pending === 0 },
      ]}
      foot={<p className="font-sans text-caption text-ink-muted">{foot}</p>}
    />
  );
}

function Badges({ r }: { r: OTRecord }) {
  const type = typeMeta(r.overtime_type); const plan = planningMeta(r.planning_status); const pay = payoutMeta(r.payout_method);
  return <>{<StatusBadge tone={type.tone}>{type.label}</StatusBadge>}{plan && <StatusBadge tone={plan.tone}>{plan.label}</StatusBadge>}{pay && <StatusBadge tone={pay.tone}>{pay.label}</StatusBadge>}</>;
}

function recentMonthOptions() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Harare', year: 'numeric', month: '2-digit',
  }).formatToParts();
  const year = Number(parts.find(part => part.type === 'year')?.value);
  const month = Number(parts.find(part => part.type === 'month')?.value);
  return Array.from({ length: 12 }, (_, offset) => {
    const start = new Date(year, month - offset - 1, 1);
    const end = new Date(year, month - offset, 0);
    const from = toLocalISODate(start);
    return {
      key: from.slice(0, 7), from, to: toLocalISODate(end),
      label: new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(start),
    };
  });
}

function OvertimeContent() {
  const confirmDelete = useConfirmDelete();
  const { confirmBulkDelete, deleting } = useBulkDelete();
  const confirm = useConfirm();
  const employees = useEmployees();
  const [tab, setTab] = useState('records');
  const [view, setView] = useViewPreference('overtime', VIEW_CARDS_TABLE);
  const [recentMonths] = useState(recentMonthOptions);
  const [filters, setFilters] = useState<OTFilters>(() => ({
    ...NO_FILTERS, from: recentMonths[0].from, to: recentMonths[0].to,
  }));
  // Reports handle their own date selections. The Records tab only needs the
  // selected shift dates. Explicit All months still permits historical work.
  const list = useOvertime(tab === 'records' ? filters.from : '', tab === 'records' ? filters.to : '');
  const records = list.items;
  const [people, setPeople] = useState<PickedPerson[]>([]);
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [sort, setSort] = useState<SortState>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [formFor, setFormFor] = useState<{ record: OTRecord | null } | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [takeFor, setTakeFor] = useState<OTRecord | null>(null);
  const [takenLookup, setTakenLookup] = useState<{ id: string; leave: TakenLieuLeave | null } | null>(null);
  const [gate, setGate] = useState<{ kind: 'approve' | 'reject'; ids: string[] } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
// Tick boxes appear only in select mode (owner, 18 Dec 2026); Done exits and clears.
const [selecting, setSelecting] = useState(false);
const toggleSelecting = () => { if (selecting) setSelected(new Set()); setSelecting(v => !v); };
  const register = useRegisterCheck();
  const [unmatchedOnly, setUnmatchedOnly] = useState(false);
  const set = (patch: Partial<OTFilters>) => {
    setFilters(f => ({ ...f, ...patch }));
    if ('from' in patch || 'to' in patch) setSelected(new Set());
    setPage(1);
  };
  // ?status=pending arrives from the bell's "View all" — apply once on mount (an
  // effect, not an initializer, so server and client render the same first HTML).
  useEffect(() => {
    const s = readStatusParam(['all', ...STATUSES]);
    // Mount-once external read (the URL), not a cascading render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (s) setFilters(prev => ({ ...prev, status: s, from: '', to: '' }));
  }, []);
  const employeeIds = useMemo(() => people.map(p => p.employee_id), [people]);
  const effective = useMemo<OTFilters>(() => ({ ...filters, employeeIds }), [filters, employeeIds]);
  const filtered = unmatchedOnly || isFiltered(effective);

  const viewing = useMemo(() => records.find(r => String(r.id) === viewingId) ?? null, [records, viewingId]);
  const takenLeave = viewing && takenLookup && String(viewing.id) === takenLookup.id ? takenLookup.leave : null;
  useEffect(() => {
    if (!viewing || viewing.status !== 'approved' || viewing.payout_method !== 'lieu') return;
    let live = true;
    fetchTakenLieuLeave(viewing.id).then(leave => { if (live) setTakenLookup({ id: String(viewing.id), leave }); }).catch(() => { if (live) setTakenLookup({ id: String(viewing.id), leave: null }); });
    return () => { live = false; };
  }, [viewing]);
  const taken = (result: TakeLieuLeaveResult, record: OTRecord) => {
    setTakenLookup({ id: String(record.id), leave: result.leave });
    toast.success(result.created ? 'Leave recorded in the Leaves module.' : `Leave was already recorded (${fmtDate(result.leave.start_date)}${result.leave.end_date !== result.leave.start_date ? ` → ${fmtDate(result.leave.end_date)}` : ''}).`);
    setTakeFor(null);
  };
  const unmatched = useMemo(() => records.filter(r => register.matchOf(r) !== 'linked'), [records, register]);
  const deletableUnmatched = useMemo(() => unmatched.filter(r => r.status !== 'approved' && r.status !== 'paid'), [unmatched]);
  const matches = useMemo(() => filterRecords(unmatchedOnly ? unmatched : records, effective, order), [records, unmatched, unmatchedOnly, effective, order]);
  const rows = useMemo(() => sortRows(matches, sort, (r, id) => (id === 'hours' ? recordHours(r) : id === 'date' ? r.date : id === 'employee' ? r.employee_name.toLowerCase() : String(r[id as keyof OTRecord] ?? '').toLowerCase())), [matches, sort]);
  const visible = pageSlice(rows, page, pageSize);
  const listCalm = JSON.stringify([effective, order, unmatchedOnly, sort, page, pageSize]);
  const stats = useMemo(() => summarise(records), [records]);
  const months = useMemo(() => {
    const known = new Map(recentMonths.map(value => [value.key, value]));
    for (const value of monthOptions(records)) known.set(value.key, value);
    return [...known.values()].sort((a, b) => b.key.localeCompare(a.key));
  }, [recentMonths, records]);
  const activeMonth = months.find(m => m.from === filters.from && m.to === filters.to)?.key ?? null;
  const engineering = useMemo(() => recordsForEngineeringCostCentreExport(records), [records]);
  const pending = useMemo(() => records.filter(r => r.status === 'pending' && selected.has(String(r.id))), [records, selected]);
  const gateRecords = useMemo(() => (gate ? records.filter(r => gate.ids.includes(String(r.id))) : []), [gate, records]);
  const selectedRecords = useMemo(() => records.filter(r => selected.has(String(r.id))), [records, selected]);
  const selectSimilar = (r: OTRecord) => {
    const same = similarRecords(rows, r);
    setSelected(new Set(same.map(x => String(x.id))));
    toast.success(same.length === 1 ? 'Only this request matches that person and day.' : `Selected ${same.length} requests from ${r.employee_name} on ${fmtDate(r.date)}.`);
  };
  const appliedBulkEdit = (updated: OTRecord[], result: { succeeded: number; failed: number; errors: string[] }) => {
    list.commitItems(prev => { const m = new Map(prev.map(r => [String(r.id), r])); updated.forEach(u => m.set(String(u.id), u)); return [...m.values()]; });
    if (result.failed > 0) toast.warning(result.errors[0] ?? `${result.failed} could not be changed.`);
    if (result.succeeded > 0) toast.success(`Updated ${result.succeeded} ${result.succeeded === 1 ? 'request' : 'requests'}.`);
    setSelected(new Set());
  };
  const status = deriveDataStatus({ loaded: list.loaded, loading: list.loading, error: list.error, errorStatus: list.errorStatus, count: matches.length, transient: isTransientStatus(list.errorStatus) });
  const tile = { loading: list.loading && !list.loaded, unavailable: !list.loaded && !list.loading };
  const statusRows = [
    { value: ALL, label: 'Requests', detail: `${stats.total} · ${Math.round(stats.hours)}h`, tone: false },
    { value: 'pending', label: 'Pending', detail: `${stats.pending} waiting`, tone: stats.pending > 0 },
    { value: 'approved', label: 'Approved', detail: `${stats.approved} approved`, tone: false },
    { value: 'rejected', label: 'Rejected', detail: `${stats.rejected} rejected`, tone: stats.rejected > 0 },
  ] as const;
  const moreActive = (filters.from ? 1 : 0) + (filters.to ? 1 : 0) + (filters.status !== ALL ? 1 : 0) + (filters.type !== ALL ? 1 : 0);
  const clear = () => { setFilters(NO_FILTERS); setPeople([]); setUnmatchedOnly(false); setSelected(new Set()); setPage(1); };
  const monthChoices = useMemo(() => [{ value: '', label: 'All months' }, ...months.map(m => ({ value: m.key, label: m.label }))], [months]);
  const chooseMonth = (key: string) => { const m = months.find(x => x.key === key); set(m ? { from: m.from, to: m.to } : { from: '', to: '' }); };
  const personStats = useMemo(() => {
    if (people.length !== 1) return null;
    const inRange = filterRecords(records, { ...NO_FILTERS, from: filters.from, to: filters.to, employeeIds: [people[0].employee_id] }, order);
    // The picked person's register employment type picks their monthly slip cycle automatically
    // (NEC 13th–12th for NEC staff, calendar month otherwise): matched by normalised mine number
    // (C1 and C0001 are the same person), then by the picker's own display name.
    const pickedCode = normalizeTimesheetEmployeeCode(people[0].employee_id);
    const registerPerson = (pickedCode ? employees.find(e => normalizeTimesheetEmployeeCode(String(e.employee_id ?? '')) === pickedCode) : undefined)
      ?? employees.find(e => normalizeWeeklyName(lookupName(e)) === normalizeWeeklyName(people[0].name));
    return { person: people[0], summary: summarisePerson(inRange), employmentType: String(registerPerson?.employment_type ?? '') };
  }, [people, records, filters.from, filters.to, order, employees]);
  const togglePerson = (id: string, name: string) => { if (!id) return; setPeople(p => (p.some(x => x.employee_id === id) ? [] : [{ employee_id: id, name }])); setPage(1); };

  const replace = (updated: OTRecord) => list.commitItems(prev => prev.map(r => (String(r.id) === String(updated.id) ? updated : r)));
  const save = async (payload: Record<string, unknown>, id?: number | string) => {
    if (id) { replace(await updateOT(id, payload)); toast.success('Request updated.'); }
    else {
      try {
        const created = await createOT(payload);
        list.commitItems(prev => mergeConfirmedOT(prev, created));
        toast.success('Overtime request submitted.');
      } catch (error) {
        if (isUnconfirmedMutation(error)) {
          void list.refetch();
          throw new UnconfirmedMutationError(`${error instanceof Error ? error.message : 'No save confirmation received.'} The request may already be saved. Check the refreshed register before retrying.`);
        }
        throw error;
      }
    }
  };
  const remove = async (r: OTRecord) => {
    if (r.status === 'approved' || r.status === 'paid') { toast.error('An approved request cannot be deleted: it may already have been counted in payroll. Use Cancel request instead; that keeps the history.'); return; }
    await confirmDelete({ title: 'Delete this overtime request?', message: `${r.employee_name}, ${fmtDate(r.date)}. The record is kept in Recently deleted.`, what: 'The request', run: async () => { await deleteOT(r.id); list.commitItems(prev => prev.filter(row => String(row.id) !== String(r.id))); setViewingId(null); }, done: 'Request deleted.' });
  };
  const removeUnmatched = () => {
    if (!deletableUnmatched.length) return;
    const n = deletableUnmatched.length;
    const kept = unmatched.length - n;
    void confirmBulkDelete({
      title: `Delete ${n} unmatched overtime ${n === 1 ? 'request' : 'requests'}?`,
      message: `${summariseNames(deletableUnmatched.map(r => r.employee_name))}.${kept > 0 ? ` ${kept} approved ${kept === 1 ? 'request is' : 'requests are'} kept — cancel ${kept === 1 ? 'it' : 'them'} instead.` : ''} This cannot be undone.`,
      ids: deletableUnmatched.map(r => r.id), run: id => deleteOT(id), singular: 'overtime request', plural: 'overtime requests', after: () => list.refetch(),
    });
  };
  const cancelRequest = async (r: OTRecord) => {
    if (!await confirm({ title: 'Cancel this overtime request?', message: `${r.employee_name}, ${fmtDate(r.date)}. It stays in the history as cancelled and no longer counts.`, confirmLabel: 'Cancel request', destructive: true })) return;
    try {
      replace(await updateOT(r.id, { status: 'cancelled' }));
      toast.success('Overtime request cancelled.');
      setViewingId(null);
    } catch (e) {
      toast.error(`The request was not cancelled: ${e instanceof Error ? e.message : 'the server did not accept it.'}`);
    }
  };
  const decide = async (sig: SignatureResult) => {
    if (!gate) return;
    const approve = gate.kind === 'approve';
    // Who approved or rejected, and when, is recorded by the server from the signed-in session; only the drawn signature is sent.
    const body = approve ? { approval_signature: sig.dataUrl } : {};
    if (gate.ids.length === 1) {
      replace(await updateOT(gate.ids[0], { status: approve ? 'approved' : 'rejected', ...body }));
      toast.success(approve ? 'Overtime approved.' : 'Overtime rejected.');
    } else {
      const result = await bulkUpdateOTStatus({ ids: gate.ids, status: approve ? 'approved' : 'rejected', ...body });
      list.commitItems(prev => { const m = new Map(prev.map(r => [String(r.id), r])); result.updated.forEach(u => m.set(String(u.id), u)); return [...m.values()]; });
      if (result.failed > 0) toast.warning(`${result.failed} could not be ${approve ? 'approved' : 'rejected'} (already decided or missing).`);
      if (result.succeeded > 0) toast.success(`${approve ? 'Approved' : 'Rejected'} ${result.succeeded} ${result.succeeded === 1 ? 'request' : 'requests'}.`);
      setSelected(new Set());
    }
    setViewingId(null);
  };
  const openGate = (kind: 'approve' | 'reject', rs: OTRecord[]) => { setViewingId(null); setGate({ kind, ids: rs.map(r => String(r.id)) }); };
  // Bell deep link (?open=<id>&sign=approve): land on the record, gate up for a manager.
  const { isAtLeast, loading: authLoading, scope } = useAuth();
  const [deepNotice, setDeepNotice] = useState<string | null>(null);
  useRecordDeepLink({
    records,
    // Auth must be settled too: the sign guard reads the role, and deciding
    // while the profile is still loading would refuse a real manager.
    ready: (list.loaded || !!list.error) && !authLoading,
    listFailed: !list.loaded && !!list.error,
    getId: r => r.id,
    fetchById: fetchOTById,
    merge: row => list.setItems(prev => (prev.some(r => String(r.id) === String(row.id)) ? prev : [...prev, row])),
    flags: ['sign'],
    onOpen: (record, flags) => {
      const decision = deepSignDecision('overtime request', record, flags.sign, isAtLeast('manager'));
      if (decision.gate) openGate('approve', [record]);
      else {
        setViewingId(String(record.id));
        if (decision.notice) setDeepNotice(decision.notice);
      }
    },
    onMissing: (id, reason) => setDeepNotice(reason === 'gone'
      ? `That overtime request (#${id}) no longer exists — it may have been deleted.`
      : `That overtime request (#${id}) could not be loaded — try again from the bell.`),
  });

  const actionsOf = (r: OTRecord) => (
    <span className="inline-flex gap-1">
      {r.status === 'pending' && <>
        <IconButton icon="success" size="sm" variant="ghost" label={`Approve the request from ${r.employee_name}, ${fmtDate(r.date)}`} onClick={() => openGate('approve', [r])} />
        <IconButton icon="close" size="sm" variant="ghost" label={`Reject the request from ${r.employee_name}, ${fmtDate(r.date)}`} onClick={() => openGate('reject', [r])} />
      </>}
      {r.status === 'approved' && r.payout_method === 'lieu' && <IconButton icon="clock" size="sm" variant="ghost" label={`Mark the leave as taken for the request from ${r.employee_name}, ${fmtDate(r.date)}`} onClick={() => setTakeFor(r)} />}
      <IconButton icon="edit" size="sm" variant="ghost" label={`Edit the request from ${r.employee_name}, ${fmtDate(r.date)}`} onClick={() => setFormFor({ record: r })} />
      <IconButton icon="select-similar" size="sm" variant="ghost" label={`Select similar requests to the one from ${r.employee_name}, ${fmtDate(r.date)} (same person, same day)`} onClick={() => selectSimilar(r)} />
      <IconButton icon="delete" size="sm" variant="ghost" label={`Delete the request from ${r.employee_name}, ${fmtDate(r.date)}`} onClick={() => remove(r)} />
    </span>
  );
  const COLUMNS: Column<OTRecord>[] = [
    { id: 'employee', header: 'Employee', sortable: true, sticky: true, cell: r => <div className="min-w-0"><p className="font-medium text-ink">{r.employee_name}</p><p className="text-caption text-ink-muted">{[r.employee_id, r.position].filter(Boolean).join(', ')}</p><RegisterFlag match={register.matchOf(r)} /></div> },
    { id: 'type', header: 'Type', cell: r => <div className="flex flex-wrap gap-1"><Badges r={r} /></div> },
    { id: 'cost', header: 'Cost centre', hideBelow: 'lg', cell: r => <span className="text-ink-muted">{overtimeCostCentre(r)}</span> },
    { id: 'date', header: 'Date', sortable: true, cell: r => <div className="whitespace-nowrap"><p className="tabular">{fmtDate(r.date)}</p><p className="text-caption text-ink-muted tabular">{timeSpan(r)}</p></div> },
    { id: 'hours', header: 'Hours', sortable: true, numeric: true, cell: r => { const h = recordHours(r); return h > 0 ? <span className="font-semibold tabular">{h.toFixed(1)}h</span> : <span className="text-ink-muted">Not set</span>; } },
    { id: 'reason', header: 'Reason', hideBelow: 'lg', cell: r => <span className="line-clamp-2 max-w-[16rem]">{r.reason || <span className="text-ink-muted">None</span>}</span> },
    { id: 'status', header: 'Status', cell: r => { const s = statusMeta(r.status); return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>; } },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Time & Attendance' }, { label: 'Overtime' }]}
        title="Overtime"
        description={scope ? `Submit overtime, approve it with a signature, and see where the hours go — showing ${scope} only.` : 'Submit overtime, approve it with a signature, and see where the hours go.'}
        actions={(
          <>
            <ZoomLink zoomId="overtime:new-bulk" className="inline-block"><Button variant="secondary" icon="employees" disabled={!list.loaded} onClick={() => setBulkOpen(true)}>Overtime for several people</Button></ZoomLink>
            <ZoomLink zoomId="overtime:new" className="inline-block"><Button variant="primary" icon="plus" disabled={!list.loaded} onClick={() => setFormFor({ record: null })}>New request</Button></ZoomLink>
          </>
        )}
      />

      {deepNotice && (
        <Notice tone="warning" title={deepNotice} action={<Button size="sm" variant="ghost" aria-label="Dismiss notification message" onClick={() => setDeepNotice(null)}>Dismiss</Button>} />
      )}

      {/* The one compact status dropdown instead of five tiles (the PPE pattern): the counts keep the
          tiles' old filter shortcuts as menu rows. There is deliberately no second Status filter in the
          Toolbar — this menu is the only status control (R1: one control per filter). */}
      <div className="flex flex-wrap items-center gap-3">
        <Menu>
          <MenuTrigger asChild>
            <Button variant="secondary" icon="analytics" iconAfter="chevron-down" className="max-sm:w-full" pending={tile.loading} disabled={tile.unavailable && !tile.loading} aria-label={stats.pending > 0 ? `Overtime status, ${stats.pending} pending` : 'Overtime status'}>
              {stats.pending > 0 ? `Overtime status · ${stats.pending} pending` : 'Overtime status'}
            </Button>
          </MenuTrigger>
          <MenuContent align="start" className="min-w-72">
            {statusRows.map(row => {
              const active = filters.status === row.value;
              return (
                <MenuItem key={row.value} icon={active ? 'check' : undefined} aria-current={active ? 'true' : undefined} onSelect={() => { setTab('records'); set({ status: row.value }); }}>
                  <span className="flex w-full items-center justify-between gap-6">
                    <span className={active ? 'font-medium' : undefined}>{row.label}</span>
                    <span className={`tabular ${row.tone ? 'font-medium text-danger' : 'text-ink-muted'}`}>{row.detail}</span>
                  </span>
                </MenuItem>
              );
            })}
          </MenuContent>
        </Menu>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Overtime sections">
          <TabsTrigger value="records" icon="documents">Records</TabsTrigger>
          <TabsTrigger value="insights" icon="analytics">Insights</TabsTrigger>
          <TabsTrigger value="weekly" icon="week">Weekly summary</TabsTrigger>
          <TabsTrigger value="budget" icon="table-view">Overtime Budget</TabsTrigger>
          <TabsTrigger value="summaries" icon="sheet-view">Summaries</TabsTrigger>
        </TabsList>

        <TabsContent value="records" className="mt-4 flex flex-col gap-4">
          <Toolbar
            filtered={filtered}
            onClear={clear}
            activeCount={moreActive}
            trailing={(<>
              {engineering.length > 0 && <DownloadButton data={engineering as unknown as Record<string, unknown>[]} columns={EXPORT_COLUMNS} filename={exportFilename('overtime_records')} title="Engineering Cost Centre Overtime Records" subtitle="Overtime charged to other departments is excluded." formats={['excel']} label="All overtime (Excel)" />}
              <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
            </>)}
            moreFilters={(
              <>
              <FilterField label="From date"><Input type="date" aria-label="From date" value={filters.from} onChange={e => set({ from: e.target.value })} /></FilterField>
              <FilterField label="To date"><Input type="date" aria-label="To date" value={filters.to} onChange={e => set({ to: e.target.value })} /></FilterField>
              <FilterField label="Type"><Select aria-label="Type" value={filters.type} onValueChange={v => set({ type: v })} options={TYPE_OPTIONS} /></FilterField>
              <FilterField label="Order"><Select aria-label="Order" value={order} onValueChange={v => { setOrder(v as 'asc' | 'desc'); setSort(null); }} options={ORDER} /></FilterField>
              </>
            )}
          >
            <SearchField value={filters.search} onValueChange={search => set({ search })} placeholder="Search requests" wrapperClassName="min-w-48 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
            {months.length > 0 && (
              <Select aria-label="Filter by month" className="w-44" value={activeMonth ?? ''} onValueChange={chooseMonth} options={monthChoices} />
            )}
            <div className="min-w-52 max-w-md flex-1 basis-64"><EmployeePicks single includeWithoutMineNumber label="Employee" value={people} onChange={p => { setPeople(p.slice(0, 1)); setPage(1); }} hint="Show only this person's overtime." /></div>
          </Toolbar>
          {personStats && (
            <>
              <PersonStatsStrip
                name={personStats.person.name}
                range={activeMonth ? months.find(m => m.key === activeMonth)?.label ?? '' : [filters.from, filters.to].filter(Boolean).join(' to ') || 'All dates'}
                summary={personStats.summary}
              />
              <MonthlyOvertimeDownload
                key={`${personStats.person.employee_id}|${personStats.person.name}|${personStats.employmentType}`}
                person={{ employeeId: personStats.person.employee_id, name: personStats.person.name, employmentType: personStats.employmentType }}
                records={records}
                loadedFrom={filters.from || null}
                loadedTo={filters.to || null}
              />
            </>
          )}

          {selecting ? (
            <div className="flex flex-wrap items-center gap-2 rounded-control border border-line bg-action-soft/50 px-4 py-2.5" role="region" aria-label="Bulk actions">
              <span className="font-sans text-label font-semibold text-ink">{selected.size} selected, {pending.length} pending</span>
              <Button size="sm" icon="success" disabled={pending.length === 0} onClick={() => openGate('approve', pending)}>Approve</Button>
              <Button size="sm" icon="close" disabled={pending.length === 0} onClick={() => openGate('reject', pending)}>Reject</Button>
              <Button size="sm" icon="edit" onClick={() => setBulkEditOpen(true)}>Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
              <Button size="sm" variant="ghost" className="ml-auto" aria-pressed={selecting} onClick={toggleSelecting}>Done</Button>
            </div>
          ) : view === 'table' && (
            <div className="flex justify-end"><Button size="sm" variant="secondary" aria-pressed={false} onClick={toggleSelecting}>Select</Button></div>
          )}

          <RegisterNotice count={unmatched.length} noun="overtime request" only={unmatchedOnly} onToggle={() => { setUnmatchedOnly(v => !v); setPage(1); }} onDeleteAll={deletableUnmatched.length > 0 ? { count: deletableUnmatched.length, pending: deleting, run: removeUnmatched } : undefined} />

          <DataRegion
            status={status} subject="overtime requests" error={list.error} onRetry={() => list.refetch()}
            empty={filtered
              ? <EmptyState icon="search" title="No overtime requests match" description="Try different filters." action={<Button onClick={clear}>Clear filters</Button>} />
              : scope ? <EmptyState icon="clock" title={`No ${scope} overtime requests yet`} description="Submit the first request." action={<ZoomLink zoomId="overtime:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => setFormFor({ record: null })}>New request</Button></ZoomLink>} /> : <EmptyState icon="clock" title="No overtime requests yet" description="Submit the first request." action={<ZoomLink zoomId="overtime:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => setFormFor({ record: null })}>New request</Button></ZoomLink>} />}
          >
            <p className="font-sans text-caption text-ink-muted">{matches.length} {matches.length === 1 ? 'request' : 'requests'}{matches.length !== records.length ? ` of ${records.length}` : ''}<UpdatedCaption at={list.updatedAt} /></p>
            {view === 'cards' ? (
              <MotionList as="ul" calmKey={listCalm} className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Overtime requests">
                {visible.map(r => {
                  const s = statusMeta(r.status); const h = recordHours(r);
                  return (
                    <MotionListItem as="li" key={String(r.id)} className="relative h-full">
                      <ZoomLink zoomId={`overtime:rec:${r.id}`} className="h-full">
                      <RecordCard
                        leading={<PersonAvatar />}
                        eyebrow={fmtDate(r.date)} title={r.employee_name} subtitle={[r.employee_id, r.position].filter(Boolean).join(', ')} openLabel={`Open the request from ${r.employee_name}, ${fmtDate(r.date)}`} onOpen={() => setViewingId(String(r.id))}
                        statusPlacement="footer"
                        status={<><StatusBadge tone={s.tone}>{s.label}</StatusBadge><Badges r={r} /><RegisterFlag match={register.matchOf(r)} /></>}
                        facts={[{ label: 'Time', value: <span className="tabular">{timeSpan(r)}{h > 0 && <span className="font-semibold">, {h.toFixed(1)}h</span>}</span> }, ...(r.reason ? [{ label: 'Reason', value: <span className="line-clamp-2">{r.reason}</span> }] : [])]}
                        action={actionsOf(r)}
                      />
                      </ZoomLink>
                    </MotionListItem>
                  );
                })}
              </MotionList>
            ) : (
              <DataTable caption="Overtime requests" rows={visible} columns={COLUMNS} getRowId={r => String(r.id)} stillKey={listCalm} sort={sort} onSortChange={setSort} selected={selecting ? selected : undefined} onSelectedChange={selecting ? setSelected : undefined} onRowActivate={r => setViewingId(String(r.id))} rowActions={actionsOf} />
            )}
            {rows.length > 25 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Pagination page={page} pageSize={pageSize} total={rows.length} onPageChange={setPage} className="flex-1" />
                <Select aria-label="Requests per page" className="w-36" value={String(pageSize)} onValueChange={v => { setPageSize(Number(v)); setPage(1); }} options={SIZES} />
              </div>
            )}
          </DataRegion>
        </TabsContent>

        <TabsContent value="insights" className="mt-4">
          {list.loaded
            ? <InsightsView records={matches} employees={employees} picked={employeeIds} onToggle={togglePerson} />
            : (list.error ? <p className="font-sans text-body-sm text-ink-muted">The requests could not be loaded; see the Records tab.</p> : <LoadingPulse compact label="Loading requests" />)}
        </TabsContent>

        <TabsContent value="weekly" className="mt-4">
          {list.loaded
            ? <WeeklySummary records={records} employees={employees} />
            : (list.error ? <p className="font-sans text-body-sm text-ink-muted">The requests could not be loaded; see the Records tab.</p> : <LoadingPulse compact label="Loading requests" />)}
        </TabsContent>
        <TabsContent value="budget" className="mt-4">
          {list.loaded
            ? <BudgetView records={records} register={employees} otLoaded={list.loaded} />
            : (list.error ? <p className="font-sans text-body-sm text-ink-muted">The requests could not be loaded; see the Records tab.</p> : <LoadingPulse compact label="Loading requests" />)}
        </TabsContent>

        <TabsContent value="summaries" className="mt-4">
          {list.loaded
            ? <SummariesView records={records} register={employees} otLoaded={list.loaded} />
            : (list.error ? <p className="font-sans text-body-sm text-ink-muted">The requests could not be loaded; see the Records tab.</p> : <LoadingPulse compact label="Loading requests" />)}
        </TabsContent>
      </Tabs>

      <OvertimeDetail record={viewing} takenLeave={takenLeave} onClose={() => setViewingId(null)} onEdit={r => { setViewingId(null); setFormFor({ record: r }); }} onDelete={remove} onApprove={r => openGate('approve', [r])} onReject={r => openGate('reject', [r])} onTakeAsLeave={r => setTakeFor(r)} onCancelRequest={cancelRequest} />
      <TakeLieuLeaveDialog record={takeFor} open={!!takeFor} onOpenChange={o => { if (!o) setTakeFor(null); }} onTaken={taken} />
      <OvertimeForm open={!!formFor} record={formFor?.record ?? null} records={records} onOpenChange={o => { if (!o) setFormFor(null); }} onSave={save} />
      <BulkOvertimeForm open={bulkOpen} initial={people} records={records} onOpenChange={setBulkOpen} onCreated={(saved, unconfirmed) => {
        list.commitItems(prev => saved.reduce((all, row) => mergeConfirmedOT(all, row), prev));
        if (unconfirmed) void list.refetch();
      }} />
      <OTBulkEditDialog open={bulkEditOpen} records={selectedRecords} onOpenChange={setBulkEditOpen} onApplied={appliedBulkEdit} />
      {gate && (
        <ApprovalGate
          title={gate.ids.length === 1 ? (gate.kind === 'approve' ? 'Approve overtime request' : 'Reject overtime request') : `${gate.kind === 'approve' ? 'Approve' : 'Reject'} ${gate.ids.length} overtime requests`}
          description={gate.ids.length === 1 && gateRecords[0] ? `${gateRecords[0].employee_name}, ${fmtDate(gateRecords[0].date)}` : `${gate.ids.length} pending requests selected`}
          actionLabel={gate.ids.length === 1 ? (gate.kind === 'approve' ? 'Sign and approve' : 'Sign and reject') : (gate.kind === 'approve' ? 'Sign and approve all' : 'Sign and reject all')}
          requiredRole="manager" variant={gate.kind} preferSavedSignature={gate.kind === 'approve'} onConfirm={decide} onCancel={() => setGate(null)}
        />
      )}
    </div>
  );
}

export default function OvertimePage() {
  return <AppShell migrated><Suspense fallback={null}><OvertimeContent /></Suspense></AppShell>;
}
