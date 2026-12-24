'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { cn } from '../foundations/cn';
import { type } from '../foundations/typography';
import { Icon } from '../foundations/Icon';
import type { IconMeaning } from '../foundations/icon-meanings';
import { Button, Spinner } from '../primitives/Button';
import { LoadingPulse } from './LoadingPulse';
import { AnimatedIcon, Presence } from '../motion';
import type { DataStatus } from './dataStatus';

export interface EmptyStateProps {
  icon?: IconMeaning;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Nothing to show *because there is nothing* (a successful, empty result). Never use for failures. */
export function EmptyState({ icon = 'empty', title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 rounded-card border border-line-subtle bg-surface px-6 py-10 text-center', className)}>
      <span className="inline-flex size-12 items-center justify-center rounded-full bg-surface-muted text-ink-muted"><AnimatedIcon name={icon} effect="appear" size="xl" /></span>
      <div className="max-w-md">
        <h3 className={type.title}>{title}</h3>
        {description && <p className="mt-1 font-sans text-body-sm text-ink-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** Slim single-line status (retrying, may be out of date). Same honesty as `Notice`, a fraction of the height. */
export function StatusLine({ tone = 'info', children, action }: { tone?: 'info' | 'warning'; children: ReactNode; action?: ReactNode }) {
  const tones = { info: 'text-info', warning: 'text-warning' } as const;
  return (
    <div role="status" className={cn('flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 font-sans text-body-sm', tones[tone])}>
      {tone === 'info' ? <Spinner className="size-3.5 shrink-0" /> : <Icon name="warning" size="sm" weight="emphasis" className="shrink-0" />}
      <span className="min-w-0 flex-1 text-ink-muted">{children}</span>
      {action}
    </div>
  );
}

/** Inline notice used for stale / retrying / refreshing banners. */
export function Notice({ tone = 'info', icon, title, children, action, collapsible = false, summary, defaultOpen = false }: {
  tone?: 'info' | 'warning' | 'danger';
  icon?: IconMeaning;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** Opt-in disclosure for routine notices: the heading row (title + summary) toggles the body.
   * Errors, stale-data warnings and required actions stay visible outside the toggle; only
   * supplementary detail goes in the body. The live region covers the header row only, so
   * toggling never re-announces the body while real summary changes still announce. */
  collapsible?: boolean;
  /** Scannable counts shown beside the title while collapsed, e.g. "30 items · 22 purchase order lines". */
  summary?: ReactNode;
  /** Start expanded (supplementary detail behind an already-visible issue). */
  defaultOpen?: boolean;
}) {
  const tones = {
    info: 'border-info-line bg-info-soft text-info',
    warning: 'border-warning-line bg-warning-soft text-warning',
    danger: 'border-danger-line bg-danger-soft text-danger',
  } as const;
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  const glyph = <Icon name={icon ?? (tone === 'info' ? 'info' : 'warning')} size="lg" weight="emphasis" />;
  if (!collapsible) {
    return (
      <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex flex-wrap items-center gap-3 rounded-card border px-3.5 py-2.5', tones[tone])}>
        {glyph}
        <div className="min-w-0 flex-1">
          <p className="font-sans text-label font-semibold">{title}</p>
          {children && <p className="mt-0.5 font-sans text-body-sm text-ink">{children}</p>}
        </div>
        {action}
      </div>
    );
  }
  return (
    <div className={cn('rounded-card border px-3.5 py-2.5', tones[tone])}>
      <div role={tone === 'danger' ? 'alert' : 'status'} className="flex flex-wrap items-center gap-3">
        {glyph}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen(o => !o)}
          className="focus-ring -m-1 flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-control p-1 text-left"
        >
          <span className="font-sans text-label font-semibold">{title}</span>
          {summary && <span className="font-sans text-body-sm text-ink">{summary}</span>}
          <span aria-hidden="true" className={cn('ml-auto inline-flex shrink-0 transition-transform duration-[var(--mo-duration-base)] ease-[var(--mo-ease-standard)] motion-reduce:transition-none', open && 'rotate-180')}>
            <Icon name="chevron-down" size="sm" />
          </span>
        </button>
        {action}
      </div>
      <div
        className="grid transition-[grid-template-rows,opacity] duration-[var(--mo-duration-base)] ease-[var(--mo-ease-standard)]"
        style={{ gridTemplateRows: open ? '1fr' : '0fr', opacity: open ? 1 : 0 }}
      >
        <div id={bodyId} className="min-h-0 overflow-hidden" inert={!open}>
          <div className="mt-2 pl-8 font-sans text-body-sm text-ink">{children}</div>
        </div>
      </div>
    </div>
  );
}

export interface DataRegionProps {
  status: DataStatus;
  /** What this region holds, in lower case: "work orders". Used in every message. */
  subject: string;
  error?: string | null;
  onRetry?: () => void;
  /** Rendered when status is empty. Usually an <EmptyState>. */
  empty?: ReactNode;
  /** The records. Rendered for ready / refreshing / stale-error. */
  children: ReactNode;
  /** Kept so existing callers still compile; the loading state is now the LoadingPulse animation, not placeholder rows. */
  skeletonRows?: number;
  /** Status lines cycled under the loading label. Say only what is really being fetched. */
  loadingDetail?: string[];
  /** Custom loading content (a themed loader). Defaults to the shared LoadingPulse animation. */
  loadingContent?: ReactNode;
  className?: string;
}

/**
 * One place that decides how a list/table/grid presents loading, refreshing,
 * retrying, empty, unauthorized and failure. Records already on screen stay
 * visible through refreshes and failed refreshes. A failure is never an empty list.
 * Loading swaps to content with a 0.15 s crossfade (same in both motion modes);
 * later refreshes never animate.
 */
export function DataRegion({ status, subject, error, onRetry, empty, children, loadingDetail, loadingContent, className }: DataRegionProps) {
  const cap = subject.charAt(0).toUpperCase() + subject.slice(1);
  const loading = loadingContent ?? <LoadingPulse label={`Loading ${subject}`} detail={loadingDetail} />;
  const retry = onRetry ? <Button size="sm" icon="refresh" onClick={onRetry}>Try again</Button> : undefined;
  // A retry that drags on says so: after 20 s of continuous retrying the region
  // adds a "still trying" line with a Try again button. The retry loop underneath
  // keeps going either way; the line only clears when the status moves on.
  const [slowRetry, setSlowRetry] = useState(false);
  // A fresh status restarts the 20 s wait (previous-render comparison: no effect setState).
  const [prevStatus, setPrevStatus] = useState(status);
  if (prevStatus !== status) {
    setPrevStatus(status);
    setSlowRetry(false);
  }
  useEffect(() => {
    if (status !== 'retrying') return;
    const timer = setTimeout(() => setSlowRetry(true), 20_000);
    return () => clearTimeout(timer);
  }, [status]);

  // Retrying looks like loading until the 20 s mark above; if the retries run out
  // the status becomes error, which says plainly what went wrong and offers Try again.
  const loadingPhase = status === 'loading' || status === 'retrying';
  const listPhase = status === 'ready' || status === 'refreshing' || status === 'stale-error';
  let settled: ReactNode;
  if (status === 'unauthorized') {
    settled = <EmptyState icon="lock" title={`You do not have access to ${subject}`} description={error ?? 'Ask an administrator to grant access, or sign in with a different account.'} />;
  } else if (status === 'error') {
    settled = (
      <Notice tone="danger" icon="warning" title={`${cap} could not be loaded`} action={retry}>
        {error ?? 'Something went wrong. Your records are safe; nothing was changed.'}
      </Notice>
    );
  } else if (status === 'empty') {
    settled = empty ?? <EmptyState title={`No ${subject} yet`} />;
  } else if (listPhase) {
    settled = (
      <div className="flex flex-col gap-3">
        {status === 'stale-error' && <StatusLine tone="warning" action={retry}><strong className="font-medium text-ink">{cap} may be out of date.</strong> {error ?? 'The latest refresh failed. Showing the last records received.'}</StatusLine>}
        {status === 'refreshing' && (
          <p role="status" className="flex items-center gap-2 font-sans text-caption text-ink-muted"><Spinner className="size-3.5" />Refreshing {subject}…</p>
        )}
        {children}
      </div>
    );
  }
  const loadingBlock = (
    <>
      {loading}
      {status === 'retrying' && slowRetry && <StatusLine tone="warning" action={retry}>Still trying to reach the server.</StatusLine>}
    </>
  );
  return (
    <div className={className}>
      <Presence visible fadeOnly swapKey={loadingPhase ? 'loading' : 'settled'}>
        {loadingPhase ? loadingBlock : settled}
      </Presence>
    </div>
  );
}
