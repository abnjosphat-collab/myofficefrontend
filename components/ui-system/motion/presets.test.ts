// The caps from PLAN 5.1/5.2: no transition over 0.5 s, no bounce over 0.15,
// linear only in SPIN. The highlight wash is the sole documented exception.
import { describe, expect, it } from 'vitest';
import { CHART_DRAW_MS, CHART_STILL_AFTER_MS, EXPORT_CHECK_MS, FADE, FEEDBACK_CLOSE_MS, HIGHLIGHT_WASH_S, JUST_SAVED_MS, LOAD_BAR_S, LOAD_CYCLE_MS, LOAD_ROW_GAP_S, LOAD_ROW_S, LOAD_STAGGER_S, SAVE_CHECK_MS, SIGNATURE_HOLD_MS, SPIN, SPRING, TOAST_MS, TOAST_WARNING_MS } from './presets';

const transitions = {
  ...SPRING,
  FADE,
  SPIN,
} as Record<string, { visualDuration?: number; duration?: number; bounce?: number; ease?: unknown }>;

describe('motion preset caps', () => {
  it('keeps every spring at or under 0.5 s perceptual duration', () => {
    for (const [name, preset] of Object.entries(SPRING)) {
      expect(preset.visualDuration, name).toBeGreaterThan(0);
      expect(preset.visualDuration, name).toBeLessThanOrEqual(0.5);
    }
    expect(FADE.duration).toBeLessThanOrEqual(0.5);
    expect(SPIN.duration).toBeLessThanOrEqual(0.5);
  });

  it('keeps every bounce at or under 0.15', () => {
    for (const [name, preset] of Object.entries(SPRING)) {
      expect(preset.bounce, name).toBeGreaterThanOrEqual(0);
      expect(preset.bounce, name).toBeLessThanOrEqual(0.15);
    }
  });

  it('allows linear easing only in SPIN', () => {
    for (const [name, preset] of Object.entries(transitions)) {
      if (name === 'SPIN') {
        expect(preset.ease).toBe('linear');
      } else {
        expect(preset.ease ?? 'spring', name).not.toBe('linear');
      }
    }
  });

  it('pins the highlight wash as the sole documented cap exception', () => {
    expect(HIGHLIGHT_WASH_S).toBe(1.2);
  });

  it('pins the display holds (feedback timing, not transitions)', () => {
    expect(EXPORT_CHECK_MS).toBe(1200);
    // The form close-after-check budget is 0.3 s.
    expect(SAVE_CHECK_MS).toBe(250);
    expect(SAVE_CHECK_MS).toBeLessThanOrEqual(300);
    expect(JUST_SAVED_MS).toBe(1400);
    expect(FEEDBACK_CLOSE_MS).toBe(1600);
    expect(SIGNATURE_HOLD_MS).toBe(450);
    expect(TOAST_MS).toBe(4000);
    expect(TOAST_WARNING_MS).toBe(10_000);
  });

  it('pins the chart first-draw timing (0.4 s draw, still after 450 ms)', () => {
    expect(CHART_DRAW_MS).toBe(400);
    expect(CHART_DRAW_MS).toBeLessThanOrEqual(500);
    expect(CHART_STILL_AFTER_MS).toBe(450);
    expect(CHART_STILL_AFTER_MS).toBeGreaterThan(CHART_DRAW_MS);
  });

  it('pins the loading loop timing (ambient loops outside the 0.5 s cap)', () => {
    expect(LOAD_BAR_S).toBe(1.05);
    expect(LOAD_ROW_S).toBe(1.1);
    expect(LOAD_ROW_GAP_S).toBe(0.9);
    expect(LOAD_STAGGER_S).toBe(0.14);
    expect(LOAD_CYCLE_MS).toBe(1800);
  });

  it('keeps the documented table values', () => {
    expect(SPRING.smooth).toEqual({ type: 'spring', visualDuration: 0.3, bounce: 0 });
    expect(SPRING.gentle).toEqual({ type: 'spring', visualDuration: 0.45, bounce: 0 });
    expect(SPRING.snappy).toEqual({ type: 'spring', visualDuration: 0.2, bounce: 0.1 });
    expect(SPRING.quick).toEqual({ type: 'spring', visualDuration: 0.15, bounce: 0 });
    expect(FADE).toEqual({ duration: 0.15, ease: 'easeOut' });
  });
});
