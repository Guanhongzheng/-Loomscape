export type CursorPlanMode = 'api' | 'local';

export type CursorPlanRoute = 'api' | 'local' | 'none';

/**
 * Pick the model that should handle an AI-cursor command. The selected mode is
 * authoritative; the other engine is only a fallback when the selected one is
 * not ready. This keeps a cloud selection from silently becoming local for
 * short tasks and keeps a local selection from silently becoming cloud.
 */
export function cursorPlanRoute(options: {
  selected: CursorPlanMode;
  apiReady: boolean;
  localReady: boolean;
}): CursorPlanRoute {
  if (options.selected === 'api' && options.apiReady) return 'api';
  if (options.selected === 'local' && options.localReady) return 'local';
  if (options.apiReady) return 'api';
  if (options.localReady) return 'local';
  return 'none';
}
