'use client';

import { useEffect, useLayoutEffect } from 'react';
import { installNetworkLedger, useNetworkLedger } from '@/lib/network-ledger';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function NetworkLedgerBoot() {
  useIsoLayoutEffect(() => {
    installNetworkLedger();
    useNetworkLedger.getState().hydrate();
  }, []);

  return null;
}
