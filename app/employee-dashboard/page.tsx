// app/employee-dashboard/page.tsx — Employee dashboard: everyone's status across MyOffice in one place. The board
// lists every person on the register with today’s roster status and their leave, overtime, PPE and training
// standing; opening a person shows the same, in full, with due items named. Counts come from the module
// registers (loaded once, grouped by mine number); a module that cannot be read says so in its own cell/panel
// and is never shown as zero. Nothing here is stored — every number is recomputed from the live records.
'use client';

import Link from 'next/link';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { Button, Combobox, DataTable, EmptyState, Fact, FactList, FactSection, LoadingPulse, Notice, PageHeader, Pagination, SearchField, Segmented, StatusBadge, UpdatedCaption, EmailLink, PhoneLinks, pageSlice, type Column } from '@/components/ui-system';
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
import { duePpeItems, dueTrainingItems, leaveSpan, summariseForPeople, todayStatus, type BoardRows, type TodayStatus } from './calcDashboard';

const PAGE_SIZE = 50;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const couldNotRead = <span className="font-sans text-body-sm text-ink-muted">Could not be read</span>;
const reading = <span className="font-sans text-body-sm text-ink-muted">Reading…</span>;

type SourceState = 'ready' | 'loading' | 'failed';
const sourceState = (list: { loaded: boolean; loading: boolean; error: string | null }): SourceState =>
  list.loaded ? 'ready' : list.error ? 'failed' : 'loading';

interface BoardRow {
  employee: Employee;
  summary: PersonSummary | null;
  today: TodayStatus | null;
}

