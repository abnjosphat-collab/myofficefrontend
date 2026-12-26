import { cn } from '../foundations/cn';

/**
 * Calm loading block for inline use; region loading is LoadingPulse. The
 * pulse runs on the shared loading token (not Tailwind's default 2 s), and
 * stops under reduced motion (global rule + token zeroing in tokens.css).
 */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('block animate-pulse rounded-control bg-surface-muted [animation-duration:var(--mo-loading-pulse-duration)]', className)} />;
}

// SkeletonRows lived here until 2026-12-25: zero callers (registers load
// through DataRegion/LoadingPulse), so the dead primitive was deleted rather
// than adopted. The single calm block above remains for inline use.
