// components/home/Snapshot.tsx — "Operations today": the live queues that matter on arrival
// (overtime and leave waiting for approval, PPE due and near due), in one panel rather than
// separate cards. Each is a link into the module it comes from. Approval tiles appear for
// every signed-in account a profile has loaded for; a figure the service did not
// answer shows "No data" (never zero), and a figure still loading shows a placeholder. Nothing
// here is invented.
'use client';

import Link from 'next/link';
import { Icon, Skeleton, cn, type IconMeaning } from '@/components/ui-system';
import type { DashboardStats } from '@/components/app-shell';

interface Item { label: string; icon: IconMeaning; href: string; value: string | null; hint?: string; attention?: boolean }

export function Snapshot({ stats, loading }: { stats: DashboardStats; loading: boolean }) {
  const approvals: Item[] = stats.approvalsAsked ? [
    // 'overtime' is the calculator glyph — the same icon the sidebar and Home module card use for the module.
    { label: 'Overtime waiting', icon: 'overtime', href: '/overtime?status=pending', value: stats.pendingOvertime === null ? null : String(stats.pendingOvertime), hint: 'Waiting for approval', attention: (stats.pendingOvertime ?? 0) > 0 },
    { label: 'Leave waiting', icon: 'calendar', href: '/leaves?status=pending', value: stats.pendingLeave === null ? null : String(stats.pendingLeave), hint: 'Waiting for approval', attention: (stats.pendingLeave ?? 0) > 0 },
  ] : [];
  // Both PPE figures live under one PPE card (owner, 31 Dec 2026): one helmet on the heading,
  // then the two briefs side by side — number first, state below, the same pattern as the
  // approval tiles (owner, 1 Jan 2027). No second icon per brief.
  const ppe: Item[] = [
    { label: 'Expired', icon: 'ppe', href: '/ppe?view=due&standing=overdue', value: stats.ppeDue === null ? null : String(stats.ppeDue), attention: (stats.ppeDue ?? 0) > 0 },
    { label: 'Expiring soon', icon: 'due-soon', href: '/ppe?view=due&standing=soon', value: stats.ppeNearDue === null ? null : String(stats.ppeNearDue), attention: (stats.ppeNearDue ?? 0) > 0 },
  ];
  const cell = (i: Item, extra = '') => (
    <Link href={i.href} className={cn('focus-ring group/stat flex h-full flex-col gap-2 p-4 transition-colors duration-[var(--mo-duration-base)] hover:bg-surface-subtle sm:p-5', extra)}>
      <span className="flex items-center gap-2 font-sans text-label font-medium text-ink-muted"><Icon name={i.icon} size="sm" className="text-action" />{i.label}</span>
      {loading ? <Skeleton className="h-9 w-16" /> : i.value === null
        ? <span className="font-sans text-body font-medium text-warning">No data</span>
        : <span className={cn('font-display text-metric tabular', i.attention ? 'text-warning' : 'text-ink')}>{i.value}</span>}
      <span className="flex items-center justify-between gap-2 font-sans text-caption text-ink-muted"><span>{i.hint ?? ' '}</span><Icon name="chevron-right" size="xs" className="shrink-0 opacity-0 transition-opacity group-hover/stat:opacity-100 group-focus-visible/stat:opacity-100" /></span>
    </Link>
  );
  return (
    <section aria-labelledby="snapshot-heading" className="flex flex-col gap-3">
      <div><h2 id="snapshot-heading" className="font-display text-section font-semibold text-ink">Operations today</h2><p className="font-sans text-body-sm text-ink-muted">Live from the records. Choose a figure to open it.</p></div>
      <ul className={`grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line shadow-card ${approvals.length ? 'lg:grid-cols-4' : 'lg:grid-cols-2'}`}>
        {approvals.map(i => (
          <li key={i.label} className="bg-surface">{cell(i)}</li>
        ))}
        <li className="col-span-2 bg-surface" aria-label="PPE">
          <div className="flex h-full flex-col gap-3 p-4 sm:p-5">
            <span className="flex items-center gap-2 font-sans text-label font-medium text-ink-muted"><Icon name="ppe" size="sm" className="text-action" />PPE</span>
            <ul className="grid flex-1 grid-cols-2 divide-x divide-line-subtle">
              {ppe.map(i => (
                <li key={i.label} className="min-w-0 px-3 first:pl-0 last:pr-0">
                  <Link href={i.href} className="focus-ring group/stat flex h-full flex-col gap-2">
                    {loading ? <Skeleton className="h-9 w-16" /> : i.value === null
                      ? <span className="font-sans text-body font-medium text-warning">No data</span>
                      : <span className={cn('font-display text-metric tabular', i.attention ? 'text-warning' : 'text-ink')}>{i.value}</span>}
                    <span className="flex items-center justify-between gap-2 font-sans text-label font-medium text-ink-muted">
                      <span>{i.label}</span>
                      <Icon name="chevron-right" size="xs" className="shrink-0 opacity-0 transition-opacity group-hover/stat:opacity-100 group-focus-visible/stat:opacity-100" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </li>
      </ul>
    </section>
  );
}
