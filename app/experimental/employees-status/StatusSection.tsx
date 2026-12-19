// app/experimental/employees-status/StatusSection.tsx — EXPERIMENTAL preview (owner, 19 Dec 2026): the
// Employee dashboard's person view folded into the register detail as a "Status" section, so the owner can
// judge the fold-in before anything live changes. Content mirrors the dashboard person view (tiles, today,
// leave, overtime, due PPE/training items, month switcher) recomputed from the same scoped reads
// (usePersonRecords) and the same pure calculators (calcDashboard). Read-only: nothing here writes.
// Known preview limits: standby assignments are read as one list (as the dashboard board does), and a
// person with no mine number shows a note instead of status (the scoped reads key by mine number).
'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Button, FactSection, IconButton, LoadingPulse, MetricGrid, MetricTile, StatusBadge } from '@/components/ui-system';
import { fmtDate } from '@/components/shared/utils';
import { todayLocal } from '@/lib/dates';
import { useApiList } from '@/lib/useApiList';
import { usePersonRecords } from '../../employees/personRecords';
import { fullName } from '../../employees/roster';
import type { Employee } from '../../employees/types';
import type { LeaveRecord, ShiftAssignment } from '../../shifts/types';
import { duePpeItems, dueTrainingItems, leaveInMonth, leaveSpan, monthLabel, nextStandby, overtimeInMonth, shiftMonth, todayStatus } from '../../employee-dashboard/calcDashboard';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const couldNot = <p className="font-sans text-body-sm text-ink-muted">Could not be read just now.</p>;

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h4 className="font-sans text-label font-semibold text-ink">{title}</h4>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

