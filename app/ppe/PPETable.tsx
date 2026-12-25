// app/ppe/PPETable.tsx — the register as a table: one row per person, nearest due
// item in words, same filters and same holder detail as the cards. Row activation
// and the Issue button open exactly what the card's does.
'use client';
import { useMemo, useState } from 'react';

import { Button, DataTable, StatusBadge, ZoomLink, sortRows, type Column, type SortState } from '@/components/ui-system';
import { fmtDate } from '@/components/shared/utils';
import { formatMineNumber } from '@/lib/registerMatch';
import { normalizeSection } from '@/lib/sections';
import { nearestDue, standing } from './ppeLogic';
import { ppePersonKey } from './calcPPE';
import { typeName } from './ppeMeta';
import type { EmployeeWithPPE } from './types';

function StandingCell({ e }: { e: EmployeeWithPPE }) {
  const overdue = e.records.filter(r => standing(r) === 'overdue').length;
  const soon = e.records.filter(r => standing(r) === 'soon').length;
  if (overdue) return <StatusBadge tone="danger" icon={overdue > 1 ? undefined : 'warning'}>{overdue} overdue</StatusBadge>;
  if (soon) return <StatusBadge tone="warning" icon="due-soon">{soon} expiring soon</StatusBadge>;
  if (e.records.length === 0) return <span className="text-ink-muted">No PPE yet</span>;
  return <StatusBadge tone="success" icon="active">Up to date</StatusBadge>;
}

function NextDueCell({ e }: { e: EmployeeWithPPE }) {
  const nd = nearestDue(e);
  if (!nd) return <span className="text-ink-muted">No expiry items</span>;
  const name = typeName(nd.record.ppe_type);
  if (nd.standing === 'overdue') return <span><strong className="font-semibold text-danger">Overdue</strong> · {name} expired {fmtDate(nd.record.expiry_date)}</span>;
  if (nd.standing === 'soon') return <span><strong className="font-semibold text-warning">Expiring soon</strong> · {name} · {fmtDate(nd.record.expiry_date)}</span>;
  return <span>Next: {name} · {fmtDate(nd.record.expiry_date)}</span>;
}

export function PPETable({ employees, onOpen, onIssue }: {
  employees: EmployeeWithPPE[];
  onOpen: (e: EmployeeWithPPE) => void;
  onIssue: (e: EmployeeWithPPE) => void;
}) {
  const [sort, setSort] = useState<SortState>({ id: 'standing', direction: 'asc' });
  const sorted = useMemo(() => sortRows(employees, sort, (e, id) => {
    if (id === 'employee') return e.employee_name.toLowerCase();
    if (id === 'section') return normalizeSection(e.section);
    if (id === 'standing') return e.records.some(r => standing(r) === 'overdue') ? 0 : e.records.some(r => standing(r) === 'soon') ? 1 : e.records.length === 0 ? 3 : 2;
    if (id === 'nextDue') return nearestDue(e)?.record.expiry_date ?? '9999-12-31';
    return '';
  }), [employees, sort]);
  const columns: Column<EmployeeWithPPE>[] = [
    {
      id: 'employee', header: 'Employee', sticky: true, sortable: true,
      cell: e => (
        <span className="flex flex-col">
          <span className="font-medium text-ink">{e.employee_name || '—'}</span>
          <span className="text-caption text-ink-muted tabular">{formatMineNumber(e.employee_id)}{e.position ? ` · ${e.position}` : ''}</span>
        </span>
      ),
    },
    { id: 'section', header: 'Section', hideBelow: 'md', sortable: true, cell: e => normalizeSection(e.section) || <span className="text-ink-muted">Unassigned</span> },
    { id: 'standing', header: 'Standing', sortable: true, cell: e => <StandingCell e={e} /> },
    { id: 'nextDue', header: 'Next due', sortable: true, cell: e => <NextDueCell e={e} /> },
    {
      id: 'items', header: 'Items', numeric: true, hideBelow: 'lg',
      cell: e => `${e.records.filter(r => r.status === 'active').length} active` + (e.records.some(r => r.status !== 'active') ? ` · ${e.records.length} total` : ''),
    },
  ];
  return (
    <DataTable
      caption="PPE register by person"
      rows={sorted} sort={sort} onSortChange={setSort}
      columns={columns}
      getRowId={e => `${e.employee_db_id ?? e.employee_id}|${e.employee_name}`}
      onRowActivate={onOpen}
      rowZoomId={e => `ppe:holder:${ppePersonKey(e)}`}
      rowActions={e => (
        <ZoomLink zoomId="ppe:new" inline>
          <Button size="sm" variant="secondary" icon="plus" onClick={() => onIssue(e)}>Issue</Button>
        </ZoomLink>
      )}
    />
  );
}
