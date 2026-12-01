import { useSyncExternalStore } from 'react';
import { subscribe, getStatus } from './store';

/** Signal, changes waiting to be sent, changes the server refused, and the last sync, kept current. */
export function useOfflineStatus() {
  return useSyncExternalStore(subscribe, getStatus, getStatus);
}
