'use client';

import { motion, useAnimate } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { Icon, type IconSize, type IconContextWeight } from '../foundations/Icon';
import type { IconMeaning } from '../foundations/icon-meanings';
import { FADE, SPRING } from './presets';
import { useIsReducedMotion } from './useMotionSafe';

/**
 * Discrete effects fire once when `trigger` changes; appear is presence
 * (opacity-only). There are no indefinite loops here by design: ongoing
 * activity belongs to Spinner/LoadingPulse, never to a glyph.
 *
 * Effect meanings (one meaning per effect, applied everywhere):
 * - bounce (once): it happened, or it arrived
 * - wiggle (once): a next step you might overlook (rotate by default; `x`
 *   slides along the reading direction for directional glyphs)
 * - replace: see IconSwap (the state of this control flipped)
 * - appear: it came (presence fade)
 *
 * The indefinite pulse/rotate/scale/connecting loops and the disappear
 * variant were removed 2026-12-25: zero production callers (gallery-only).
 */
export type AnimatedIconEffect = 'bounce' | 'wiggle' | 'appear';

export interface AnimatedIconProps {
  /** The semantic glyph (meanings stay one-per-glyph). */
  name: IconMeaning;
  /** Which effect family. */
  effect: AnimatedIconEffect;
  /** Discrete effects replay when this changes (never on mount). */
  trigger?: unknown;
  /** Discrete effects only: extra repeats after the first play. Must be finite — never "forever". */
  repeat?: number;
  /** Wiggle only: rotate in place (default) or slide along x (directional glyphs: arrows, chevrons). */
  wiggleAxis?: 'rotate' | 'x';
  size?: IconSize | number;
  weight?: IconContextWeight;
  className?: string;
  /** Accessible name. Omit for decorative icons (the default: aria-hidden). */
  label?: string;
}

/**
 * Discrete choreography as chained two-frame springs. framer springs animate
 * at most two keyframes, so a bounce is "out then back" and a wiggle is four
 * swings; each leg is a real preset spring, which also keeps a re-fire
 * mid-flight smooth (stop the old chain, start a new one — never a jerk).
 */
const DISCRETE_FRAMES: Record<'bounce' | 'wiggle', Array<Record<string, number>>> = {
  bounce: [{ scale: 1.2 }, { scale: 1 }],
  wiggle: [{ rotate: -12 }, { rotate: 10 }, { rotate: -6 }, { rotate: 0 }],
};

/** The x-slide wiggle: a short out-and-back along the reading direction. */
const WIGGLE_X_FRAMES: Array<Record<string, number>> = [{ x: -4 }, { x: 4 }, { x: -2 }, { x: 0 }];

/** Finite repeat count; non-finite ("forever") is clamped to a single play. */
function finiteRepeat(repeat: number | undefined): number {
  if (repeat === undefined) return 0;
  if (!Number.isFinite(repeat)) {
    if (process.env.NODE_ENV !== 'production') {
      console.error('AnimatedIcon: repeat must be a finite count, never "forever" for discrete effects.');
    }
    return 0;
  }
  return Math.max(0, Math.floor(repeat));
}

function DiscreteIcon({ name, effect, trigger, repeat, wiggleAxis, size, weight, className, label }: AnimatedIconProps & { effect: 'bounce' | 'wiggle' }) {
  const [scope, animate] = useAnimate();
  // Restraint: fire only when `trigger` changes from a previous value — never
  // on mount, including a StrictMode double-invoked mount (a boolean "mounted"
  // flag fires on the second pass, so the previous value is compared instead).
  const prev = useRef(trigger);
  const running = useRef<{ stop: () => void } | null>(null);
  const times = finiteRepeat(repeat);
  const frames = effect === 'wiggle' && wiggleAxis === 'x' ? WIGGLE_X_FRAMES : DISCRETE_FRAMES[effect];
  useEffect(() => {
    if (prev.current === trigger) return;
    prev.current = trigger;
    let cancelled = false;
    running.current?.stop();
    const run = async () => {
      for (let r = 0; r <= times && !cancelled; r++) {
        for (const frame of frames) {
          if (cancelled) return;
          const controls = animate(scope.current, frame, SPRING.snappy);
          running.current = controls;
          // Sequencing choreography, not app logic: nothing downstream waits
          // on completion. A stopped chain rejects or dangles; both are fine.
          try {
            await controls;
          } catch {
            return;
          }
        }
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [trigger]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span ref={scope} className={className} data-motion-effect={effect} style={{ display: 'inline-flex' }}>
      <Icon name={name} size={size} weight={weight} label={label} />
    </span>
  );
}

/**
 * An icon with one Apple-meaning effect. Discrete effects
 * (`<AnimatedIcon name="bell" effect="bounce" trigger={count} />`) fire when
 * `trigger` changes; appear fades in through presence. Under reduced motion
 * discrete effects render the static icon; appear stays opacity-only.
 */
export function AnimatedIcon(props: AnimatedIconProps) {
  const { name, effect, size, weight, className, label } = props;
  const reduce = useIsReducedMotion();

  if (effect === 'appear') {
    // Opacity-only, so safe in both motion modes.
    return (
      <motion.span
        className={className}
        data-motion-effect={effect}
        style={{ display: 'inline-flex' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={FADE}
      >
        <Icon name={name} size={size} weight={weight} label={label} />
      </motion.span>
    );
  }
  if (reduce) {
    return <Icon name={name} size={size} weight={weight} label={label} />;
  }
  return <DiscreteIcon {...props} effect={effect} />;
}
