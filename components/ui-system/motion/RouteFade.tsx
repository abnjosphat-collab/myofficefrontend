'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { FADE } from './presets';
import { useIsReducedMotion } from './useMotionSafe';

/**
 * The one page-to-page transition: a short opacity fade (the FADE preset)
 * as the route changes, so navigation never hard-cuts. Keyed by pathname:
 * query-only changes keep the same page mounted and do not re-fade.
 * Reduced motion (device or the in-app Motion choice) renders children
 * untouched. /tools is deliberately excluded - that surface is frozen.
 */
export function RouteFade({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const reduced = useIsReducedMotion();
  if (reduced || !pathname || pathname.startsWith('/tools')) return <>{children}</>;
  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={FADE}
    >
      {children}
    </motion.div>
  );
}
