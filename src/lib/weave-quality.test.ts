import { describe, expect, it } from 'vitest';
import {
  deviceWeaveMaxDpr,
  initialWeaveDpr,
  nextWeaveDpr,
} from '@/lib/weave-quality';

describe('weave DPR quality', () => {
  it('uses a ceiling that follows the device, CPU and memory', () => {
    expect(deviceWeaveMaxDpr({ deviceDpr: 2, cores: 8, memory: 8 })).toBe(2);
    expect(deviceWeaveMaxDpr({ deviceDpr: 2, cores: 8 })).toBe(2);
    expect(deviceWeaveMaxDpr({ deviceDpr: 2, cores: 4, memory: 4 })).toBe(1.5);
    expect(deviceWeaveMaxDpr({ deviceDpr: 2, cores: 2, memory: 2 })).toBe(1.25);
    expect(deviceWeaveMaxDpr({ deviceDpr: 1.25, cores: 8, memory: 8 })).toBe(1.25);
    expect(deviceWeaveMaxDpr({ deviceDpr: 1, cores: 8, memory: 8 })).toBe(1);
  });

  it('starts conservatively and never exceeds the device ceiling', () => {
    expect(initialWeaveDpr(2)).toBe(1.5);
    expect(initialWeaveDpr(1.25)).toBe(1.25);
    expect(initialWeaveDpr(1)).toBe(1);
  });

  it('steps down on slow frames and up on healthy frames', () => {
    expect(nextWeaveDpr(1.5, 2, 30, 16.7)).toBe(1.25);
    expect(nextWeaveDpr(1.5, 2, 16, 16.7)).toBe(1.75);
    expect(nextWeaveDpr(1.5, 2, 13, 8.3)).toBe(1.25);
    expect(nextWeaveDpr(1.5, 2, 9, 8.3)).toBe(1.75);
  });

  it('clamps the cap to its bounds and tolerates invalid samples', () => {
    expect(nextWeaveDpr(1, 2, 40, 16.7)).toBe(1);
    expect(nextWeaveDpr(2, 2, 8, 16.7)).toBe(2);
    expect(nextWeaveDpr(1.5, 2, Number.NaN, 16.7)).toBe(1.5);
  });
});
