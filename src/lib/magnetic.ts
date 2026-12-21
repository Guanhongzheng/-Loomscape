export const MAGNETIC_MAX_OFFSET = 6;

export type MagneticRect = { left: number; top: number; width: number; height: number };
export type MagneticPoint = { clientX: number; clientY: number };

/**
 * Pointer attraction in CSS pixels. The centre is neutral; movement grows
 * linearly toward the pressed edge and is clamped for pointers outside it.
 */
export function magneticOffset(
  pointer: MagneticPoint,
  rect: MagneticRect,
  maxOffset = MAGNETIC_MAX_OFFSET,
): { x: number; y: number } {
  if (!rect.width || !rect.height || maxOffset <= 0) return { x: 0, y: 0 };
  const x = ((pointer.clientX - rect.left) / rect.width - 0.5) * maxOffset * 2;
  const y = ((pointer.clientY - rect.top) / rect.height - 0.5) * maxOffset * 2;
  return {
    x: Math.max(-maxOffset, Math.min(maxOffset, x)),
    y: Math.max(-maxOffset, Math.min(maxOffset, y)),
  };
}
