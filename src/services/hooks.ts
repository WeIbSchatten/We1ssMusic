import { useSyncExternalStore } from 'react';

import { app } from '@/services/app';

/** Draws the screen again whenever anything changes. */
export function useApp() {
  useSyncExternalStore(app.subscribe, app.snapshot, app.snapshot);
  return app;
}