function PersonView({ employee, todayStatusNow, peopleOptions, onPick, standbyState, leavesState }: {
  employee: Employee;
  todayStatusNow: TodayStatus | null;
  peopleOptions: { value: string; label: string }[];
  onPick: (id: string) => void;
  standbyState: SourceState;
  leavesState: SourceState;
}) {
  const records = usePersonRecords(employee.employee_id || null, todayLocal());
  const designation = normalizeDesignation(employee.designation);
  const section = employee.section ? normalizeSection(employee.section) : '';
  const mineNumber = formatMineNumber(employee.employee_id);
  const unread = (name: string) => records.status === 'ready' && records.failed.includes(name);
  const couldNot = <p className="font-sans text-body text-ink-muted">Could not be read just now.</p>;
  const dueItem = (item: { label: string; expiry: string | null; state: 'overdue' | 'soon' }) => (
    <li key={`${item.label}-${item.expiry ?? ''}`} className="flex flex-wrap items-center gap-2">
      <span className="font-sans text-body-sm font-medium text-ink">{item.label}</span>
      <StatusBadge tone={item.state === 'overdue' ? 'danger' : 'warning'}>{item.state === 'overdue' ? 'Overdue' : 'Due soon'}</StatusBadge>
      {item.expiry && <span className="font-sans text-caption text-ink-muted tabular">{item.state === 'overdue' ? 'expired' : 'due'} {fmtDate(item.expiry)}</span>}
    </li>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Combobox aria-label="Person" className="w-full max-w-sm flex-1 sm:min-w-64" value={employee.employee_id || ''} onValueChange={onPick} options={peopleOptions} placeholder="Search or choose a person" />
        <Button asChild variant="ghost" iconAfter="chevron-right"><Link href={`/employees?highlight=${encodeURIComponent(employee.employee_id || '')}`}>Open personnel profile</Link></Button>
      </div>
      <FactSection title="Today">
        {standbyState === 'loading' || leavesState === 'loading'
          ? <p className="font-sans text-body text-ink-muted">Reading…</p>
          : !todayStatusNow
            ? couldNot
            : (
              <p className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={todayStatusNow.tone ?? 'neutral'}>{todayStatusNow.label}</StatusBadge>
                {todayStatusNow.pending && <span className="font-sans text-caption text-ink-muted">leave not decided yet</span>}
              </p>
            )}
      </FactSection>
      <FactSection title="Basics">
        <FactList>
          <Fact label="Mine number">{mineNumber}</Fact>
          <Fact label="Designation">{designation}</Fact>
          <Fact label="Section">{section}</Fact>
          <Fact label="Department">{employee.department}</Fact>
          <Fact label="Phone">{employee.phone && <PhoneLinks value={employee.phone} />}</Fact>
          <Fact label="Email">{employee.email && <EmailLink email={employee.email} />}</Fact>
          <Fact label="Supervisor">{employee.supervisor}</Fact>
          <Fact label="Status">{employee.archived ? 'Archived' : 'Active'}</Fact>
        </FactList>
      </FactSection>
      {records.status !== 'ready' ? (
        <FactSection title="Records"><LoadingPulse compact label="Reading this person's records" detail={['PPE, leave, overtime and training']} /></FactSection>
      ) : (
        <>
          <FactSection title="Leave">
            {unread('Leave') ? couldNot : (
              <>
                <p className="font-sans text-body-sm tabular">{plural(records.summary.leave.daysThisYear, 'day')} approved this year{records.summary.leave.pending > 0 ? ` · ${records.summary.leave.pending} waiting` : ''}</p>
                {(() => { const span = leaveSpan(records.rows.leaves, todayLocal()); return (
                  <>
                    {span.current && <p className="mt-1 font-sans text-body-sm text-ink-muted">On leave now: {fmtDate(span.current.from)} to {fmtDate(span.current.to)}</p>}
                    {span.next && <p className="mt-1 font-sans text-body-sm text-ink-muted">Next approved leave: {fmtDate(span.next.from)} to {fmtDate(span.next.to)}</p>}
                  </>
                ); })()}
              </>
            )}
          </FactSection>
          <FactSection title="Overtime">
            {unread('Overtime') ? couldNot : <p className="font-sans text-body-sm tabular">{records.summary.overtime.hoursThisMonth} h this month{records.summary.overtime.pending > 0 ? ` · ${records.summary.overtime.pending} waiting` : ''}</p>}
          </FactSection>
          <FactSection title="PPE">
            {unread('PPE') ? couldNot : (
              <>
                <p className="font-sans text-body-sm tabular">{plural(records.summary.ppe.held, 'item')} held</p>
                {(() => { const due = duePpeItems(records.rows.ppe, todayLocal()); return due.length > 0
                  ? <ul className="mt-2 flex flex-col gap-1.5">{due.map(dueItem)}</ul>
                  : <p className="mt-1 font-sans text-body-sm text-ink-muted">Nothing overdue or due within 30 days.</p>; })()}
              </>
            )}
          </FactSection>
          <FactSection title="Training">
            {unread('Training') ? couldNot : (
              <>
                <p className="font-sans text-body-sm tabular">{plural(records.summary.training.certificates, 'certificate')}</p>
                {(() => { const due = dueTrainingItems(records.rows.certs); return due.length > 0
                  ? <ul className="mt-2 flex flex-col gap-1.5">{due.map(dueItem)}</ul>
                  : <p className="mt-1 font-sans text-body-sm text-ink-muted">No expired or due-soon certificates.</p>; })()}
              </>
            )}
          </FactSection>
        </>
      )}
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
    return summariseForPeople(people, rows, today);
  }, [people, moduleState.ppe, moduleState.leaves, moduleState.overtime, moduleState.training, ppeList.items, leavesList.items, overtimeList.items, trainingList.items, today]);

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

  const cell = (state: SourceState, ready: React.ReactNode) => (state === 'failed' ? couldNotRead : state === 'loading' ? reading : ready);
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
  const leaveCell = (row: BoardRow) => !row.summary ? noNumber : cell(moduleState.leaves, <span className="tabular">{plural(row.summary.leave.daysThisYear, 'day')} approved{row.summary.leave.pending > 0 ? ` · ${row.summary.leave.pending} waiting` : ''}</span>);
  const overtimeCell = (row: BoardRow) => !row.summary ? noNumber : cell(moduleState.overtime, <span className="tabular">{row.summary.overtime.hoursThisMonth} h this month{row.summary.overtime.pending > 0 ? ` · ${row.summary.overtime.pending} waiting` : ''}</span>);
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
        title={selected ? fullName(selected) : 'Employee dashboard'}
        description={selected
          ? [formatMineNumber(selected.employee_id), normalizeDesignation(selected.designation), selected.section ? normalizeSection(selected.section) : ''].filter(Boolean).join(' · ')
          : miningView ? "Everyone's leave, overtime, PPE, training and today's duty — Mining register." : "Everyone's leave, overtime, PPE, training and today's duty, in one place."}
        actions={selected ? <Button variant="ghost" icon="chevron-left" onClick={closePerson}>All people</Button> : undefined}
      />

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
        <PersonView employee={selected} todayStatusNow={todayFor(selected)} peopleOptions={peopleOptions} onPick={openPerson} standbyState={moduleState.standby} leavesState={moduleState.leaves} />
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
            stillKey={JSON.stringify([search, page, moduleState])}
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
