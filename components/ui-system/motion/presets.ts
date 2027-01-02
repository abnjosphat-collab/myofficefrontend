/**
 * @/components/ui-system/motion/presets — every duration and bounce in the app.
 *
 * Springs are described the way Apple describes them (WWDC23 10158): a
 * *perceptual* duration plus a bounce. framer's `visualDuration` is that
 * perceptual duration, and it keeps its velocity when retargeted, so a change
 * of mind mid-animation never jerks. "Calm and precise" means: smooth (bounce
 * 0) almost everywhere, at most 0.1 for press feedback, hard cap 0.15.
 *
 * Two engines, deliberately not equivalent (2026-12-26 core contract):
 * - SPRING here is a true spring. Use it wherever motion can be interrupted,
 *   dragged or retargeted (Dialog, Drawer, drag panels, icon effects).
 * - The generated CSS `linear()` curves (`--mo-spring-*` / `ease-spring-*`)
 *   are sampled approximations of the same presets for JS-free transitions.
 *   They share the feel of a spring, including its settle time, but a CSS
 *   transition cannot preserve velocity when retargeted mid-flight. Use them
 *   only for discrete entrances and simple state flips. The CSS durations
 *   are settle times and may exceed 0.5 s; the 0.5 s cap applies to the
 *   perceptual durations below.
 *
 * Linear is non-physical: it appears only in SPIN (the repeating spinner),
 * never for movement and never for fades.
 *
 * `scripts/gen-spring-css.mjs` reads the spring entries below (by regex) and
 * generates the matching CSS `linear()` curves in `tokens.css`, so CSS-only
 * transitions share the same feel with no JS. `presets.test.ts` fails if any
 * value drifts over 0.5 s (except the documented highlight wash) or any
 * bounce over 0.15.
 */
import type { Transition } from 'framer-motion';

/** A duration-based spring: perceptual seconds plus bounce. */
export interface SpringPreset {
  readonly type: 'spring';
  readonly visualDuration: number;
  readonly bounce: number;
}

const spring = (visualDuration: number, bounce: number): SpringPreset => ({
  type: 'spring',
  visualDuration,
  bounce,
});

/**
 * The four springs. smooth is Apple's general-purpose default; gentle is for
 * large surfaces (drawers, zooms); snappy is press feedback and icon swaps;
 * quick is opacity, so a fade finishes before the movement does.
 */
export const SPRING = {
  smooth: spring(0.3, 0),
  gentle: spring(0.45, 0),
  snappy: spring(0.2, 0.1),
  quick: spring(0.15, 0),
} as const satisfies Record<string, SpringPreset>;

export type SpringName = keyof typeof SPRING;

/**
 * FADE: the reduced-motion swap (0.15 s ease-out, never linear). Movement
 * becomes a short crossfade; feedback stays, without travelling.
 */
export const FADE: Transition = { duration: 0.15, ease: 'easeOut' };

/** FADE's duration in seconds, for deriving staggered delays (connecting bars). */
export const FADE_S = 0.15;

/**
 * SPIN: the only linear transition in the app, for the rotate effect
 * (spinners) only. The 0.5 s cap sets the rate: two revolutions per second.
 */
export const SPIN: Transition = { duration: 0.5, ease: 'linear', repeat: Infinity };

/**
 * HIGHLIGHT_WASH_S: how long a freshly arrived row's highlight wash takes to
 * fade out (1.2 s). This is the sole documented exception to the 0.5 s cap: a
 * background fade, not a transition, kept here so presets.ts stays the only
 * place a duration is written. Pinned by `presets.test.ts`.
 */
export const HIGHLIGHT_WASH_S = 1.2;

/**
 * EXPORT_CHECK_MS: how long an export trigger holds the check after the file
 * lands (1.2 s). SAVE_CHECK_MS: how long a form's submit button holds the
 * check before the dialog closes (0.25 s, within the 0.3 s budget). Display
 * holds, not transitions, so outside the 0.5 s cap — but still single-sourced
 * here, so no duration is written anywhere else.
 */
export const EXPORT_CHECK_MS = 1200;
export const SAVE_CHECK_MS = 250;

/**
 * CHART_DRAW_MS: a chart's first-draw animation (400 ms ease-out — Recharts
 * has no springs, so this is the faithful "0.4 s smooth"). CHART_STILL_AFTER_MS:
 * the Chart frame flips series still 450 ms after mount, so a background
 * refresh or filter change never re-animates. Choreography config, never
 * logic-on-settle: nothing waits on these to do work.
 */
export const CHART_DRAW_MS = 400;
export const CHART_STILL_AFTER_MS = 450;

/**
 * Post-action display holds (feedback timing, not transitions, so outside
 * the 0.5 s cap — but single-sourced here like the holds above):
 * JUST_SAVED_MS: how long a register's just-saved mark stays on the card
 * after a save lands (1.4 s). FEEDBACK_CLOSE_MS: how long the sent
 * confirmation holds before the feedback panel closes (1.6 s).
 * SIGNATURE_HOLD_MS: how long the signature gate holds its done state
 * before closing (0.45 s, matching the close choreography).
 */
export const JUST_SAVED_MS = 1400;
export const FEEDBACK_CLOSE_MS = 1600;
export const SIGNATURE_HOLD_MS = 450;

/**
 * TOAST_MS: the toast stack's default hold (4 s, set once in the Toaster
 * setup). TOAST_WARNING_MS: the long hold for stock warnings a user must
 * be able to read in full (10 s) — the only sanctioned per-toast override.
 */
export const TOAST_MS = 4000;
export const TOAST_WARNING_MS = 10_000;

/**
 * LoadingPulse loop timing (ambient loops, not transitions, so outside the
 * 0.5 s cap like the wash and the holds above — but single-sourced here so
 * the one loading language carries no raw durations of its own):
 * LOAD_BAR_S: one equalizer-bar pulse cycle. LOAD_ROW_S: one filling-row
 * sweep. LOAD_ROW_GAP_S: the pause between sweeps. LOAD_STAGGER_S: the
 * per-bar/per-row start offset. LOAD_CYCLE_MS: how often the status detail
 * line cycles to the next message.
 */
export const LOAD_BAR_S = 1.05;
export const LOAD_ROW_S = 1.1;
export const LOAD_ROW_GAP_S = 0.9;
export const LOAD_STAGGER_S = 0.14;
export const LOAD_CYCLE_MS = 1800;

/**
 * Typewriter summary line (Snapshot "Operations today"): per-character type
 * and delete cadence, the read hold on a finished phrase, the gap before the
 * next phrase, and the lead-in before typing starts.
 */
export const TYPE_CHAR_MS = 26;
export const TYPE_DELETE_MS = 12;
export const TYPE_HOLD_MS = 2800;
export const TYPE_GAP_MS = 350;
export const TYPE_START_MS = 400;