export function StatusSection({ employee }: { employee: Employee }) {
  const today = todayLocal();
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const minMonth = shiftMonth(currentMonth, -2);
  const maxMonth = shiftMonth(currentMonth, 12);
  const monthIsCurrent = month === currentMonth;
  const records = usePersonRecords(employee.employee_id || null, today);
  const standbyList = useApiList<ShiftAssignment>('/api/standby');

  const ready = records.status === 'ready';
  const unread = (name: string) => ready && records.failed.includes(name);
  const overtime = ready ? overtimeInMonth(records.rows.overtime, month) : null;
  const leave = ready ? leaveInMonth(records.rows.leaves, month) : null;
  const monthSuffix = monthIsCurrent ? 'this month' : `in ${monthLabel(month)}`;
  const dueItem = (item: { label: string; expiry: string | null; state: 'overdue' | 'soon' }) => (
    <li key={`${item.label}-${item.expiry ?? ''}`} className="flex flex-wrap items-center gap-2">
      <span className="font-sans text-body-sm font-medium text-ink">{item.label}</span>
      <StatusBadge tone={item.state === 'overdue' ? 'danger' : 'warning'}>{item.state === 'overdue' ? 'Overdue' : 'Due soon'}</StatusBadge>
      {item.expiry && <span className="font-sans text-caption text-ink-muted tabular">{item.state === 'overdue' ? 'expired' : 'due'} {fmtDate(item.expiry)}</span>}
    </li>
  );

  const todayNow = useMemo(() => {
    if (!ready || !employee.employee_id || !standbyList.loaded) return null;
    const leaves = records.rows.leaves as unknown as LeaveRecord[];
    return todayStatus(employee.employee_id, fullName(employee), standbyList.items, leaves, today);
  }, [ready, records, employee, standbyList.loaded, standbyList.items, today]);
  const nextSb = useMemo(() => {
    if (!ready || !employee.employee_id || !standbyList.loaded) return null;
    const leaves = records.rows.leaves as unknown as LeaveRecord[];
    return nextStandby(employee.employee_id, fullName(employee), standbyList.items, leaves, today);
  }, [ready, records, employee, standbyList.loaded, standbyList.items, today]);

  return (
    <FactSection
      title="Status"
      aside={(
        <span className="inline-flex items-center gap-1">
          <IconButton icon="chevron-left" label="Previous month" variant="ghost" size="sm" disabled={month <= minMonth} onClick={() => setMonth(shiftMonth(month, -1))} />
          <span className="font-sans text-label font-medium text-ink tabular">{monthLabel(month)}</span>
          <IconButton icon="chevron-right" label="Next month" variant="ghost" size="sm" disabled={month >= maxMonth} onClick={() => setMonth(shiftMonth(month, 1))} />
          {!monthIsCurrent && <Button size="sm" variant="ghost" onClick={() => setMonth(currentMonth)}>This month</Button>}
        </span>
      )}
    >
      {!employee.employee_id ? (
        <p className="font-sans text-body-sm text-ink-muted">Status reads by mine number. This person has none yet, so there is no status to show here.</p>
      ) : !ready ? (
        <LoadingPulse compact label="Reading this person's status" detail={['PPE, leave, overtime and training']} />
      ) : (
        <div className="flex flex-col gap-4">
          <MetricGrid compact>
            <MetricTile label="PPE overdue" compact value={records.summary.ppe.expired} tone={records.summary.ppe.expired > 0 ? 'danger' : 'default'} detail={`${plural(records.summary.ppe.held, 'item')} held`} unavailable={unread('PPE')} />
            <MetricTile label="Overtime" compact value={overtime ? overtime.hoursThisMonth : undefined} detail={overtime ? `${monthSuffix}${overtime.pending > 0 ? ` · ${overtime.pending} waiting` : ''}` : undefined} unavailable={unread('Overtime')} />
            <MetricTile label="Leave approved" compact value={leave ? leave.daysThisYear : undefined} detail={leave ? `${monthSuffix}${leave.pending > 0 ? ` · ${leave.pending} waiting` : ''}` : undefined} unavailable={unread('Leave')} />
            <MetricTile label="Training expired" compact value={records.summary.training.expired} tone={records.summary.training.expired > 0 ? 'danger' : 'default'} detail={`${plural(records.summary.training.certificates, 'certificate')}`} unavailable={unread('Training')} />
          </MetricGrid>
          <Block title="Today">
            {!standbyList.loaded && !standbyList.error ? (
              <p className="font-sans text-body-sm text-ink-muted">Reading…</p>
            ) : !todayNow ? couldNot : (
              <>
                <p className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone={todayNow.tone ?? 'neutral'}>{todayNow.label}</StatusBadge>
                  {todayNow.pending && <span className="font-sans text-caption text-ink-muted">leave not decided yet</span>}
                </p>
                {nextSb && <p className="mt-1 font-sans text-body-sm text-ink-muted">Next standby: {fmtDate(nextSb.date)}</p>}
              </>
            )}
          </Block>
          <Block title="Leave">
            {unread('Leave') ? couldNot : leave && (
              <>
                <p className="font-sans text-body-sm tabular">{plural(leave.daysThisYear, 'day')} approved {monthSuffix}{leave.pending > 0 ? ` · ${leave.pending} waiting` : ''}</p>
                {(() => { const span = leaveSpan(records.rows.leaves, today); return (
                  <>
                    {span.current && <p className="mt-1 font-sans text-body-sm text-ink-muted">On leave now: {fmtDate(span.current.from)} to {fmtDate(span.current.to)}</p>}
                    {span.next && <p className="mt-1 font-sans text-body-sm text-ink-muted">Next approved leave: {fmtDate(span.next.from)} to {fmtDate(span.next.to)}</p>}
                  </>
                ); })()}
              </>
            )}
          </Block>
          <Block title="Overtime">
            {unread('Overtime') ? couldNot : overtime && <p className="font-sans text-body-sm tabular">{overtime.hoursThisMonth} h {monthSuffix}{overtime.pending > 0 ? ` · ${overtime.pending} waiting` : ''}</p>}
          </Block>
          <Block title="PPE">
            {unread('PPE') ? couldNot : (
              <>
                <p className="font-sans text-body-sm tabular">{plural(records.summary.ppe.held, 'item')} held</p>
                {(() => { const due = duePpeItems(records.rows.ppe, today); return due.length > 0
                  ? <ul className="mt-2 flex flex-col gap-1.5">{due.map(dueItem)}</ul>
                  : <p className="mt-1 font-sans text-body-sm text-ink-muted">Nothing overdue or due within 30 days.</p>; })()}
              </>
            )}
          </Block>
          <Block title="Training">
            {unread('Training') ? couldNot : (
              <>
                <p className="font-sans text-body-sm tabular">{plural(records.summary.training.certificates, 'certificate')}</p>
                {(() => { const due = dueTrainingItems(records.rows.certs); return due.length > 0
                  ? <ul className="mt-2 flex flex-col gap-1.5">{due.map(dueItem)}</ul>
                  : <p className="mt-1 font-sans text-body-sm text-ink-muted">No expired or due-soon certificates.</p>; })()}
              </>
            )}
          </Block>
        </div>
      )}
    </FactSection>
  );
}
