'use client';

import { motion, useDragControls } from 'framer-motion';
import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { SPRING } from './presets';
import { useIsReducedMotion } from './useMotionSafe';

export interface SheetDragPanelProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart'> {
  /** Called the moment a downward release past the threshold decides to dismiss (logic never waits on the exit animation). */
  onDismiss: () => void;
  children: ReactNode;
}

/**
 * The bottom sheet's panel: on coarse pointers with full motion it follows a
 * downward drag from the grab handle with elastic resistance and dismisses
 * past 100 px or a 600 px/s fling; otherwise it snaps back on the gentle
 * spring, keeping the release velocity. The drag starts only from the
 * handle, so the scrolling body keeps every touch. Everywhere else
 * (desktop mouse, reduced motion) it is a plain panel and the sheet keeps
 * its fixed bottom slide.
 */
export const SheetDragPanel = forwardRef<HTMLDivElement, SheetDragPanelProps>(function SheetDragPanel(
  { onDismiss, children, ...rest },
  ref,
) {
  const reduce = useIsReducedMotion();
  const coarse = useMediaQuery('(pointer: coarse)', false);
  const controls = useDragControls();
  if (reduce || !coarse) {
    return <div ref={ref} {...rest}>{children}</div>;
  }
  return (
    <motion.div
      ref={ref}
      data-motion="drag-y"
      drag="y"
      dragListener={false}
      dragControls={controls}
      dragConstraints={{ top: 0, bottom: 600 }}
      dragElastic={0.6}
      dragDirectionLock
      dragMomentum={false}
      transition={SPRING.gentle}
      onDragEnd={(_event, info) => {
        if (info.offset.y > 100 || info.velocity.y > 600) onDismiss();
      }}
      {...rest}
    >
      <div
        aria-hidden="true"
        className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-2.5 active:cursor-grabbing"
        onPointerDown={event => controls.start(event)}
      >
        <span className="block h-1.5 w-10 rounded-full bg-line-strong" />
      </div>
      {children}
    </motion.div>
  );
});
