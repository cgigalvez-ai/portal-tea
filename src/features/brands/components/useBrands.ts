import { useEffect, useState } from 'react';
import { usePersistenceStatus } from '../../accreditations/components/usePersistenceStatus';
import { brandRequest, initialBrandCatalog } from '../services/catalog';
export function useBrands() {
  const status = usePersistenceStatus(),
    [catalog, setCatalog] = useState(initialBrandCatalog),
    [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    if (status.phase !== 'ready') return;
    void brandRequest()
      .then((data) => {
        if (current) {
          setCatalog(data);
          setError('');
        }
      })
      .catch((e) => {
        if (current) setError(e.message);
      });
    return () => {
      current = false;
    };
  }, [status.phase]);
  return { catalog, setCatalog, error, setError, status };
}
