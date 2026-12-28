import { useSyncExternalStore } from 'react';
import { isReconnecting, subscribeReconnecting } from '../api/read.js';

/** Says when a read is being tried again. The region stays mounted so the change is announced. */
export default function ConnectionStatus() {
  const reconnecting = useSyncExternalStore(subscribeReconnecting, isReconnecting);

  return (
    <div aria-live="polite" aria-atomic="true">
      {reconnecting && <p className="mt-4 text-sm text-muted">Connection problem. Reconnecting…</p>}
    </div>
  );
}
