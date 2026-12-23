import { createShakeDetector, type ShakeOptions } from './shake';

export type ShakeGateOptions = ShakeOptions & {
  /** Cursor must stay roughly still this long before a shake can start. */
  dwellMs?: number;
  /** Movement under this distance counts as stillness. */
  dwellTolerance?: number;
  /** Leaving this radius after the dwell starts a fresh dwell at the new spot. */
  shakeRadius?: number;
  /** Called when the dwell completes and the cursor is ready to shake. */
  onArmed?: () => void;
  /** Called when the ready state ends (shake, reset, or leaving the radius). */
  onDisarmed?: () => void;
  now?: () => number;
};

/**
 * AI-cursor gesture gate:
 * move → stay still for dwellMs → shake through the detector threshold.
 *
 * The standalone detector stays pure; this wrapper owns the idle timer so the
 * browser component only has to call `move`, `progress`, and `reset`.
 */
export function createShakeGate(options: ShakeGateOptions = {}) {
  const detector = createShakeDetector(options);
  const dwellMs = options.dwellMs ?? 300;
  const dwellTolerance = options.dwellTolerance ?? 4;
  const shakeRadius = options.shakeRadius ?? 160;
  const now = options.now ?? (() => performance.now());

  let anchor: { x: number; y: number } | null = null;
  let latest: { x: number; y: number } | null = null;
  let armed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const setArmed = (next: boolean) => {
    if (armed === next) return;
    armed = next;
    if (next) options.onArmed?.();
    else options.onDisarmed?.();
  };

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const restartDwell = () => {
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      if (!latest) return;
      setArmed(true);
      anchor = { ...latest };
      detector.arm(latest.x, now());
    }, dwellMs);
  };

  const reset = () => {
    clearTimer();
    setArmed(false);
    anchor = null;
    latest = null;
    detector.reset();
  };

  return {
    move(x: number, y: number, t = now()): boolean {
      latest = { x, y };

      if (!armed) {
        const moved =
          !anchor || Math.hypot(x - anchor.x, y - anchor.y) > dwellTolerance;
        if (moved) {
          anchor = { x, y };
          restartDwell();
        }
        return false;
      }

      if (anchor && Math.hypot(x - anchor.x, y - anchor.y) > shakeRadius) {
        setArmed(false);
        anchor = { x, y };
        detector.reset();
        restartDwell();
        return false;
      }

      const fired = detector.feed(x, t);
      if (fired) {
        clearTimer();
        setArmed(false);
        anchor = null;
        latest = null;
      }
      return fired;
    },
    progress() {
      return armed ? detector.progress() : 0;
    },
    reset,
  };
}
