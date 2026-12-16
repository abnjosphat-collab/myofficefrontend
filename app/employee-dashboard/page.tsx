// app/employee-dashboard/page.tsx — Employee dashboard: everyone's status across MyOffice in one place. The board
// lists every person on the register with today's roster status and their leave, overtime, PPE and training
// standing in the selected month; opening a person shows the same, in full, with due items named. Counts come
// from the module registers (loaded once, grouped by mine number, then filtered to the chosen month locally —
// switching month costs no requests); a module that cannot be read says so in its own cell/panel/tile and is
// never shown as zero. PPE and training are always upcoming-from-today, whatever month is chosen. Nothing
// here is stored — every number is recomputed from the live records.
'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { Button, Combobox, DataTable, EmptyState, IconButton, LoadingPulse, MetricGrid, MetricTile, Notice, PageHeader, Pagination, RecordCard, SearchField, Segmented, StatusBadge, UpdatedCaption, EmailLink, PhoneLinks, pageSlice, type Column } from '@/components/ui-system';
import { cn } from '@/components/ui-system/foundations/cn';
import { fmtDate } from '@/components/shared/utils';
import { todayLocal } from '@/lib/dates';
import { normalizeDesignation } from '@/lib/employeeCatalog';
import { formatMineNumber } from '@/lib/registerMatch';
import { normalizeSection } from '@/lib/sections';
import { useAuth } from '@/lib/auth-context';
import { useDepartmentSwitch, type DepartmentView } from '@/lib/useDepartmentSwitch';
import { useApiList } from '@/lib/useApiList';
import { useRoster } from '../employees/useEmployeesData';
import { fullName } from '../employees/roster';
import { usePersonRecords, type CertRow, type OvertimeRow, type PersonSummary, type PpeRow } from '../employees/personRecords';
import type { Employee } from '../employees/types';
import type { Certification } from '../training/types';
import type { LeaveRecord, ShiftAssignment } from '../shifts/types';
import { duePpeItems, dueTrainingItems, leaveInMonth, leaveSpan, monthLabel, nextStandby, overtimeInMonth, shiftMonth, summariseForPeople, todayStatus, type BoardRows, type TodayStatus } from './calcDashboard';

const PAGE_SIZE = 50;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const couldNotRead = <span className="font-sans text-body-sm text-ink-muted">Could not be read</span>;
const reading = <span className="font-sans text-body-sm text-ink-muted">Reading…</span>;

type SourceState = 'ready' | 'loading' | 'failed';
const sourceState = (list: { loaded: boolean; loading: boolean; error: string | null }): SourceState =>
  list.loaded ? 'ready' : list.error ? 'failed' : 'loading';

