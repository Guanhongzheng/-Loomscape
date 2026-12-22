'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/cn';
import { motionTransition, SPRING_NAV_PILL } from '@/lib/motion';

/**
 * One shared-layout pill for the desktop rail and mobile dock. The element
 * must be rendered inside the active link so layoutId can carry it between
 * navigation items.
 */
export function NavActivePill({
  layoutId,
  className,
}: {
  layoutId: string;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.span
      layoutId={layoutId}
      className={cn(
        'absolute inset-0 rounded-control bg-[rgb(var(--accent))] shadow-[var(--shadow-accent)]',
        className,
      )}
      transition={motionTransition(reduceMotion, SPRING_NAV_PILL)}
    />
  );
}
