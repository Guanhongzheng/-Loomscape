'use client';

import { useEffect, useState } from 'react';
import { Button } from './button';
import { Dialog } from './dialog';

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

type PendingConfirm = ConfirmOptions & { resolve: (value: boolean) => void };

let pending: PendingConfirm | null = null;
const listeners = new Set<(request: PendingConfirm | null) => void>();

function notify() {
  for (const listener of listeners) listener(pending);
}

function finish(value: boolean) {
  const current = pending;
  pending = null;
  notify();
  current?.resolve(value);
}

/**
 * Internal replacement for window.confirm. The host is mounted once in the
 * root layout, so any page or component can ask through one consistent dialog.
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (pending) pending.resolve(false);
    pending = { ...options, resolve };
    notify();
  });
}

export function ConfirmHost() {
  const [request, setRequest] = useState<PendingConfirm | null>(null);

  useEffect(() => {
    const listener = (next: PendingConfirm | null) => setRequest(next);
    listeners.add(listener);
    setRequest(pending);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return (
    <Dialog
      open={Boolean(request)}
      onClose={() => finish(false)}
      title={request?.title ?? '确认操作'}
      description={request?.description}
      width="max-w-sm"
    >
      <div data-confirm-dialog="" className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => finish(false)}>
          {request?.cancelLabel ?? '取消'}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={() => finish(true)}
          className={request?.danger ? '!text-[#a24a3f]' : undefined}
        >
          {request?.confirmLabel ?? '确认'}
        </Button>
      </div>
    </Dialog>
  );
}
