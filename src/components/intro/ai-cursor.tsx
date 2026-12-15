'use client';

import { motion, useReducedMotion, useTransform, type MotionValue } from 'framer-motion';

const CURSOR_PATH =
  'M 5.45 4.20 L 17.08 8.77 Q 19.69 9.79 16.99 10.52 L 13.04 11.57 Q 11.88 11.88 11.57 13.04 L 10.52 16.99 Q 9.79 19.69 8.77 17.08 L 4.20 5.45 Q 3.40 3.40 5.45 4.20 Z';

const STOPS = [0, 1 / 3, 2 / 3, 1];

/**
 * The persistent browser-agent pointer. Its position is driven by the pager's
 * own progress, so it glides between the four intro spreads instead of running
 * on an unrelated timeline.
 */
export function AiCursor({ progress }: { progress: MotionValue<number> }) {
  const reduceMotion = useReducedMotion();
  const left = useTransform(progress, STOPS, ['75%', '70%', '82%', '78%']);
  const top = useTransform(progress, STOPS, ['61%', '55%', '72%', '76%']);
  const rotate = useTransform(progress, STOPS, [-4, 2, -3, 1]);
  const opacity = useTransform(progress, [0, 0.96, 1], [1, 1, 0.9]);

  return (
    <motion.div
      aria-hidden="true"
      data-intro-ai-guide
      className="pointer-events-none absolute z-30 h-8 w-8 will-change-transform"
      style={{ left, top, rotate, opacity }}
    >
      <motion.div
        animate={reduceMotion ? undefined : { y: [0, -2.5, 0] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <div className="ai-cursor relative">
          <svg viewBox="0 0 24 24">
            <defs>
              <linearGradient id="ai-cursor-ivory-fill" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="rgb(255 255 255)" />
                <stop offset="0.55" stopColor="rgb(248 245 255)" />
                <stop offset="1" stopColor="rgb(230 224 245)" />
              </linearGradient>
            </defs>
            <path
              d={CURSOR_PATH}
              fill="url(#ai-cursor-ivory-fill)"
              stroke="rgb(var(--accent) / 0.5)"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </motion.div>
    </motion.div>
  );
}

export function AiCursorTrail({ progress }: { progress: MotionValue<number> }) {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <motion.path
        d="M75 61 C 72 58, 70 55, 70 55 S 77 63, 82 72 S 79 75, 78 76"
        fill="none"
        stroke="rgb(var(--copper))"
        strokeOpacity="0.3"
        strokeWidth="1"
        strokeDasharray="1 7"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        style={{ pathLength: progress }}
        pathLength={1}
      />
    </svg>
  );
}
