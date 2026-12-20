// app/overtime/pageParts.tsx — presentational pieces the overtime register page
// composes: the export column set, the per-person quick-stats strip, the record
// badges, and the rolling month choices for the people picker.
'use client';

import { StatusBadge } from '@/components/ui-system';
import type { DLColumn } from '@/components/shared/DownloadButton';
import { fmtDate } from '@/components/shared/utils';
import { TotalsStrip } from '@/components/shared/timesheet/TotalsStrip';
import { toLocalISODate } from '@/lib/dates';
import { overtimeCostCentre } from './calcOvertime';
import { TYPE_LABELS, payoutMeta, planningMeta, typeMeta } from './overtimeMeta';
import type { OTRecord } from './types';

export const EXPORT_COLUMNS: DLColumn[] = [
  { key: 'employee_name', label: 'Employee', width: 20 }, { key: 'employee_id', label: 'ID', width: 20 }, { key: 'position', label: 'Position', width: 20 },
  { key: 'cost_centre', label: 'Cost Centre', width: 24, format: (_v, row) => overtimeCostCentre(row as unknown as OTRecord) },
  { key: 'overtime_type', label: 'Type', width: 20, format: v => TYPE_LABELS[v as keyof typeof TYPE_LABELS] ?? String(v) },
  { key: 'date', label: 'Date', width: 20, format: v => fmtDate(v as string) }, { key: 'start_time', label: 'Start', width: 20 }, { key: 'end_time', label: 'End', width: 20 },
  { key: 'reason', label: 'Reason', width: 20 }, { key: 'status', label: 'Status', width: 20 },
];

export function PersonStatsStrip({ name, range, summary: s }: { name: string; range: string; summary: import('./overtimeLogic').PersonOvertimeSummary }) {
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

export function Badges({ r }: { r: OTRecord }) {
  const type = typeMeta(r.overtime_type); const plan = planningMeta(r.planning_status); const pay = payoutMeta(r.payout_method);
  return <>{<StatusBadge tone={type.tone}>{type.label}</StatusBadge>}{plan && <StatusBadge tone={plan.tone}>{plan.label}</StatusBadge>}{pay && <StatusBadge tone={pay.tone}>{pay.label}</StatusBadge>}</>;
}

export function recentMonthOptions() {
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