/** One dashboard panel, in the app's standard surface style (the DutyStrip section pattern). */
function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-card border border-line-subtle bg-surface px-4 py-3 shadow-card', className)}>
      <h3 className="font-display text-title text-ink">{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

interface BoardRow {
  employee: Employee;
  summary: PersonSummary | null;
  today: TodayStatus | null;
}

function PersonView({ employee, todayStatusNow, nextStandbyInfo, peopleOptions, onPick, standbyState, leavesState, monthIso, monthIsCurrent }: {
  employee: Employee;
  todayStatusNow: TodayStatus | null;
  nextStandbyInfo: { date: string; label: string } | null;
  peopleOptions: { value: string; label: string }[];
  onPick: (id: string) => void;
  standbyState: SourceState;
  leavesState: SourceState;
  monthIso: string;
  monthIsCurrent: boolean;
}) {
  const records = usePersonRecords(employee.employee_id || null, todayLocal());
  const designation = normalizeDesignation(employee.designation);
  const section = employee.section ? normalizeSection(employee.section) : '';
  const mineNumber = formatMineNumber(employee.employee_id);
  const unread = (name: string) => records.status === 'ready' && records.failed.includes(name);
  const couldNot = <p className="font-sans text-body text-ink-muted">Could not be read just now.</p>;
  const monthName = monthLabel(monthIso);
  const monthSuffix = monthIsCurrent ? 'this month' : `in ${monthName}`;
  const dueItem = (item: { label: string; expiry: string | null; state: 'overdue' | 'soon' }) => (
    <li key={`${item.label}-${item.expiry ?? ''}`} className="flex flex-wrap items-center gap-2">
      <span className="font-sans text-body-sm font-medium text-ink">{item.label}</span>
      <StatusBadge tone={item.state === 'overdue' ? 'danger' : 'warning'}>{item.state === 'overdue' ? 'Overdue' : 'Due soon'}</StatusBadge>
      {item.expiry && <span className="font-sans text-caption text-ink-muted tabular">{item.state === 'overdue' ? 'expired' : 'due'} {fmtDate(item.expiry)}</span>}
    </li>
  );
  const ready = records.status === 'ready';
  const overtime = ready ? overtimeInMonth(records.rows.overtime, monthIso) : null;
  const leave = ready ? leaveInMonth(records.rows.leaves, monthIso) : null;
  return (
    <div className="flex flex-col gap-4">
      <RecordCard
        eyebrow={mineNumber}
        title={fullName(employee)}
        subtitle={[designation, section].filter(Boolean).join(' · ')}
        status={employee.archived ? <StatusBadge tone="neutral">Archived</StatusBadge> : <StatusBadge tone="success">Active</StatusBadge>}
        facts={[
          { label: 'Department', value: employee.department },
          { label: 'Phone', value: employee.phone ? <PhoneLinks value={employee.phone} /> : undefined },
          { label: 'Email', value: employee.email ? <EmailLink email={employee.email} /> : undefined },
          { label: 'Supervisor', value: employee.supervisor },
        ]}
        action={<Button asChild size="sm" variant="ghost" iconAfter="chevron-right"><Link href={`/employees?highlight=${encodeURIComponent(employee.employee_id || '')}`}>Open personnel profile</Link></Button>}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Combobox aria-label="Person" className="w-full max-w-sm flex-1 sm:min-w-64" value={employee.employee_id || ''} onValueChange={onPick} options={peopleOptions} placeholder="Search or choose a person" />
      </div>
      <MetricGrid compact>
        <MetricTile label="PPE overdue" compact value={ready ? records.summary.ppe.expired : undefined} tone={ready && records.summary.ppe.expired > 0 ? 'danger' : 'default'} detail={ready ? `${plural(records.summary.ppe.held, 'item')} held` : undefined} loading={!ready} unavailable={unread('PPE')} />
        <MetricTile label="Overtime" compact value={overtime ? overtime.hoursThisMonth : undefined} tone="default" detail={overtime ? `${monthSuffix}${overtime.pending > 0 ? ` · ${overtime.pending} waiting` : ''}` : undefined} loading={!ready} unavailable={unread('Overtime')} />
        <MetricTile label="Leave approved" compact value={leave ? leave.daysThisYear : undefined} tone="default" detail={leave ? `${monthSuffix}${leave.pending > 0 ? ` · ${leave.pending} waiting` : ''}` : undefined} loading={!ready} unavailable={unread('Leave')} />
        <MetricTile label="Training expired" compact value={ready ? records.summary.training.expired : undefined} tone={ready && records.summary.training.expired > 0 ? 'danger' : 'default'} detail={ready ? `${plural(records.summary.training.certificates, 'certificate')}` : undefined} loading={!ready} unavailable={unread('Training')} />
      </MetricGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Today" className="lg:col-span-2">
          {standbyState === 'loading' || leavesState === 'loading'
            ? <p className="font-sans text-body text-ink-muted">Reading…</p>
            : !todayStatusNow
              ? couldNot
              : (
                <>
                  <p className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={todayStatusNow.tone ?? 'neutral'}>{todayStatusNow.label}</StatusBadge>
                    {todayStatusNow.pending && <span className="font-sans text-caption text-ink-muted">leave not decided yet</span>}
                  </p>
                  {nextStandbyInfo && <p className="mt-1 font-sans text-body-sm text-ink-muted">Next standby: {fmtDate(nextStandbyInfo.date)}</p>}
                </>
              )}
        </Panel>
        {!ready ? (
          <Panel title="Records" className="lg:col-span-2"><LoadingPulse compact label="Reading this person's records" detail={['PPE, leave, overtime and training']} /></Panel>
        ) : (
          <>
            <Panel title="Leave">
              {unread('Leave') ? couldNot : leave && (
                <>
                  <p className="font-sans text-body-sm tabular">{plural(leave.daysThisYear, 'day')} approved {monthSuffix}{leave.pending > 0 ? ` · ${leave.pending} waiting` : ''}</p>
                  {(() => { const span = leaveSpan(records.rows.leaves, todayLocal()); return (
                    <>
                      {span.current && <p className="mt-1 font-sans text-body-sm text-ink-muted">On leave now: {fmtDate(span.current.from)} to {fmtDate(span.current.to)}</p>}
                      {span.next && <p className="mt-1 font-sans text-body-sm text-ink-muted">Next approved leave: {fmtDate(span.next.from)} to {fmtDate(span.next.to)}</p>}
                    </>
                  ); })()}
                </>
              )}
            </Panel>
            <Panel title="Overtime">
              {unread('Overtime') ? couldNot : overtime && <p className="font-sans text-body-sm tabular">{overtime.hoursThisMonth} h {monthSuffix}{overtime.pending > 0 ? ` · ${overtime.pending} waiting` : ''}</p>}
            </Panel>
            <Panel title="PPE">
              {unread('PPE') ? couldNot : (
                <>
                  <p className="font-sans text-body-sm tabular">{plural(records.summary.ppe.held, 'item')} held</p>
                  {(() => { const due = duePpeItems(records.rows.ppe, todayLocal()); return due.length > 0
                    ? <ul className="mt-2 flex flex-col gap-1.5">{due.map(dueItem)}</ul>
                    : <p className="mt-1 font-sans text-body-sm text-ink-muted">Nothing overdue or due within 30 days.</p>; })()}
                </>
              )}
            </Panel>
            <Panel title="Training">
              {unread('Training') ? couldNot : (
                <>
                  <p className="font-sans text-body-sm tabular">{plural(records.summary.training.certificates, 'certificate')}</p>
                  {(() => { const due = dueTrainingItems(records.rows.certs); return due.length > 0
                    ? <ul className="mt-2 flex flex-col gap-1.5">{due.map(dueItem)}</ul>
                    : <p className="mt-1 font-sans text-body-sm text-ink-muted">No expired or due-soon certificates.</p>; })()}
                </>
              )}
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}

function DashboardContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { scope } = useAuth();
  const dept = useDepartmentSwitch();
  const miningView = dept.param === 'Mining';
  const today = todayLocal();
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const monthIsCurrent = month === currentMonth;
  const minMonth = shiftMonth(currentMonth, -2);
  const maxMonth = shiftMonth(currentMonth, 12);

  const roster = useRoster(dept.param);
  const overtimeList = useApiList<OvertimeRow & { employee_id?: string }>('/api/overtime');
  const leavesList = useApiList<LeaveRecord & { total_days?: number | null }>('/api/leaves');
  const ppeList = useApiList<PpeRow & { employee_id?: string }>('/api/ppe');
  const trainingList = useApiList<Certification>('/api/training');
  const standbyList = useApiList<ShiftAssignment>('/api/standby');

  const moduleState = useMemo(() => ({
    overtime: sourceState(overtimeList),
    leaves: sourceState(leavesList),
    ppe: sourceState(ppeList),
    training: sourceState(trainingList),
    standby: sourceState(standbyList),
  }), [overtimeList, leavesList, ppeList, trainingList, standbyList]);

  const people = useMemo(() => {
    const all = roster.items;
    return scope ? all.filter(e => normalizeSection(e.section) === normalizeSection(scope)) : all;
  }, [roster.items, scope]);

  const summaries = useMemo(() => {
    const rows: BoardRows = {
      ppe: moduleState.ppe === 'ready' ? ppeList.items : [],
      leaves: moduleState.leaves === 'ready' ? leavesList.items : [],
      overtime: moduleState.overtime === 'ready' ? overtimeList.items : [],
      certs: moduleState.training === 'ready' ? trainingList.items as Array<CertRow & { employee_id?: string }> : [],
    };
    return summariseForPeople(people, rows, today, month);
  }, [people, moduleState.ppe, moduleState.leaves, moduleState.overtime, moduleState.training, ppeList.items, leavesList.items, overtimeList.items, trainingList.items, today, month]);

  const todayFor = (e: Employee): TodayStatus | null => {
    if (moduleState.standby !== 'ready' || moduleState.leaves !== 'ready') return null;
    return todayStatus(e.employee_id || '', fullName(e), standbyList.items, leavesList.items, today);
  };

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const urlPerson = params.get('person') || '';
  const [selectedId, setSelectedId] = useState(urlPerson);
  useEffect(() => { setSelectedId(urlPerson); }, [urlPerson]);
  const openPerson = (id: string) => { setSelectedId(id); router.replace(`/employee-dashboard?person=${encodeURIComponent(id)}`, { scroll: false }); };
  const closePerson = () => { setSelectedId(''); router.replace('/employee-dashboard', { scroll: false }); };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows: BoardRow[] = people.map(employee => ({
      employee,
      summary: employee.employee_id ? summaries.get(employee.employee_id) ?? null : null,
      today: todayFor(employee),
    }));
    if (!q) return rows;
    return rows.filter(r => [fullName(r.employee), r.employee.employee_id, normalizeDesignation(r.employee.designation), r.employee.section]
      .some(v => (v || '').toLowerCase().includes(q)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, summaries, search, moduleState.standby, moduleState.leaves, standbyList.items, leavesList.items, today]);

  const visible = pageSlice(filtered, page, PAGE_SIZE);
  const selected = selectedId ? people.find(e => e.employee_id === selectedId) ?? null : null;
  const selectedNextStandby = selected && moduleState.standby === 'ready' && moduleState.leaves === 'ready'
    ? nextStandby(selected.employee_id || '', fullName(selected), standbyList.items, leavesList.items, today)
    : null;

  const boardCounts = useMemo(() => {
    let onLeave = 0; let ppeOverdueItems = 0; let ppeOverduePeople = 0; let trainingExpired = 0;
    for (const e of people) {
      if (todayFor(e)?.kind === 'leave') onLeave += 1;
      const s = e.employee_id ? summaries.get(e.employee_id) : undefined;
      if (s) {
        if (s.ppe.expired > 0) { ppeOverdueItems += s.ppe.expired; ppeOverduePeople += 1; }
        trainingExpired += s.training.expired;
      }
    }
    return { onLeave, ppeOverdueItems, ppeOverduePeople, trainingExpired };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [people, summaries, moduleState.standby, moduleState.leaves, standbyList.items, leavesList.items, today]);

  const monthSuffix = monthIsCurrent ? 'this month' : `in ${monthLabel(month)}`;
  const cell = (state: SourceState, ready: ReactNode) => (state === 'failed' ? couldNotRead : state === 'loading' ? reading : ready);
  const noNumber = <span className="font-sans text-caption text-ink-muted">No mine number yet</span>;

  const todayCell = (row: BoardRow) => {
    if (moduleState.standby === 'loading' || moduleState.leaves === 'loading') return reading;
    if (!row.today) return couldNotRead;
    if (row.today.kind === 'none') return <span className="font-sans text-body-sm text-ink-muted">{row.today.label}</span>;
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <StatusBadge tone={row.today.tone ?? 'neutral'}>{row.today.label}</StatusBadge>
        {row.today.pending && <span className="font-sans text-caption text-ink-muted">waiting</span>}
      </span>
    );
  };
  const leaveCell = (row: BoardRow) => !row.summary ? noNumber : cell(moduleState.leaves, <span className="tabular">{plural(row.summary.leave.daysThisYear, 'day')} approved{monthIsCurrent ? '' : ` ${monthSuffix}`}{row.summary.leave.pending > 0 ? ` · ${row.summary.leave.pending} waiting` : ''}</span>);
  const overtimeCell = (row: BoardRow) => !row.summary ? noNumber : cell(moduleState.overtime, <span className="tabular">{row.summary.overtime.hoursThisMonth} h {monthSuffix}{row.summary.overtime.pending > 0 ? ` · ${row.summary.overtime.pending} waiting` : ''}</span>);
  const ppeCell = (row: BoardRow) => {
    if (!row.summary) return noNumber;
    return cell(moduleState.ppe, row.summary.ppe.expired > 0
      ? <StatusBadge tone="danger">{row.summary.ppe.expired} overdue</StatusBadge>
      : row.summary.ppe.dueSoon > 0
        ? <StatusBadge tone="warning">{row.summary.ppe.dueSoon} due soon</StatusBadge>
        : row.summary.ppe.held === 0
          ? <span className="font-sans text-body-sm text-ink-muted">No items held</span>
          : <span className="font-sans text-body-sm text-ink-muted">Up to date</span>);
  };
  const trainingCell = (row: BoardRow) => {
    if (!row.summary) return noNumber;
    return cell(moduleState.training, row.summary.training.expired > 0
      ? <StatusBadge tone="danger">{row.summary.training.expired} expired</StatusBadge>
      : row.summary.training.dueSoon > 0
        ? <StatusBadge tone="warning">{row.summary.training.dueSoon} due soon</StatusBadge>
        : row.summary.training.certificates > 0
          ? <span className="tabular">{plural(row.summary.training.certificates, 'certificate')}</span>
          : <span className="font-sans text-body-sm text-ink-muted">None recorded</span>);
  };

  const COLUMNS: Column<BoardRow>[] = [
    {
      id: 'person', header: 'Person', sticky: true,
      cell: r => (
        <div className="min-w-0">
          <p className="font-medium text-ink">{fullName(r.employee)}</p>
          <p className="font-sans text-caption text-ink-muted">{r.employee.employee_id ? [formatMineNumber(r.employee.employee_id), normalizeDesignation(r.employee.designation)].filter(Boolean).join(' · ') : 'No mine number yet'}</p>
        </div>
      ),
    },
    { id: 'today', header: 'Today', cell: todayCell },
    { id: 'leave', header: 'Leave', hideBelow: 'md', cell: leaveCell },
    { id: 'overtime', header: 'Overtime', hideBelow: 'lg', cell: overtimeCell },
    { id: 'ppe', header: 'PPE', cell: ppeCell },
    { id: 'training', header: 'Training', hideBelow: 'lg', cell: trainingCell },
  ];

  const peopleOptions = people
    .filter(e => e.employee_id)
    .map(e => ({ value: e.employee_id as string, label: `${fullName(e)} · ${formatMineNumber(e.employee_id)}` }));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Core Management' }, { label: 'Employee dashboard' }]}
        title="Employee dashboard"
        description={selected
          ? [formatMineNumber(selected.employee_id), normalizeDesignation(selected.designation), selected.section ? normalizeSection(selected.section) : ''].filter(Boolean).join(' · ')
          : miningView ? "Everyone's leave, overtime, PPE, training and today's duty — Mining register." : "Everyone's leave, overtime, PPE, training and today's duty, in one place."}
        actions={selected ? <Button variant="ghost" icon="chevron-left" onClick={closePerson}>All people</Button> : undefined}
      />

      <div className="flex flex-wrap items-center gap-2" role="region" aria-label="Month for overtime and leave">
        <IconButton label="Previous month" icon="chevron-left" disabled={month <= minMonth} onClick={() => setMonth(shiftMonth(month, -1))} />
        <p className="font-sans text-body-sm font-medium tabular" role="status">
          {monthLabel(month)}
          {monthIsCurrent && <span className="font-normal text-ink-muted"> · this month</span>}
        </p>
        <IconButton label="Next month" icon="chevron-right" disabled={month >= maxMonth} onClick={() => setMonth(shiftMonth(month, 1))} />
        {!monthIsCurrent && <Button size="sm" variant="ghost" onClick={() => setMonth(currentMonth)}>This month</Button>}
        <p className="font-sans text-caption text-ink-muted">Overtime and leave follow this month; PPE, training and duty stay upcoming from today.</p>
      </div>

      {!selected && (dept.canSwitch || dept.pinnedDepartment) && (
        <div className="flex flex-wrap items-center gap-3" role="region" aria-label="Register">
          {dept.canSwitch ? (
            <Segmented<DepartmentView> label="Register" value={dept.active} onValueChange={dept.setActive} options={[{ value: 'Engineering', label: 'Engineering' }, { value: 'Mining', label: 'Mining' }]} />
          ) : (
            <StatusBadge tone="info">Mining register</StatusBadge>
          )}
          {miningView && <p className="font-sans text-caption text-ink-muted">Showing the Mining register.</p>}
        </div>
      )}

      {selected ? (
        <PersonView employee={selected} todayStatusNow={todayFor(selected)} nextStandbyInfo={selectedNextStandby} peopleOptions={peopleOptions} onPick={openPerson} standbyState={moduleState.standby} leavesState={moduleState.leaves} monthIso={month} monthIsCurrent={monthIsCurrent} />
      ) : selectedId && roster.loaded ? (
        <div className="flex flex-col items-start gap-3">
          <Notice tone="warning" title="That person is not on this register view" action={<Button size="sm" variant="secondary" onClick={closePerson}>Back to all people</Button>}>They may belong to the other register, or the link may be old.</Notice>
        </div>
      ) : roster.error && !roster.loaded ? (
        <Notice tone="warning" title="The personnel register could not be loaded" action={<Button size="sm" icon="refresh" onClick={() => roster.refetch()}>Try again</Button>}>{roster.error}</Notice>
      ) : !roster.loaded ? (
        <LoadingPulse compact label="Loading the register" />
      ) : people.length === 0 ? (
        <EmptyState icon="employees" title={scope ? `No ${scope} people yet` : 'No people yet'} description="People on the register appear here with their status across MyOffice." />
      ) : (
        <>
          <MetricGrid compact>
            <MetricTile label="People" compact value={people.length} detail="on this register" />
            <MetricTile label="On leave today" compact value={boardCounts.onLeave} loading={moduleState.standby === 'loading' || moduleState.leaves === 'loading'} unavailable={moduleState.standby === 'failed' || moduleState.leaves === 'failed'} />
            <MetricTile label="PPE overdue" compact value={boardCounts.ppeOverdueItems} tone={boardCounts.ppeOverdueItems > 0 ? 'danger' : 'default'} detail={boardCounts.ppeOverduePeople > 0 ? `across ${plural(boardCounts.ppeOverduePeople, 'person', 'people')}` : undefined} loading={moduleState.ppe === 'loading'} unavailable={moduleState.ppe === 'failed'} />
            <MetricTile label="Training expired" compact value={boardCounts.trainingExpired} tone={boardCounts.trainingExpired > 0 ? 'danger' : 'default'} loading={moduleState.training === 'loading'} unavailable={moduleState.training === 'failed'} />
          </MetricGrid>
          <div className="flex flex-wrap items-center gap-3">
            <SearchField value={search} onValueChange={v => { setSearch(v); setPage(1); }} placeholder="Search name, mine number or designation" wrapperClassName="min-w-48 max-w-sm flex-1" />
            <p className="font-sans text-caption text-ink-muted" role="status">
              {filtered.length} {filtered.length === 1 ? 'person' : 'people'}{filtered.length !== people.length ? ` of ${people.length}` : ''}
              <UpdatedCaption at={roster.updatedAt} />
            </p>
          </div>
          <DataTable
            caption="Employee dashboard" rows={visible} columns={COLUMNS} getRowId={r => String(r.employee.id)}
            onRowActivate={r => { if (r.employee.employee_id) openPerson(r.employee.employee_id); }}
            rowActions={r => r.employee.employee_id ? <Button size="sm" variant="ghost" onClick={() => openPerson(r.employee.employee_id as string)}>Open</Button> : null}
            stillKey={JSON.stringify([search, page, moduleState, month])}
          />
          {filtered.length > PAGE_SIZE && <Pagination page={page} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />}
        </>
      )}
    </div>
  );
}

export default function EmployeeDashboardPage() {
  return <AppShell migrated><Suspense fallback={null}><DashboardContent /></Suspense></AppShell>;
}
