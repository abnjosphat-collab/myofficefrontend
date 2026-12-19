'use client';

import { MotionConfig } from 'framer-motion';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { getMotionPref, onPrefsChange, type MotionPref } from '@/lib/prefs';
import { SPRING } from './presets';

/**
 * The one motion switch for the app. Replaces the bare MotionConfig:
 * `reducedMotion="user"` honours the OS setting, and every spring defaults
 * to the smooth preset unless a component passes its own transition.
 *
 * `motion="always"` forces reduced motion under this subtree. The root
 * provider also honours the Settings Motion choice (lib/prefs): "Reduce"
 * forces reduced motion app-wide — framer via this config, plain CSS via
 * the `data-mo-motion="reduce"` hook in tokens.css. The /dev/motion
 * gallery's simulated switch uses `motion="always"` nested (MotionConfigs
 * compose), and its own dataset writes are left alone here.
 */
export function MotionProvider({ children, motion = 'user' }: { children: ReactNode; motion?: 'user' | 'always' }) {
  const pref = useSyncExternalStore(onPrefsChange, getMotionPref, () => 'auto' as MotionPref);
  const effective = motion === 'always' || pref === 'reduce' ? 'always' : 'user';

  useEffect(() => {
    if (motion !== 'user') return; // the gallery drives the dataset itself
    document.documentElement.dataset.moMotion = pref === 'reduce' ? 'reduce' : '';
    return () => { document.documentElement.dataset.moMotion = ''; };
  }, [motion, pref]);

  return (
    <MotionConfig reducedMotion={effective} transition={SPRING.smooth}>
      {children}
    </MotionConfig>
  );
}
