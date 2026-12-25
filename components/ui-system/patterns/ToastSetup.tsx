'use client';

import { useSyncExternalStore } from 'react';
import { Toaster } from 'sonner';
import { AnimatedIcon } from '../motion/AnimatedIcon';
import { TOAST_MS } from '../motion/presets';

/**
 * The error toast's icon wiggles once. Discrete effects fire on trigger
 * change, never on mount — so the icon bumps a local trigger after mount
 * and the wiggle runs exactly once.
 */
const subscribeNever = () => () => {};
export function ToastErrorIcon() {
  // 0 on the server and at hydration, 1 from the first client render on: the
  // discrete wiggle sees a trigger change exactly once, with no effect.
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  return <AnimatedIcon name="error" effect="wiggle" trigger={mounted ? 1 : 0} />;
}

/**
 * The app's toast stack, configured through sonner's own options (no fork,
 * no new package). Toasts enter from the bottom edge and the stack re-flows
 * on sonner's own springs; swipe-to-dismiss keeps the release velocity.
 * The success/info/warning icons appear once; the error icon wiggles once.
 * Reduced motion collapses to sonner's instant path (no travelling).
 */
export function MotionToaster() {
  return (
    <Toaster
      position="bottom-center"
      richColors
      expand
      gap={8}
      swipeDirections={['bottom', 'left', 'right']}
      toastOptions={{
        duration: TOAST_MS,
        style: {
          fontFamily: 'var(--mo-font-body)',
          border: '1px solid var(--mo-line)',
          boxShadow: 'var(--mo-shadow-popover)',
        },
      }}
      icons={{
        success: <AnimatedIcon name="success" effect="appear" />,
        info: <AnimatedIcon name="info" effect="appear" />,
        warning: <AnimatedIcon name="warning" effect="appear" />,
        error: <ToastErrorIcon />,
      }}
    />
  );
}
