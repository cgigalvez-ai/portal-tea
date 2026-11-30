/** UI navigation state only. Not dossier data, accreditation status or durable storage. */
export interface WizardSessionState {
  step: number;
  visited: number;
  expanded: string | null;
  finalizedVersion: number | null;
  equipmentAcknowledgement?: string;
}
const initial: Readonly<WizardSessionState> = Object.freeze({
  step: 0,
  visited: 0,
  expanded: null,
  finalizedVersion: null,
});
const states = new Map<string, Readonly<WizardSessionState>>();
const listeners = new Map<string, Set<() => void>>();
export function readWizardSession(id: string) {
  return states.get(id) ?? initial;
}
export function updateWizardSession(id: string, patch: Partial<WizardSessionState>) {
  const previous = readWizardSession(id);
  const next = { ...previous, ...patch };
  if (
    Object.keys(patch).every(
      (key) => previous[key as keyof WizardSessionState] === next[key as keyof WizardSessionState],
    )
  )
    return;
  states.set(id, Object.freeze(next));
  listeners.get(id)?.forEach((fn) => fn());
}
export function subscribeWizardSession(id: string, listener: () => void) {
  const group = listeners.get(id) ?? new Set<() => void>();
  group.add(listener);
  listeners.set(id, group);
  return () => {
    group.delete(listener);
    if (!group.size) listeners.delete(id);
  };
}
