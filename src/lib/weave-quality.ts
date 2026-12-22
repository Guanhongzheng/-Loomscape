/**
 * The intro weave canvas is a continuous WebGL scene under translucent cards.
 * Start from a device-aware DPR ceiling, then let the running frame cadence
 * move that ceiling down or back up in quarter-step increments.
 */
export const WEAVE_DPR_MIN = 1;
export const WEAVE_DPR_STEP = 0.25;
export const WEAVE_DPR_INITIAL = 1.5;
export const WEAVE_VSYNC_FALLBACK = 16.7;

export type WeaveDevice = {
  deviceDpr?: number;
  cores?: number;
  memory?: number;
};

/** A safe ceiling for this device; the runtime may still lower it. */
export function deviceWeaveMaxDpr({
  deviceDpr = 1,
  cores = 4,
  memory,
}: WeaveDevice = {}): number {
  const dpr = Number.isFinite(deviceDpr) ? Math.max(1, deviceDpr) : 1;
  const cpu = Number.isFinite(cores) && cores > 0 ? cores : 4;
  const ram = typeof memory === 'number' && Number.isFinite(memory) && memory > 0 ? memory : 8;
  const ceiling = cpu >= 8 && ram >= 8 ? 2 : cpu >= 4 ? 1.5 : 1.25;
  return Math.min(dpr, ceiling);
}

export function initialWeaveDpr(maxDpr: number): number {
  return Math.max(WEAVE_DPR_MIN, Math.min(maxDpr, WEAVE_DPR_INITIAL));
}

/**
 * Move the cap one quarter step when the measured frame cadence leaves the
 * healthy band. The caller adds hysteresis/cooldowns so the cap never flaps.
 */
export function nextWeaveDpr(
  cap: number,
  maxDpr: number,
  averageFrameMs: number,
  vsyncMs = WEAVE_VSYNC_FALLBACK,
): number {
  if (!Number.isFinite(averageFrameMs)) return cap;
  const baseline = Number.isFinite(vsyncMs)
    ? Math.max(4, Math.min(WEAVE_VSYNC_FALLBACK, vsyncMs))
    : WEAVE_VSYNC_FALLBACK;
  const slow = baseline * 1.45;
  const fast = baseline * 1.15;
  const rounded = (value: number) => Math.round(value / WEAVE_DPR_STEP) * WEAVE_DPR_STEP;

  if (averageFrameMs > slow) {
    return Math.max(WEAVE_DPR_MIN, Math.min(maxDpr, rounded(cap - WEAVE_DPR_STEP)));
  }
  if (averageFrameMs < fast) {
    return Math.max(WEAVE_DPR_MIN, Math.min(maxDpr, rounded(cap + WEAVE_DPR_STEP)));
  }
  return cap;
}
