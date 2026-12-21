'use client';

import { useEffect } from 'react';
import { ensureLocalIndexes } from '@/lib/data-maintenance';

/** Warms the v5 summary stores once; it never blocks the first render. */
export function LocalDataBoot() {
  useEffect(() => {
    void ensureLocalIndexes().catch(() => undefined);
  }, []);

  return null;
}
