'use client';

import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { magneticOffset } from '@/lib/magnetic';

const MAGNET_STIFFNESS = 220;
const MAGNET_DAMPING = 20;
const TAP_STIFFNESS = 460;
const TAP_DAMPING = 28;
const TAP_SCALE = 0.96;
const SETTLE_EPSILON = 0.02;

type MagneticState = {
  x: number;
  y: number;
  scale: number;
  targetX: number;
  targetY: number;
  targetScale: number;
  vx: number;
  vy: number;
  vs: number;
  frame: number | null;
  last: number;
};

function springStep(
  value: number,
  target: number,
  velocity: number,
  stiffness: number,
  damping: number,
  dt: number,
): { value: number; velocity: number } {
  const acceleration = (target - value) * stiffness - velocity * damping;
  const nextVelocity = velocity + acceleration * dt;
  return { value: value + nextVelocity * dt, velocity: nextVelocity };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/**
 * Pointer-magnet spring for Button and ButtonLink. It writes the transform
 * directly to the element so pointer moves never trigger React renders.
 */
export function useMagneticMotion<T extends HTMLElement>(disabled = false) {
  const state = useRef<MagneticState>({
    x: 0,
    y: 0,
    scale: 1,
    targetX: 0,
    targetY: 0,
    targetScale: 1,
    vx: 0,
    vy: 0,
    vs: 0,
    frame: null,
    last: 0,
  });
  const node = useRef<T | null>(null);
  const baseRect = useRef<DOMRect | null>(null);

  const tick = (time: number) => {
    const current = state.current;
    const element = node.current;
    current.frame = null;
    if (!element) return;

    const dt = current.last ? Math.min(0.032, (time - current.last) / 1000) : 1 / 60;
    current.last = time;

    const x = springStep(
      current.x,
      current.targetX,
      current.vx,
      MAGNET_STIFFNESS,
      MAGNET_DAMPING,
      dt,
    );
    const y = springStep(
      current.y,
      current.targetY,
      current.vy,
      MAGNET_STIFFNESS,
      MAGNET_DAMPING,
      dt,
    );
    const scale = springStep(
      current.scale,
      current.targetScale,
      current.vs,
      TAP_STIFFNESS,
      TAP_DAMPING,
      dt,
    );
    current.x = x.value;
    current.vx = x.velocity;
    current.y = y.value;
    current.vy = y.velocity;
    current.scale = scale.value;
    current.vs = scale.velocity;

    const done =
      Math.abs(current.targetX - current.x) < SETTLE_EPSILON &&
      Math.abs(current.vx) < SETTLE_EPSILON &&
      Math.abs(current.targetY - current.y) < SETTLE_EPSILON &&
      Math.abs(current.vy) < SETTLE_EPSILON &&
      Math.abs(current.targetScale - current.scale) < SETTLE_EPSILON &&
      Math.abs(current.vs) < SETTLE_EPSILON;

    if (done) {
      current.x = current.targetX;
      current.y = current.targetY;
      current.scale = current.targetScale;
      const atRest =
        Math.abs(current.targetX) < 0.001 &&
        Math.abs(current.targetY) < 0.001 &&
        Math.abs(current.targetScale - 1) < 0.001;
      element.style.transform = atRest
        ? ''
        : `translate3d(${current.x.toFixed(2)}px, ${current.y.toFixed(2)}px, 0) scale(${current.scale.toFixed(4)})`;
      current.last = 0;
      return;
    }

    element.style.transform = `translate3d(${current.x.toFixed(2)}px, ${current.y.toFixed(2)}px, 0) scale(${current.scale.toFixed(4)})`;
    current.frame = window.requestAnimationFrame(tick);
  };

  const start = () => {
    const current = state.current;
    if (current.frame !== null || !node.current) return;
    current.last = 0;
    current.frame = window.requestAnimationFrame(tick);
  };

  const reset = () => {
    const current = state.current;
    current.targetX = 0;
    current.targetY = 0;
    current.targetScale = 1;
    baseRect.current = null;
    start();
  };

  useEffect(
    () => () => {
      if (state.current.frame !== null) window.cancelAnimationFrame(state.current.frame);
      node.current = null;
    },
    [],
  );

  const onPointerMove = (event: ReactPointerEvent<T>) => {
    node.current = event.currentTarget;
    if (disabled || event.pointerType === 'touch' || prefersReducedMotion()) return;
    if (!baseRect.current) {
      baseRect.current = event.currentTarget.getBoundingClientRect();
    }
    const offset = magneticOffset(
      { clientX: event.clientX, clientY: event.clientY },
      baseRect.current,
    );
    state.current.targetX = offset.x;
    state.current.targetY = offset.y;
    start();
  };

  const onPointerLeave = () => reset();

  const onPointerDown = (event: ReactPointerEvent<T>) => {
    node.current = event.currentTarget;
    if (disabled || prefersReducedMotion()) return;
    state.current.targetScale = TAP_SCALE;
    start();
  };

  const onPointerUp = (event: ReactPointerEvent<T>) => {
    node.current = event.currentTarget;
    state.current.targetScale = 1;
    start();
  };

  const onPointerCancel = () => reset();

  return {
    onPointerMove,
    onPointerLeave,
    onPointerDown,
    onPointerUp,
    onPointerCancel,
  };
}
