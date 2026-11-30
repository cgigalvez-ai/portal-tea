import { useCallback, useEffect, useState } from 'react';
export function useBackendHealth() {
  const [available, setAvailable] = useState<boolean | null>(null),
    [checking, setChecking] = useState(true);
  const check = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch('/api/health', {
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(5000)])
          : AbortSignal.timeout(5000),
        cache: 'no-store',
      });
      const body = await response.json();
      if (!signal?.aborted) setAvailable(response.ok && body.available === true);
    } catch {
      if (!signal?.aborted) setAvailable(false);
    } finally {
      if (!signal?.aborted) setChecking(false);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const initial = setTimeout(() => void check(controller.signal), 0);
    const timer = setInterval(() => void check(controller.signal), 15000);
    return () => {
      clearTimeout(initial);
      controller.abort();
      clearInterval(timer);
    };
  }, [check]);
  return {
    available,
    checking,
    check: () => {
      setChecking(true);
      void check();
    },
  };
}
