import { useEffect, useState } from 'react';
import type { Accreditation } from '../domain/models';
import { altinaAgent } from '../services/session';
import { currentAltinaRun } from '../domain/altina';
import { usePersistenceStatus } from './usePersistenceStatus';
export function useAltina(record: Accreditation) {
  const status = usePersistenceStatus();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!record.workflow?.altinaRunId || status.phase !== 'ready') return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        await altinaAgent.refresh(record.id);
        if (!disposed) setError('');
      } catch (e) {
        if (!disposed) setError(e instanceof Error ? e.message : 'No se pudo consultar Altina.');
      }
      const current = altinaAgent
        .runs(record.id)
        .find((r) => r.id === record.workflow?.altinaRunId);
      if (!disposed && (!current || ['Pendiente', 'Procesando'].includes(current.state)))
        timer = setTimeout(() => void poll(), 10000);
    };
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [record.id, record.type, record.workflow?.altinaRunId, status.phase]);
  const runs = altinaAgent.runs(record.id);
  return { runs, current: currentAltinaRun(record, runs), error };
}
