export type ShakeOptions = {
  /** Minimum horizontal distance for one direction segment. */
  minSegment?: number;
  /** Number of direction reversals required. */
  reversals?: number;
  /** Maximum gap between samples before the gesture resets. */
  idleMs?: number;
  /** Cooldown after a successful shake. */
  cooldownMs?: number;
};

/**
 * Small deterministic shake detector for a user-controlled cursor.
 *
 * It deliberately ignores tiny jitter: a reversal only counts after the pointer
 * has travelled a minimum distance in one direction. The caller still needs to
 * ignore drags and editable targets before feeding samples.
 */
export function createShakeDetector(options: ShakeOptions = {}) {
  const minSegment = options.minSegment ?? 12;
  const required = options.reversals ?? 2;
  const idleMs = options.idleMs ?? 260;
  const cooldownMs = options.cooldownMs ?? 1200;

  let lastX: number | null = null;
  let lastT = 0;
  let direction = 0;
  let segment = 0;
  let reversals = 0;
  let cooldownUntil = 0;

  const resetMotion = () => {
    direction = 0;
    segment = 0;
    reversals = 0;
  };

  return {
    feed(x: number, t: number): boolean {
      if (t < cooldownUntil) {
        lastX = x;
        lastT = t;
        return false;
      }
      if (lastX === null) {
        lastX = x;
        lastT = t;
        return false;
      }
      const dx = x - lastX;
      const dt = t - lastT;
      lastX = x;
      lastT = t;
      if (!Number.isFinite(dx) || !Number.isFinite(dt) || dt < 0) return false;
      if (dt > idleMs) {
        resetMotion();
        return false;
      }
      const distance = Math.abs(dx);
      if (distance < 1.5) return false;
      const nextDirection = Math.sign(dx);
      if (direction === 0) {
        direction = nextDirection;
        segment = distance;
        return false;
      }
      if (nextDirection !== direction) {
        if (segment >= minSegment) {
          reversals += 1;
        }
        direction = nextDirection;
        // The new direction starts with this movement. Keeping the previous
        // segment here would let several sub-threshold flicks add up.
        segment = distance;
      } else {
        segment += distance;
      }
      if (reversals >= required) {
        resetMotion();
        cooldownUntil = t + cooldownMs;
        return true;
      }
      return false;
    },
    /** Start a fresh direction count from the current resting position. */
    arm(x: number, t: number) {
      lastX = x;
      lastT = t;
      resetMotion();
    },
    reset() {
      lastX = null;
      lastT = 0;
      resetMotion();
    },
    /** How many of the required reversals have been seen, for cursor feedback. */
    progress() {
      return Math.min(1, reversals / required);
    },
  };
}
