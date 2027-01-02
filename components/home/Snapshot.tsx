// components/home/Snapshot.tsx — "Operations today": the live queues that matter on arrival
// (overtime and leave waiting for approval, PPE due and near due), in one panel rather than
// separate cards. Each is a link into the module it comes from. Approval tiles appear for
// every signed-in account a profile has loaded for; a figure the service did not
// answer shows "No data" (never zero), and a figure still loading shows a placeholder. Nothing
// here is invented.
'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Icon, Skeleton, TYPE_CHAR_MS, TYPE_DELETE_MS, TYPE_GAP_MS, TYPE_HOLD_MS, TYPE_START_MS, cn, type IconMeaning } from '@/components/ui-system';
import type { DashboardStats } from '@/components/app-shell';

interface Item { label: string; icon: IconMeaning; href: string; value: string | null; hint?: string; attention?: boolean }

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const subscribeReducedMotion = (onChange: () => void) => {
  const mq = window.matchMedia?.(REDUCED_MOTION_QUERY);
  mq?.addEventListener?.('change', onChange);
  return () => mq?.removeEventListener?.('change', onChange);
};
const isReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.(REDUCED_MOTION_QUERY).matches;

/** Types the live summary phrases one at a time under the heading (owner, 2 Jan 2027).
 * Reduced-motion and empty states show the first phrase, untyped. */
function useTypedLine(phrases: string[], enabled: boolean): string {
  const [text, setText] = useState(() => phrases[0] ?? '');
  const reduced = useSyncExternalStore(subscribeReducedMotion, isReducedMotion, () => false);
  useEffect(() => {
    if (!enabled || reduced || phrases.length === 0) return;
    let phrase = 0;
    let char = 0;
    let deleting = false;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => {
      const full = phrases[phrase];
      if (!deleting) {
        char += 1;
        setText(full.slice(0, char));
        if (char === full.length) { deleting = true; timer = setTimeout(step, TYPE_HOLD_MS); return; }
        timer = setTimeout(step, TYPE_CHAR_MS);
      } else {
        char -= 3;
        if (char <= 0) { char = 0; deleting = false; phrase = (phrase + 1) % phrases.length; setText(''); timer = setTimeout(step, TYPE_GAP_MS); return; }
        setText(full.slice(0, char));
        timer = setTimeout(step, TYPE_DELETE_MS);
      }
    };
    timer = setTimeout(step, TYPE_START_MS);
    return () => clearTimeout(timer);
  }, [enabled, phrases, reduced]);
  return enabled && !reduced && phrases.length > 0 ? text : (phrases[0] ?? '');
}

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
  const summaryPhrases = useMemo(() => [
    stats.ppeDue ? `${stats.ppeDue} PPE items have expired` : null,
    stats.ppeNearDue ? `${stats.ppeNearDue} more PPE items expire soon` : null,
    stats.approvalsAsked && stats.pendingOvertime ? `${stats.pendingOvertime} overtime ${stats.pendingOvertime === 1 ? 'request awaits' : 'requests await'} approval` : null,
    stats.approvalsAsked && stats.pendingLeave ? `${stats.pendingLeave} leave ${stats.pendingLeave === 1 ? 'request awaits' : 'requests await'} approval` : null,
  ].filter((p): p is string => !!p), [stats.ppeDue, stats.ppeNearDue, stats.approvalsAsked, stats.pendingOvertime, stats.pendingLeave]);
  const typedSummary = useTypedLine(summaryPhrases, !loading);
  return (
    <section aria-labelledby="snapshot-heading" className="flex flex-col gap-3">
      <div>
        <h2 id="snapshot-heading" className="font-display text-section font-semibold text-ink">Operations today</h2>
        {summaryPhrases.length > 0 ? (
          <>
            <span className="sr-only">{summaryPhrases.join('. ')}. Choose a figure to open it.</span>
            <p aria-hidden="true" className="font-sans text-body-sm text-ink-muted">{typedSummary}<span className="ml-0.5 inline-block h-3.5 w-px translate-y-0.5 animate-pulse bg-ink-muted" /></p>
          </>
        ) : (
          <p className="font-sans text-body-sm text-ink-muted">Live from the records. Choose a figure to open it.</p>
        )}
      </div>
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
                    <span className="flex items-center justify-between gap-2 font-sans text-caption text-ink-muted">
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
