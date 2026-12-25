import { cn } from '../foundations/cn';

/** Calm loading block. The pulse stops under prefers-reduced-motion (global rule). */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('block animate-pulse rounded-control bg-surface-muted', className)} />;
}

// SkeletonRows lived here until 2026-12-25: zero callers (registers load
// through DataRegion/LoadingPulse), so the dead primitive was deleted rather
// than adopted. The single calm block above remains for inline use.
