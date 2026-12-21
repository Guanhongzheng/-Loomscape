import { describe, expect, it } from 'vitest';
import { magneticOffset } from '@/lib/magnetic';

const rect = { left: 100, top: 50, width: 120, height: 44 };

describe('magneticOffset', () => {
  it('is neutral in the centre and reaches the cap at the edge', () => {
    expect(magneticOffset({ clientX: 160, clientY: 72 }, rect)).toEqual({ x: 0, y: 0 });
    expect(magneticOffset({ clientX: 220, clientY: 94 }, rect)).toEqual({ x: 6, y: 6 });
    expect(magneticOffset({ clientX: 100, clientY: 50 }, rect)).toEqual({ x: -6, y: -6 });
  });

  it('clamps pointers outside the button', () => {
    expect(magneticOffset({ clientX: 400, clientY: -30 }, rect)).toEqual({ x: 6, y: -6 });
  });

  it('does not move for a missing rect', () => {
    expect(magneticOffset({ clientX: 10, clientY: 10 }, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      x: 0,
      y: 0,
    });
  });
});
