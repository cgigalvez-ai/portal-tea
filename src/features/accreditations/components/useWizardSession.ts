import { useCallback, useSyncExternalStore } from 'react';
import {
  readWizardSession,
  subscribeWizardSession,
  updateWizardSession,
} from '../services/wizardSession';
import type { WizardSessionState } from '../services/wizardSession';

export function useWizardSession(id: string) {
  const subscribe = useCallback(
    (listener: () => void) => subscribeWizardSession(id, listener),
    [id],
  );
  const getSnapshot = useCallback(() => readWizardSession(id), [id]);
  const update = useCallback(
    (patch: Partial<WizardSessionState>) => updateWizardSession(id, patch),
    [id],
  );
  return [useSyncExternalStore(subscribe, getSnapshot), update] as const;
}
