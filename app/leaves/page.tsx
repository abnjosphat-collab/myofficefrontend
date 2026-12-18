// app/leaves/page.tsx — leave requests: apply, review, approve or reject (singly or in bulk), and summaries.
'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Button, DataRegion, DataTable, Distribution, EmptyState, IconButton, Input, MetricGrid, MetricTile, MotionList, MotionListItem, Notice, PageHeader, Panel, RecordCard, SearchField, Select, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger, Toolbar, UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE, deriveDataStatus, isTransientStatus, useConfirm, useViewPreference, type Column, FilterField, LoadingPulse, RowActions, ZoomLink } from '@/components/ui-system';
import { ApprovalGate } from '@/components/shared/ApprovalGate';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { fmtDate, fmtDateTime } from '@/components/shared/utils';
import { todayLocal } from '@/lib/dates';
import { LeaveDetails } from './LeaveDetails';
import { LeaveForm } from './LeaveForm';
import { NO_FILTERS, filterLeaves, statsFromLeaves, summariseByEmployee, summariseByType, type LeaveFilters } from './leaveLogic';
import { daysText, statusMeta } from './leaveMeta';
import { LEAVE_TYPES, typeOf } from './leaveTypes';
import type { Leave } from './types';
import { bulkSetLeaveStatus, createLeave, deleteLeave, fetchLeaveById, setLeaveStatus, updateLeave, useLeaves } from './useLeavesData';
import { formatDate } from '@/lib/format';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { summariseNames, useBulkDelete } from '@/lib/useBulkDelete';
import { RegisterFlag, RegisterNotice, useRegisterCheck } from '@/components/shared/RegisterCheck';
import { useAuth } from '@/lib/auth-context';
import { deepSignDecision } from '@/lib/deepSign';
import { useRecordDeepLink } from '@/lib/useRecordDeepLink';
import { readStatusParam } from '@/lib/useDeepLink';

const SORTS = [
  { value: 'date-desc', label: 'Newest first' }, { value: 'date-asc', label: 'Oldest first' }, { value: 'days-desc', label: 'Most days' },
  { value: 'days-asc', label: 'Fewest days' }, { value: 'name-asc', label: 'Name A to Z' }, { value: 'name-desc', label: 'Name Z to A' },
];
const EXPORT: DLColumn[] = [
  { key: 'employee_name', label: 'Employee', width: 18 }, { key: 'employee_id', label: 'Employee ID', width: 14 }, { key: 'department', label: 'Department', width: 18, format: v => (v as string) ?? '' },
  { key: 'position', label: 'Position', width: 18, format: v => (v as string) ?? '' }, { key: 'leave_type', label: 'Leave type', width: 18, format: v => typeOf(v as string).name },
  { key: 'start_date', label: 'Start date', width: 14 }, { key: 'end_date', label: 'End date', width: 14 }, { key: 'total_days', label: 'Days', width: 8, format: v => daysText(v as number) },
  { key: 'status', label: 'Status', width: 12, format: v => statusMeta(v as string).label }, { key: 'reason', label: 'Reason', width: 30 }, { key: 'contact_number', label: 'Contact', width: 16 },
  { key: 'handover_to', label: 'Handover to', width: 18 }, { key: 'applied_date', label: 'Applied', width: 14, format: v => (v ? formatDate(new Date(v as string)) : '') },
];

const StatusTag = ({ status }: { status: string }) => { const m = statusMeta(status); return <StatusBadge tone={m.tone} icon={m.icon}>{m.label}</StatusBadge>; };
const TypeTag = ({ type }: { type: string }) => { const t = typeOf(type); return <StatusBadge tone={t.tone} icon={t.icon}>{t.shortName}</StatusBadge>; };

