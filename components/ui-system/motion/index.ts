/**
 * @/components/ui-system/motion — the one motion layer for MyOffice.
 * All framer-motion use goes through this folder (enforced by
 * `local/no-framer-outside-motion` and `scripts/motion-consistency.mjs`).
 * Feel: "calm and precise" — smooth springs, no visible bounce, perceptual
 * durations at or under 0.5 s, motion only where it explains something.
 * True springs (JS) drive interruptible motion; generated CSS `linear()`
 * curves approximate the same presets for discrete transitions and cannot
 * preserve velocity on retarget. See the UI system README's "Motion"
 * section for the rules and the effect-meaning matrix.
 */
export { CHART_DRAW_MS, CHART_STILL_AFTER_MS, EXPORT_CHECK_MS, FADE, FADE_S, FEEDBACK_CLOSE_MS, HIGHLIGHT_WASH_S, JUST_SAVED_MS, LOAD_BAR_S, LOAD_CYCLE_MS, LOAD_ROW_GAP_S, LOAD_ROW_S, LOAD_STAGGER_S, SAVE_CHECK_MS, SIGNATURE_HOLD_MS, SPIN, SPRING, TOAST_MS, TOAST_WARNING_MS, TYPE_CHAR_MS, TYPE_DELETE_MS, TYPE_GAP_MS, TYPE_HOLD_MS, TYPE_START_MS } from './presets';
export type { SpringName, SpringPreset } from './presets';
export { MotionProvider } from './MotionProvider';
export { RouteFade } from './RouteFade';
export { useIsReducedMotion, useMotionSafe } from './useMotionSafe';
export { AnimatedIcon } from './AnimatedIcon';
export type { AnimatedIconEffect, AnimatedIconProps } from './AnimatedIcon';
export { IconSwap } from './IconSwap';
export type { IconSwapProps } from './IconSwap';
export { NumberTransition } from './NumberTransition';
export type { NumberTransitionProps } from './NumberTransition';
export { MotionList, MotionListItem, Presence, presenceMotion, MotionTableBody, MotionTableRow } from './Presence';
export { CheckMark } from './CheckMark';
export type { CheckMarkProps } from './CheckMark';
export { ProgressFill } from './ProgressFill';
export type { ProgressFillProps } from './ProgressFill';
export { Disclosure } from './Disclosure';
export type { DisclosureProps } from './Disclosure';
export type { MotionListItemProps, MotionListProps, PresenceProps, MotionTableBodyProps, MotionTableRowProps } from './Presence';
export { SlidingIndicator, useSlidingIndicator } from './Indicator';
export type { IndicatorRect, SlidingIndicatorProps } from './Indicator';
export { DrawerDragPanel } from './DrawerDragPanel';
export type { DrawerDragPanelProps } from './DrawerDragPanel';
export { SheetDragPanel } from './SheetDragPanel';
export type { SheetDragPanelProps } from './SheetDragPanel';
export { ZoomLink, ZoomTarget, ZoomBoundary, ZoomOverlay } from './Zoom';
export type { ZoomLinkProps, ZoomTargetProps } from './Zoom';
export { registerZoomSource, unregisterZoomSource, markZoomSourceUsed, lookupZoomSource, consumeZoomSource } from './zoomRegistry';
