import { useSyncExternalStore } from 'react';
import { getSnapshot, subscribe } from '../services/session';

/** React binds to the application snapshot, independent of its persistence provider. */
export function useAccreditations() {
  return useSyncExternalStore(subscribe, getSnapshot);
}
