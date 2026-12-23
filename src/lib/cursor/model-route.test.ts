import { describe, expect, it } from 'vitest';
import { cursorPlanRoute } from './model-route';

describe('AI cursor model route', () => {
  it('uses the selected engine when it is ready', () => {
    expect(cursorPlanRoute({ selected: 'api', apiReady: true, localReady: true })).toBe('api');
    expect(cursorPlanRoute({ selected: 'local', apiReady: true, localReady: true })).toBe('local');
  });

  it('falls back only when the selected engine is unavailable', () => {
    expect(cursorPlanRoute({ selected: 'api', apiReady: false, localReady: true })).toBe('local');
    expect(cursorPlanRoute({ selected: 'local', apiReady: true, localReady: false })).toBe('api');
  });

  it('reports when neither engine is ready', () => {
    expect(cursorPlanRoute({ selected: 'api', apiReady: false, localReady: false })).toBe('none');
    expect(cursorPlanRoute({ selected: 'local', apiReady: false, localReady: false })).toBe('none');
  });
});
