import { useSyncExternalStore } from 'react';
import { persistence } from '../services/session';
export function usePersistenceStatus() {
  return useSyncExternalStore(persistence.subscribe, persistence.getStatus);
}
