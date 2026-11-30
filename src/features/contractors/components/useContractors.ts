import { useEffect, useState } from 'react';
import { catalogRequest, localCatalog } from '../services/catalog';
import { usePersistenceStatus } from '../../accreditations/components/usePersistenceStatus';
export function useContractors() {
  const status = usePersistenceStatus();
  const [catalog, setCatalog] = useState(localCatalog);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    if (status.phase !== 'ready') return;
    catalogRequest()
      .then(async (data) => {
        if (!data.persisted && status.canWrite) data = await catalogRequest('/prepare', {});
        if (current) {
          setCatalog(data);
          setError('');
        }
      })
      .catch((e) => {
        if (current) setError(e instanceof Error ? e.message : 'No se pudo cargar el catálogo.');
      });
    return () => {
      current = false;
    };
  }, [status.phase, status.canWrite]);
  return { catalog, setCatalog, error, setError, status };
}
