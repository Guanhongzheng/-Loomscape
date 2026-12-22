import type { Transition } from 'framer-motion';

/** Shared easing and springs so navigation, panels and overlays feel alike. */
export const EASE_WEAVE: [number, number, number, number] = [0.22, 1, 0.36, 1];
export const SPRING_NAV: Transition = { type: 'spring', stiffness: 420, damping: 34 };
export const SPRING_NAV_PILL: Transition = { type: 'spring', stiffness: 320, damping: 32 };
export const SPRING_SWITCH: Transition = { type: 'spring', stiffness: 520, damping: 32 };

export function motionTransition(
  reduceMotion: boolean | null | undefined,
  transition: Transition,
): Transition {
  return reduceMotion ? { duration: 0 } : transition;
}
