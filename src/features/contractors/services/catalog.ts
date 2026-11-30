import { initialContractors } from '../data/companies';
import type { Contractor } from '../data/companies';
export interface Catalog {
  companies: Contractor[];
  persisted: boolean;
  version?: string;
}
export const localCatalog: Catalog = { companies: initialContractors, persisted: false };

export async function catalogRequest(path = '', body?: unknown): Promise<Catalog> {
  let headers: Record<string, string> = {};
  if (body !== undefined) {
    const status = await fetch('/api/persistence/status').then((r) => r.json());
    if (!status.connected || !status.canWrite)
      throw new Error('Conecta Google con escritura para administrar empresas.');
    headers = { 'Content-Type': 'application/json', 'X-Tea-Csrf': status.csrf };
  }
  const response = await fetch(`/api/persistence/companies${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'No se pudo cargar el catálogo de empresas.');
  return result;
}