function LeavesContent() {
  const confirm = useConfirm();
  const confirmDelete = useConfirmDelete();
  const { confirmBulkDelete, deleting } = useBulkDelete();
  const list = useLeaves();
  const leaves = list.items;
  const [view, setView] = useViewPreference('leaves', VIEW_CARDS_TABLE);
  const [tab, setTab] = useState('requests');
  const [f, setF] = useState<LeaveFilters>(NO_FILTERS);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Leave | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Tick boxes appear only in select mode (owner, 18 Dec 2026); Done exits and clears.
  const [selecting, setSelecting] = useState(false);
  const toggleSelecting = () => { if (selecting) setSelected(new Set()); setSelecting(v => !v); };
  const [bulk, setBulk] = useState<'approved' | 'rejected' | null>(null);
  const register = useRegisterCheck();
  const [unmatchedOnly, setUnmatchedOnly] = useState(false);
  const set = (patch: Partial<LeaveFilters>) => setF(p => ({ ...p, ...patch }));
  // ?status=pending arrives from the bell's "View all" — apply once on mount (an
  // effect, not an initializer, so server and client render the same first HTML).
  useEffect(() => {
    const s = readStatusParam(['all', 'pending', 'approved', 'rejected']);
    // Mount-once external read (the URL), not a cascading render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (s) setF(prev => ({ ...prev, status: s }));
  }, []);
  // Bell deep link (?open=<id>&sign=approve): land on the record, gate up for a manager.
  const { isAtLeast, loading: authLoading, scope } = useAuth();
  const [deepNotice, setDeepNotice] = useState<string | null>(null);
  const [deepSign, setDeepSign] = useState<'approved' | null>(null);
  useRecordDeepLink({
    records: leaves,
    // Auth must be settled too: the sign guard reads the role, and deciding
    // while the profile is still loading would refuse a real manager.
    ready: (list.loaded || !!list.error) && !authLoading,
    listFailed: !list.loaded && !!list.error,
    getId: l => l.id,
    fetchById: fetchLeaveById,
    merge: row => list.setItems(prev => (prev.some(l => l.id === row.id) ? prev : [...prev, row])),
    flags: ['sign'],
    onOpen: (record, flags) => {
      setViewingId(record.id);
      const decision = deepSignDecision('leave request', record, flags.sign, isAtLeast('manager'));
      if (decision.notice) setDeepNotice(decision.notice);
      // Deferred past this commit: the gate must mount strictly after the
      // detail dialog, or Radix hides the wrong one (same-commit mounting
      // inverts the pair). The tick is imperceptible under the animation.
      if (decision.gate) setTimeout(() => setDeepSign('approved'), 0);
    },
    onMissing: (id, reason) => setDeepNotice(reason === 'gone'
      ? `That leave request (#${id}) no longer exists — it may have been deleted.`
      : `That leave request (#${id}) could not be loaded — try again from the bell.`),
  });

  const viewing = useMemo(() => leaves.find(l => l.id === viewingId) ?? null, [leaves, viewingId]);
  const unmatched = useMemo(() => leaves.filter(l => register.matchOf(l) !== 'linked'), [leaves, register]);
  const deletableUnmatched = useMemo(() => unmatched.filter(l => l.status !== 'approved'), [unmatched]);
  const filtered = useMemo(() => filterLeaves(unmatchedOnly ? unmatched : leaves, f), [leaves, unmatched, unmatchedOnly, f]);
  const listCalm = JSON.stringify([f, unmatchedOnly]);
  const stats = useMemo(() => statsFromLeaves(leaves, todayLocal()), [leaves]);
  const byType = useMemo(() => summariseByType(leaves, Object.keys(LEAVE_TYPES)), [leaves]);
  const byEmployee = useMemo(() => summariseByEmployee(leaves), [leaves]);
  // Only pending requests can be approved or rejected; a stale selection is cut down again at submit time.
  const selectedPending = useMemo(() => leaves.filter(l => l.status === 'pending' && selected.has(l.id)), [leaves, selected]);

  const status = deriveDataStatus({ loaded: list.loaded, loading: list.loading, error: list.error, errorStatus: list.errorStatus, count: filtered.length, transient: isTransientStatus(list.errorStatus) });
  const pending = list.loading && !list.loaded;
  const unavailable = !list.loaded && !list.loading;
  const tile = { loading: pending, unavailable };
  const hasFilters = unmatchedOnly || JSON.stringify({ ...f, sort: '' }) !== JSON.stringify({ ...NO_FILTERS, sort: '' });
  const clear = () => { setF(NO_FILTERS); setUnmatchedOnly(false); };

  const openForm = (l: Leave | null) => { setViewingId(null); setEditing(l); setFormOpen(true); };
  const save = async (id: string | null, data: Partial<Leave>) => {
    try { if (id === null) await createLeave(data); else await updateLeave(id, data); }
    catch (e) { throw new Error(`The request was not saved: ${(e as Error).message}`); }
    await list.refetch();
  };
  const changeStatus = async (l: Leave, next: Leave['status']) => {
    if (next === 'pending' && !await confirm({ title: 'Set this request back to pending?', message: `${l.employee_name}'s decision will be undone and it will need approving again.`, confirmLabel: 'Set to pending' })) return;
    try { await setLeaveStatus(l.id, next); toast.success(`Status changed to ${statusMeta(next).label.toLowerCase()}.`); setViewingId(null); await list.refetch(); }
    catch (e) { toast.error(`The status was not changed: ${(e as Error).message}`); throw e; }
  };
  const remove = async (l: Leave) => {
    if (l.status === 'approved') { toast.error('An approved leave cannot be deleted: it may already have been counted. Reject it instead (Update status, then Reject); that keeps the history.'); return; }
    await confirmDelete({ title: 'Delete this leave request?', message: `${l.employee_name}, ${fmtDate(l.start_date)} to ${fmtDate(l.end_date)}. This cannot be undone.`, what: 'The request', run: async () => { await deleteLeave(l.id); setViewingId(null); }, done: 'Leave request deleted.', after: () => list.refetch() });
  };
  const removeUnmatched = () => {
    if (!deletableUnmatched.length) return;
    const n = deletableUnmatched.length;
    const kept = unmatched.length - n;
    void confirmBulkDelete({
      title: `Delete ${n} unmatched leave ${n === 1 ? 'request' : 'requests'}?`,
      message: `${summariseNames(deletableUnmatched.map(l => l.employee_name))}.${kept > 0 ? ` ${kept} approved ${kept === 1 ? 'request is' : 'requests are'} kept — reject ${kept === 1 ? 'it' : 'them'} instead.` : ''} This cannot be undone.`,
      ids: deletableUnmatched.map(l => l.id), run: id => deleteLeave(String(id)), singular: 'leave request', plural: 'leave requests', after: () => list.refetch(),
    });
  };
  const runBulk = async () => {
    if (!bulk) return;
    try {
      const r = await bulkSetLeaveStatus(selectedPending.map(l => l.id), bulk);
      if (r.failed > 0) toast.warning(`${r.failed} could not be updated (already processed or missing).`);
      if (r.succeeded > 0) toast.success(`${bulk === 'approved' ? 'Approved' : 'Rejected'} ${r.succeeded} ${r.succeeded === 1 ? 'request' : 'requests'}.`);
      setSelected(new Set()); setBulk(null); await list.refetch();
    } catch (e) { toast.error(`The bulk update failed: ${(e as Error).message}`); throw e; }
  };

  const COLUMNS: Column<Leave>[] = [
    { id: 'employee_name', header: 'Employee', sticky: true, cell: l => <div><p className="font-medium text-ink">{l.employee_name}</p><p className="text-caption text-ink-muted">{l.employee_id}</p><RegisterFlag match={register.matchOf(l)} /></div> },
    { id: 'type', header: 'Type', hideBelow: 'md', cell: l => <TypeTag type={l.leave_type} /> },
    { id: 'dates', header: 'Dates', cell: l => <span className="whitespace-nowrap tabular">{fmtDate(l.start_date)} to {fmtDate(l.end_date)}</span> },
    { id: 'days', header: 'Days', numeric: true, hideBelow: 'md', cell: l => <span className="tabular">{daysText(l.total_days)}</span> },
    { id: 'status', header: 'Status', cell: l => <StatusTag status={l.status} /> },
    { id: 'applied', header: 'Applied', hideBelow: 'lg', cell: l => <span className="whitespace-nowrap tabular text-ink-muted">{fmtDateTime(l.applied_date)}</span> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Time and attendance' }, { label: 'Leaves' }]}
        title="Leaves"
        description={scope ? `Apply for leave, review requests and record decisions — showing ${scope} only.` : 'Apply for leave, review requests and record decisions.'}
        actions={(
          <>
            <ZoomLink zoomId="leaves:new" className="inline-block"><Button variant="primary" icon="plus" disabled={unavailable} onClick={() => openForm(null)}>New leave request</Button></ZoomLink>
          </>
        )}
      />

      {deepNotice && (
        <Notice tone="warning" title={deepNotice} action={<Button size="sm" variant="ghost" aria-label="Dismiss notification message" onClick={() => setDeepNotice(null)}>Dismiss</Button>} />
      )}

      <MetricGrid compact>
        <MetricTile compact label="Requests" value={stats.total} selected={f.status === 'all'} onClick={() => set({ status: 'all' })} {...tile} />
        <MetricTile compact label="Pending" tone={stats.pending ? 'warning' : 'default'} value={stats.pending} selected={f.status === 'pending'} onClick={() => set({ status: f.status === 'pending' ? 'all' : 'pending' })} {...tile} />
        <MetricTile compact label="Approved" tone="success" value={stats.approved} detail={`${stats.approvalRate}% of decided`} selected={f.status === 'approved'} onClick={() => set({ status: f.status === 'approved' ? 'all' : 'approved' })} {...tile} />
        <MetricTile compact label="Rejected" tone="danger" value={stats.rejected} selected={f.status === 'rejected'} onClick={() => set({ status: f.status === 'rejected' ? 'all' : 'rejected' })} {...tile} />
        <MetricTile compact label="On leave now" value={stats.on_leave_now} {...tile} />
        <MetricTile compact label="Days requested" value={stats.total_days_requested} detail={`${stats.average_days} on average`} {...tile} />
      </MetricGrid>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Leave sections">
          <TabsTrigger value="requests" icon="calendar">Requests</TabsTrigger>
          <TabsTrigger value="summary" icon="analytics">Summary</TabsTrigger>
        </TabsList>

        <TabsContent value="requests" className="mt-4 flex flex-col gap-4">
          <Toolbar
            filtered={hasFilters}
            onClear={clear}
            activeCount={[f.from, f.to].filter(Boolean).length}
            trailing={(<>
              <Select className="w-36" aria-label="Sort order" value={f.sort} onValueChange={v => set({ sort: v })} options={SORTS} />
              {filtered.length > 0 && <DownloadButton data={filtered as unknown as Record<string, unknown>[]} columns={EXPORT} filename={['Leaves', f.search || null, f.status !== 'all' ? f.status : null, f.type !== 'all' ? f.type : null].filter(Boolean).join('_')} title="Leave Records" subtitle={[f.search && `Employee: ${f.search}`, f.status !== 'all' && `Status: ${f.status}`].filter(Boolean).join(' | ') || 'All records'} formats={['excel']} />}
              <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
            </>)}
            moreFilters={(
              <>
              <FilterField label="Leave on or after"><Input type="date" aria-label="Leave on or after" value={f.from} onChange={e => set({ from: e.target.value })} /></FilterField>
              <FilterField label="Leave on or before"><Input type="date" aria-label="Leave on or before" value={f.to} onChange={e => set({ to: e.target.value })} /></FilterField>
              </>
            )}
          >
            <SearchField value={f.search} onValueChange={v => set({ search: v })} placeholder="Search employee, ID, position or department" wrapperClassName="min-w-56 max-w-sm flex-1 max-md:max-w-none max-md:basis-full" />
            <Select className="w-44" aria-label="Filter by leave type" value={f.type} onValueChange={v => set({ type: v })} options={[{ value: 'all', label: 'All leave types' }, ...Object.entries(LEAVE_TYPES).map(([k, t]) => ({ value: k, label: t.name }))]} />
          </Toolbar>

          {view === 'table' && (selecting ? (
            <div className="flex flex-wrap items-center gap-2 rounded-control border border-line bg-action-soft/50 px-4 py-2.5" role="region" aria-label="Bulk actions">
              <span className="font-sans text-label font-semibold text-ink">{selected.size} selected, {selectedPending.length} pending</span>
              <Button size="sm" icon="success" disabled={selectedPending.length === 0} onClick={() => setBulk('approved')}>Approve</Button>
              <Button size="sm" icon="close" disabled={selectedPending.length === 0} onClick={() => setBulk('rejected')}>Reject</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
              <Button size="sm" variant="ghost" className="ml-auto" aria-pressed={selecting} onClick={toggleSelecting}>Done</Button>
            </div>
          ) : (
            <div className="flex justify-end"><Button size="sm" variant="secondary" aria-pressed={false} onClick={toggleSelecting}>Select</Button></div>
          ))}

          <RegisterNotice count={unmatched.length} noun="leave request" only={unmatchedOnly} onToggle={() => setUnmatchedOnly(v => !v)} onDeleteAll={deletableUnmatched.length > 0 ? { count: deletableUnmatched.length, pending: deleting, run: removeUnmatched } : undefined} />

          <DataRegion
            status={status} subject="leave requests" error={list.error} onRetry={() => list.refetch()}
            empty={hasFilters
              ? <EmptyState icon="search" title="No leave requests match" description="Try different filters." action={<Button onClick={clear}>Clear filters</Button>} />
              : scope ? <EmptyState icon="calendar" title={`No ${scope} leave requests yet`} description="Create the first request." action={<ZoomLink zoomId="leaves:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openForm(null)}>New leave request</Button></ZoomLink>} /> : <EmptyState icon="calendar" title="No leave requests yet" description="Create the first request." action={<ZoomLink zoomId="leaves:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openForm(null)}>New leave request</Button></ZoomLink>} />}
          >
            <p className="font-sans text-caption text-ink-muted">{filtered.length} of {leaves.length} requests<UpdatedCaption at={list.updatedAt} /></p>
            {view === 'cards' ? (
              <MotionList calmKey={listCalm} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filtered.map(l => (
                  <MotionListItem key={l.id}>
                  <ZoomLink zoomId={`leaves:rec:${l.id}`}>
                  <RecordCard
                    eyebrow={`${fmtDate(l.start_date)} to ${fmtDate(l.end_date)}`}
                    title={l.employee_name}
                    subtitle={[l.position, l.employee_id].filter(Boolean).join(' · ')}
                    statusPlacement="footer"
                    status={<><StatusTag status={l.status} /><RegisterFlag match={register.matchOf(l)} /></>}
                    facts={[
                      { label: 'Type', value: <TypeTag type={l.leave_type} /> },
                      { label: 'Duration', value: <span className="font-semibold tabular">{daysText(l.total_days)}</span> },
                      { label: 'Applied', value: fmtDateTime(l.applied_date) },
                      ...(l.reason ? [{ label: 'Reason', value: <span className="line-clamp-2">{l.reason}</span> }] : []),
                    ]}
                    action={<IconButton icon="delete" variant="danger" size="sm" label={`Delete the leave request for ${l.employee_name}`} onClick={() => remove(l)} />}
                    onOpen={() => setViewingId(l.id)}
                    openLabel={`View the leave request for ${l.employee_name}, ${fmtDate(l.start_date)}`}
                  />
                  </ZoomLink>
                  </MotionListItem>
                ))}
              </MotionList>
            ) : (
              <DataTable
                caption="Leave requests" rows={filtered} columns={COLUMNS} getRowId={l => l.id} stillKey={listCalm}
                selected={selecting ? selected : undefined} onSelectedChange={selecting ? setSelected : undefined} onRowActivate={l => setViewingId(l.id)}
                rowActions={l => (
                  <RowActions subject={`the leave request for ${l.employee_name}`} onEdit={() => openForm(l)} onDelete={() => remove(l)} />
                )}
              />
            )}
          </DataRegion>
        </TabsContent>

        <TabsContent value="summary" className="mt-4">
          {!list.loaded ? (list.error ? <p className="font-sans text-body-sm text-ink-muted">The requests could not be loaded; see the Requests tab.</p> : <LoadingPulse compact label="Loading requests" />) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Panel title="By leave type" description="Select a type to see its requests.">
                <Distribution rows={byType.map(t => ({ name: typeOf(t.key).shortName, value: t.count }))} empty={scope ? `No ${scope} requests yet.` : 'No requests yet.'} />
                <div className="mt-3 flex flex-wrap gap-2">
                  {byType.map(t => <Button key={t.key} size="sm" onClick={() => { set({ type: t.key }); setTab('requests'); }}>{typeOf(t.key).shortName}: {t.totalDays} days</Button>)}
                </div>
              </Panel>
              <Panel title="By employee" description={`${byEmployee.length} ${byEmployee.length === 1 ? 'employee' : 'employees'}, most days first.`}>
                <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
                  {byEmployee.map(e => (
                    <li key={e.id}>
                      <button type="button" aria-label={`Show leave requests for ${e.name}`} onClick={() => { set({ search: e.name, status: 'all' }); setTab('requests'); }} className="focus-ring flex w-full items-center gap-3 rounded-control px-3 py-2 text-left hover:bg-surface-subtle">
                        <span className="min-w-0 flex-1 truncate font-sans text-label font-medium text-ink">{e.name}</span>
                        <span className="font-sans text-caption text-ink-muted tabular">{e.total_days} days</span>
                        <span className="flex gap-1">{e.pending > 0 && <StatusBadge tone="warning">{e.pending} pending</StatusBadge>}{e.approved > 0 && <StatusBadge tone="success">{e.approved} approved</StatusBadge>}{e.rejected > 0 && <StatusBadge tone="danger">{e.rejected} rejected</StatusBadge>}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <LeaveDetails leave={viewing} initialAction={deepSign} onClose={() => { setViewingId(null); setDeepSign(null); }} onEdit={openForm} onDelete={remove} onStatus={changeStatus} />
      <LeaveForm open={formOpen} leave={editing} leaves={leaves} onOpenChange={o => { setFormOpen(o); if (!o) setEditing(null); }} onSave={save} />
      {bulk && (
        <ApprovalGate
          title={`${bulk === 'approved' ? 'Approve' : 'Reject'} ${selectedPending.length} leave ${selectedPending.length === 1 ? 'request' : 'requests'}`}
          description={`${selectedPending.length} pending ${selectedPending.length === 1 ? 'request' : 'requests'} selected`}
          actionLabel={bulk === 'approved' ? 'Sign and approve all' : 'Sign and reject all'} requiredRole="manager"
          variant={bulk === 'approved' ? 'approve' : 'reject'} preferSavedSignature={bulk === 'approved'}
          onConfirm={runBulk} onCancel={() => setBulk(null)}
        />
      )}
    </div>
  );
}

export default function LeavesPage() {
  return <AppShell migrated><Suspense fallback={null}><LeavesContent /></Suspense></AppShell>;
}
