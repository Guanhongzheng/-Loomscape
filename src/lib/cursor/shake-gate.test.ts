import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShakeGate } from './shake-gate';

describe('AI cursor shake gate', () => {
  let now = 0;

  beforeEach(() => {
    vi.useFakeTimers();
    now = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('requires a 300ms dwell before counting reversals', () => {
    const gate = createShakeGate({ now: () => now });
    gate.move(100, 50, 0);

    let fired = false;
    for (const x of [140, 100, 140, 100, 140]) {
      now += 40;
      vi.advanceTimersByTime(40);
      fired = gate.move(x, 50, now) || fired;
    }
    expect(fired).toBe(false);
    expect(gate.progress()).toBe(0);

    now = 500;
    vi.advanceTimersByTime(300);

    fired = false;
    for (const x of [100, 140, 100, 140]) {
      now += 40;
      vi.advanceTimersByTime(40);
      fired = gate.move(x, 50, now) || fired;
    }
    expect(fired).toBe(true);
    gate.reset();
  });

  it('ignores small jitter while timing the dwell', () => {
    const gate = createShakeGate({ now: () => now });
    gate.move(100, 50, 0);

    now = 200;
    vi.advanceTimersByTime(200);
    gate.move(101, 50, now);

    now = 300;
    vi.advanceTimersByTime(100);

    let fired = false;
    for (const x of [140, 100, 140, 100]) {
      now += 40;
      vi.advanceTimersByTime(40);
      fired = gate.move(x, 50, now) || fired;
    }
    expect(fired).toBe(true);
    gate.reset();
  });

  it('requires a fresh dwell after leaving the shake area', () => {
    const gate = createShakeGate({ now: () => now });
    gate.move(100, 50, 0);
    now = 300;
    vi.advanceTimersByTime(300);
    expect(gate.move(300, 50, 540)).toBe(false);
    expect(gate.progress()).toBe(0);

    let fired = false;
    for (const x of [260, 300, 260, 300, 260]) {
      now += 40;
      vi.advanceTimersByTime(40);
      fired = gate.move(x, 50, now) || fired;
    }
    expect(fired).toBe(false);

    now += 300;
    vi.advanceTimersByTime(300);
    fired = false;
    for (const x of [300, 260, 300, 260, 300]) {
      now += 40;
      vi.advanceTimersByTime(40);
      fired = gate.move(x, 50, now) || fired;
    }
    expect(fired).toBe(true);
    gate.reset();
  });

  it('notifies when the dwell arms and when the ready state ends', () => {
    const onArmed = vi.fn();
    const onDisarmed = vi.fn();
    const gate = createShakeGate({ now: () => now, onArmed, onDisarmed });
    gate.move(100, 50, 0);
    now = 299;
    vi.advanceTimersByTime(299);
    expect(onArmed).not.toHaveBeenCalled();
    now = 300;
    vi.advanceTimersByTime(1);
    expect(onArmed).toHaveBeenCalledTimes(1);
    expect(onDisarmed).not.toHaveBeenCalled();

    gate.reset();
    expect(onDisarmed).toHaveBeenCalledTimes(1);
    gate.reset();
    expect(onDisarmed).toHaveBeenCalledTimes(1);
  });

  it('reset cancels a pending dwell and clears the shake progress', () => {
    const gate = createShakeGate({ now: () => now });
    gate.move(100, 50, 0);
    gate.reset();

    now = 600;
    vi.advanceTimersByTime(600);
    expect(gate.move(140, 50, now)).toBe(false);
    expect(gate.progress()).toBe(0);
    gate.reset();
  });
});
